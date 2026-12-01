// Drawn maps for the channel: US counties and states (US Census Bureau shapes,
// from the us-atlas package) and neighbouring countries (Natural Earth, from
// world-atlas), painted with the channel's own painter. No downloads, so these
// always work, even when the street map can't be reached.
//
//   classic   the old-school radar look: gray land, county lines, black state
//             lines, blue water
//   dark      a calm navy map for the modern themes' regional and outlook maps
import { createRequire } from 'node:module';
import { feature, mesh } from 'topojson-client';
import { Frame } from '../../../shared/channel/raster.js';

const require = createRequire(import.meta.url);
let atlas = null;
function load() {
  if (atlas) return atlas;
  const us = require('us-atlas/counties-10m.json');
  const world = require('world-atlas/countries-50m.json');
  atlas = {
    nation: feature(us, us.objects.nation),
    // State and county borders, each line once.
    states: mesh(us, us.objects.states, (a, b) => a !== b),
    counties: mesh(us, us.objects.counties, (a, b) => a !== b && a.id.slice(0, 2) === b.id.slice(0, 2)),
    coast: mesh(us, us.objects.nation, (a, b) => a === b),
    // Canada, Mexico and the rest, so they aren't drawn as sea.
    foreign: feature(world, { type: 'GeometryCollection', geometries: world.objects.countries.geometries.filter((g) => g.id !== '840') }),
  };
  return atlas;
}

export const MAP_STYLES = {
  classic: { water: '#24479a', foreign: '#6d6d76', land: '#8b8b95', county: '#2b2b30aa', countyWidth: 1, state: '#000000', stateWidth: 2.4, coast: '#101018', coastWidth: 1.2 },
  dark: { water: '#0a1322', foreign: '#151d2b', land: '#1e2a3f', county: '#ffffff12', countyWidth: 1, state: '#8796b8', stateWidth: 1.6, coast: '#5c6b8c', coastWidth: 1.2 },
};

const polys = (geom) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []);
const lines = (geom) => (geom.type === 'LineString' ? [geom.coordinates] : geom.type === 'MultiLineString' ? geom.coordinates : []);

/**
 * A drawn map of `box` (lat/lon, plate carrée like the radar grid) at
 * width x height. `counties` adds county lines (for the close-up radar).
 */
export function vectorMap(box, width, height, { style = 'classic', counties = true } = {}) {
  const s = MAP_STYLES[style] || MAP_STYLES.classic;
  const a = load();
  const f = new Frame(width, height);
  const sx = width / (box.east - box.west);
  const sy = height / (box.north - box.south);
  const pad = 1;
  const near = (lon, lat) => lon > box.west - pad && lon < box.east + pad && lat > box.south - pad && lat < box.north + pad;
  const toPx = (ring) => ring.map(([lon, lat]) => [(lon - box.west) * sx, (box.north - lat) * sy]);
  const fill = (fc, color) => {
    const rings = [];
    for (const ft of fc.features || [fc]) {
      for (const p of polys(ft.geometry)) {
        if (!p[0].some(([lon, lat]) => near(lon, lat)) && !inside(box, p[0])) continue;
        for (const ring of p) rings.push(toPx(ring));
      }
    }
    f.fillRings(rings, color);
  };
  const stroke = (geom, color, w) => {
    for (const line of lines(geom)) {
      for (let i = 1; i < line.length; i++) {
        const [x0, y0] = line[i - 1];
        const [x1, y1] = line[i];
        if (!near(x0, y0) && !near(x1, y1)) continue;
        f.line((x0 - box.west) * sx, (box.north - y0) * sy, (x1 - box.west) * sx, (box.north - y1) * sy, w, color);
      }
    }
  };
  f.clear(s.water);
  fill(a.foreign, s.foreign);
  fill(a.nation, s.land);
  if (counties) stroke(a.counties, s.county, s.countyWidth);
  stroke(a.coast, s.coast, s.coastWidth);
  stroke(a.states, s.state, s.stateWidth);
  return { width, height, data: f.data };
}

// A box entirely inside one big ring (so it has no vertices near the box).
function inside(box, ring) {
  const lat = (box.north + box.south) / 2;
  const lon = (box.west + box.east) / 2;
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
