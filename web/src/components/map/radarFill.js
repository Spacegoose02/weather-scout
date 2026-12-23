import L from 'leaflet';
import { NEXRAD_EXTENT, maskRect, nexradReach } from '../../../../shared/radarcoverage.js';
import { decodeN0q, decodeUb, despeckle, upsample, paint } from './radarPixels.js';
import { createTileQueue, retryDelay, TILE_TIMEOUT_MS } from './tileQueue.js';

// The radar map's two reflectivity layers, drawn the same way so North America
// looks like one map: the US NEXRAD mosaic (IEM) and the Canada/Mexico layer
// (RainViewer). Each tile is read back to dBZ, cleaned, smoothed past the
// source's real detail and painted in the NWS colours (see radarPixels.js).
//
// The Canada/Mexico layer is cut out only where a US radar is close enough to
// see well (with a soft edge), so the two meet in a blend, not at a line.

// The sources let pages read their pixels. If one ever stops, show its tiles
// as plain pictures rather than none at all. A tile that fails only when asked
// for readable pixels but loads as a plain picture is a strike against its
// host; one strike could be a blip, so it takes a few before we give up.
const strikes = new Map();
const STRIKES_MAX = 3;
const readable = (host) => (strikes.get(host) || 0) < STRIKES_MAX;

// Decoded source tiles, shared by every zoom drawn from them. Each is 64 KB, so
// this is about 30 MB: enough for a whole loop of a big screen at two zooms.
const cache = new Map();
const CACHE_MAX = 480;

// Every radar tile download goes through one queue (see tileQueue.js).
const queue = createTileQueue(8);

function loadImage(url, cors) {
  return new Promise((resolve) => {
    const img = new Image();
    // A connection that stalls never answers at all; give up and try again later.
    const timer = setTimeout(() => { img.onload = img.onerror = null; img.src = ''; resolve(null); }, TILE_TIMEOUT_MS);
    if (cors) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}

// One try at one tile: its dBZ codes, or the plain picture, or null.
async function download(url, decode, clean) {
  const host = url.split('/')[2];
  const cors = readable(host);
  const img = await loadImage(url, cors);
  if (!img) {
    if (!cors) return null;
    // Refused outright, or only refused to be read across sites? A plain try tells.
    const plain = await loadImage(url, false);
    if (plain) strikes.set(host, (strikes.get(host) || 0) + 1);
    return plain ? { img: plain } : null;
  }
  if (!cors) return { img };
  try {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 256;
    c.height = img.naturalHeight || 256;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let codes = decode(px);
    if (clean) codes = clean(codes, c.width, c.height);
    strikes.delete(host);
    return { codes, size: c.width };
  } catch {
    strikes.set(host, STRIKES_MAX);
    return { img };
  }
}

// Each source tile is downloaded once, for every map tile that wants it (past
// a source's real detail, several map tiles share one). It keeps trying while
// any of them is still on the map, at the best priority among them.
function source(url, decode, clean, want = { priority: () => 0, alive: () => true }) {
  let entry = cache.get(url);
  if (entry) {
    cache.delete(url);
    cache.set(url, entry); // most recently used last
    entry.wants.add(want);
    return entry.promise;
  }
  const wants = new Set([want]);
  const alive = () => [...wants].some((w) => w.alive());
  const priority = () => Math.max(...[...wants].map((w) => w.priority()));
  const promise = new Promise((resolve) => {
    let tries = 0;
    const attempt = () => queue.add({
      priority,
      alive,
      cancel: () => resolve(null),
      run: () => download(url, decode, clean).then((r) => {
        // A radar server that is busy turns some tiles away, and connections
        // drop: keep trying, more slowly, for as long as the tile is on the map.
        if (r) return resolve(r);
        setTimeout(() => (alive() ? attempt() : resolve(null)), retryDelay(tries++));
      }),
    });
    attempt();
  });
  entry = { promise, wants };
  promise.then((r) => {
    wants.clear(); // done: don't hold on to the map tiles
    if (!r && cache.get(url) === entry) cache.delete(url); // don't keep a failed download
  });
  cache.set(url, entry);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return promise;
}

const DbzLayer = L.GridLayer.extend({
  initialize(url, options) {
    this._url = url;
    L.GridLayer.prototype.initialize.call(this, options);
  },
  createTile(coords, done) {
    const size = this.getTileSize().x;
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const { mask, sites, dataZoom, decode, clean } = this.options;
    const cut = mask ? maskRect(coords, mask, size) : null;
    const reach = cut && sites?.length ? nexradReach(coords, sites, mask, size) : null;
    // Wholly inside the US radars' view: nothing of ours would show, so skip the download.
    if (cut && (reach ? reach.covered : cut.full)) {
      setTimeout(() => done(null, tile), 0);
      return tile;
    }
    // Past the source's real detail, draw from its last real zoom.
    const k = Math.max(0, coords.z - dataZoom);
    const src = { x: coords.x >> k, y: coords.y >> k, z: coords.z - k };
    const scale = 2 ** k;
    // The frame on screen goes first; a tile the map has since dropped is skipped.
    const job = {
      priority: () => (this.options.opacity > 0 ? 1 : 0),
      alive: () => !!this._map && tile.isConnected,
    };
    // After Leaflet has put the tile on the map, so it counts as alive.
    Promise.resolve().then(() => source(L.Util.template(this._url, src), decode, clean, job)).then((r) => {
      if (!r) return done(null, tile);
      const ctx = tile.getContext('2d');
      const span = size / scale;
      const sx = (coords.x - src.x * scale) * span;
      const sy = (coords.y - src.y * scale) * span;
      if (r.codes) {
        const codes = k ? upsample(r.codes, r.size, sx * (r.size / size), sy * (r.size / size), span * (r.size / size)) : r.codes;
        const img = ctx.createImageData(size, size);
        paint(codes, img.data);
        ctx.putImageData(img, 0, 0);
      } else {
        const n = r.img.naturalWidth || size;
        ctx.drawImage(r.img, sx * (n / size), sy * (n / size), span * (n / size), span * (n / size), 0, 0, size, size);
      }
      if (reach) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(cut.x, cut.y, cut.w, cut.h);
        ctx.clip();
        ctx.globalCompositeOperation = 'destination-out';
        for (const c of reach.circles) {
          const g = ctx.createRadialGradient(c.x, c.y, c.near, c.x, c.y, c.far);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.far, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (cut) ctx.clearRect(cut.x, cut.y, cut.w, cut.h);
      done(null, tile);
    });
    return tile;
  },
});

/** Canada/Mexico (RainViewer, real detail to zoom 7). */
export const fillLayer = (url, { maxNativeZoom = 7, ...options } = {}) => new DbzLayer(url, {
  mask: NEXRAD_EXTENT, decode: decodeUb, dataZoom: maxNativeZoom, ...options,
});

/** The US NEXRAD mosaic (IEM n0q, about 500 m pixels, so real detail to zoom 8). */
export const nexradLayer = (url, options = {}) => new DbzLayer(url, {
  mask: null, decode: decodeN0q, clean: despeckle, dataZoom: 8, ...options,
});

/** IEM n0q mosaic tiles are the ones we can read back to dBZ. */
export const isN0q = (url) => /\/nexrad-n0q-900913(-m\d\dm)?\//.test(url || '');
