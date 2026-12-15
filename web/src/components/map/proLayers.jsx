// Pro overlays for the Radar & Cams map: MRMS hail swaths and rotation tracks,
// hail size now, storm-top height and the last hour's rain.
// Each is one server-made image for the lower 48 (already in map projection),
// refreshed every 5 minutes while it is on.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { api } from '../../api.js';
import { prefersLessMotion } from '../../a11y.js';
import { WindParticles, WIND_LEGEND } from './windParticles.js';
import { safeText } from './safeText.js';

const MRMS_LAYERS = { hail: 'hail24', rotation: 'rotation24', hailNow: 'hailNow', tops: 'tops', rain1h: 'rain1h' };
// Footer name, legend title and screen-reader label for each layer.
const MRMS_WORDS = {
  hail: ['Hail swaths', '🧊 Hail', 'Hail size colors'],
  rotation: ['Rotation tracks', '🌪️ Spin', 'Rotation strength colors'],
  hailNow: ['Hail now', '🥶 Hail now', 'Hail size colors'],
  tops: ['Storm tops', '🏔️ Tops', 'Storm-top height colors'],
  rain1h: ['Rain last hour', '🪣 Rain 1 hr', 'Hourly rain colors'],
};

export function useMrmsLayers(mapRef, show, deps) {
  const [legends, setLegends] = useState({});
  const [info, setInfo] = useState({});
  const overlays = useRef({});

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return undefined;
    if (!m.getPane('mrmsPane')) {
      const pane = m.createPane('mrmsPane');
      pane.style.zIndex = 330; // above the radar, under markers
      pane.style.pointerEvents = 'none';
    }
    let cancelled = false;
    const load = () => {
      for (const [layer, product] of Object.entries(MRMS_LAYERS)) {
        if (!show[layer]) {
          overlays.current[layer]?.remove();
          delete overlays.current[layer];
          setInfo((i) => ({ ...i, [layer]: '' }));
          continue;
        }
        api(`/api/mrms/${product}/info`).then((d) => {
          if (cancelled) return;
          const b = d.bounds;
          const url = `${d.image}?t=${encodeURIComponent(d.validTime || Date.now())}`;
          const bounds = [[b.south, b.west], [b.north, b.east]];
          if (overlays.current[layer]) overlays.current[layer].setUrl(url);
          else overlays.current[layer] = L.imageOverlay(url, bounds, { pane: 'mrmsPane', opacity: 0.85, interactive: false, attribution: 'Storm radar: NOAA MRMS' }).addTo(m);
          setLegends((l) => ({ ...l, [layer]: d.legend }));
          setInfo((i) => ({ ...i, [layer]: `${MRMS_WORDS[layer][0]} ${d.hours ? 'to' : 'at'} ${d.validTime ? new Date(d.validTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'now'}` }));
        }).catch(() => !cancelled && setInfo((i) => ({ ...i, [layer]: `${MRMS_WORDS[layer][0]} unavailable` })));
      }
    };
    load();
    const every = setInterval(load, 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(every);
    };
  }, [...deps, show.hail, show.rotation, show.hailNow, show.tops, show.rain1h]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    for (const o of Object.values(overlays.current)) o.remove();
    overlays.current = {};
  }, []);

  return {
    info: Object.entries(info).filter(([k, v]) => show[k] && v).map(([, v]) => v).join(' · '),
    legends: Object.fromEntries(Object.entries(legends).filter(([k]) => show[k])),
  };
}

export function MrmsLegend({ legends }) {
  return Object.entries(legends).map(([k, stops]) => (
    <div key={k} className="ptype-legend mrms-legend" aria-label={MRMS_WORDS[k]?.[2]}>
      <strong>{MRMS_WORDS[k]?.[1]}</strong>
      {stops.map((s) => <span key={s.label} title={s.word || ''}><i style={{ background: s.color }} />{s.label}</span>)}
    </div>
  ));
}

// Hurricane spaghetti: every model's track for each active storm (NHC ATCF).
const GROUP_STYLE = {
  official: { color: '#ffffff', weight: 5, opacity: 1, dashArray: null },
  consensus: { color: '#ff4fd8', weight: 3, opacity: 0.95 },
  global: { color: '#ffd23f', weight: 2.5, opacity: 0.9 },
  hurricane: { color: '#4fd1ff', weight: 2.5, opacity: 0.9 },
  ensemble: { color: '#9aa4b2', weight: 1, opacity: 0.55 },
};
export const SPAGHETTI_GROUPS = [
  ['official', 'NHC official'], ['consensus', 'Consensus'], ['global', 'Global models'], ['hurricane', 'Hurricane models'], ['ensemble', 'GEFS members'],
];

const hourWord = (tau) => (tau % 24 === 0 ? `day ${tau / 24}` : `${tau} h`);

export function useSpaghettiLayer(mapRef, show, storms) {
  const [info, setInfo] = useState('');
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !show.spaghetti || !storms?.length) {
      setInfo('');
      return undefined;
    }
    if (!m.getPane('spaghettiPane')) {
      const pane = m.createPane('spaghettiPane');
      pane.style.zIndex = 420; // over the cone, under markers
    }
    let cancelled = false;
    const group = L.layerGroup().addTo(m);
    Promise.allSettled(storms.map((s) => api(`/api/tropics/${s.id}/models`).then((r) => ({ s, r })))).then((results) => {
      if (cancelled) return;
      const words = [];
      for (const res of results) {
        if (res.status !== 'fulfilled') continue;
        const { s, r } = res.value;
        // Thin members first so the main models draw on top.
        for (const t of [...r.tracks].reverse()) {
          const style = GROUP_STYLE[t.group] || GROUP_STYLE.global;
          const line = L.polyline(t.points.map((p) => [p.lat, p.lon]), { ...style, pane: 'spaghettiPane', interactive: t.group !== 'ensemble' });
          if (t.group !== 'ensemble') {
            const last = t.points.at(-1);
            line.bindTooltip(safeText(`${t.name}: ${s.name}, out to ${hourWord(last.tau)}${last.windKt ? `, ${Math.round(last.windKt * 1.15078 / 5) * 5} mph` : ''}`), { sticky: true });
          }
          line.addTo(group);
        }
        words.push(`${s.name}: ${r.tracks.length} model tracks. ${r.agreement}`);
      }
      setInfo(words.join(' '));
    });
    return () => {
      cancelled = true;
      group.remove();
    };
  }, [show.spaghetti, storms]); // eslint-disable-line react-hooks/exhaustive-deps
  return { info };
}

export function SpaghettiLegend() {
  return (
    <div className="ptype-legend spaghetti-legend" aria-label="Spaghetti model colors">
      {SPAGHETTI_GROUPS.map(([k, label]) => <span key={k}><i style={{ background: GROUP_STYLE[k].color, height: Math.max(2, GROUP_STYLE[k].weight) }} />{label}</span>)}
    </div>
  );
}

// Satellite: infrared, true color (GeoColor), visible or water vapor (air mass)
// from NASA GIBS, as one live layer or a 10-frame loop of the last ~2 hours.
const SAT_KEY = 'ws.satKind';
export function savedSatKind() {
  try {
    return localStorage.getItem(SAT_KEY) || 'ir';
  } catch {
    return 'ir';
  }
}
export function saveSatKind(id) {
  try {
    localStorage.setItem(SAT_KEY, id);
  } catch {
    // private mode: the choice just isn't remembered
  }
}

export function useSatellite(mapRef, on, meta, kindId, looping, ready) {
  const [frameTime, setFrameTime] = useState(null);
  const kinds = meta?.kinds?.length ? meta.kinds : meta ? [{ id: 'ir', name: 'Infrared', layers: meta.layers }] : [];
  const kind = kinds.find((k) => k.id === kindId) || kinds[0] || null;

  useEffect(() => {
    const m = mapRef.current;
    if (!m || !on || !meta || !kind) {
      setFrameTime(null);
      return undefined;
    }
    const opacity = kind.opacity ?? 0.65;
    const make = (time) => L.tileLayer.wms(meta.wms, {
      layers: kind.layers, format: 'image/png', transparent: true, opacity: 0, zIndex: 5, attribution: meta.attribution,
      ...(time ? { time } : {}),
    });
    const times = looping && meta.loop?.length ? meta.loop : [null];
    const layers = times.map((t) => make(t).addTo(m));
    let i = layers.length - 1;
    layers[i].setOpacity(opacity);
    setFrameTime(times[i]);
    let timer = null;
    if (layers.length > 1) {
      timer = setInterval(() => {
        layers[i].setOpacity(0);
        i = (i + 1) % layers.length;
        layers[i].setOpacity(opacity);
        setFrameTime(times[i]);
      }, 700);
    }
    return () => {
      clearInterval(timer);
      for (const l of layers) l.remove();
    };
  }, [on, meta, kind?.id, looping, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return { kinds, kind, frameTime };
}

// Animated wind particles over the view (current 10 m wind).
export function useWindLayer(mapRef, on, units, ready) {
  const [info, setInfo] = useState('');
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !on) {
      setInfo('');
      return undefined;
    }
    const layer = new WindParticles({ still: prefersLessMotion() }).addTo(m);
    let cancelled = false;
    let timer;
    const load = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const b = m.getBounds();
        api(`/api/wind/grid?south=${b.getSouth()}&west=${b.getWest()}&north=${b.getNorth()}&east=${b.getEast()}`).then((g) => {
          if (cancelled) return;
          layer.setGrid(g);
          const fmt = (ms) => (units === 'metric' ? `${Math.round(ms * 3.6)} km/h` : `${Math.round(ms * 2.237)} mph`);
          setInfo(`🌬️ Wind up to ${fmt(g.maxMs)}, gusts ${fmt(g.maxGustMs)} in view`);
        }).catch((e) => !cancelled && setInfo(`🌬️ Wind unavailable${e.message ? ` (${e.message})` : ''}`));
      }, 400);
    };
    m.on('moveend', load);
    load();
    const every = setInterval(load, 30 * 60_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(every);
      m.off('moveend', load);
      layer.remove();
    };
  }, [on, units, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return { info };
}

export function WindLegend({ units }) {
  return (
    <div className="ptype-legend wind-legend" aria-label="Wind speed colors">
      <strong>🌬️</strong>
      {WIND_LEGEND.map((w) => <span key={w.label}><i style={{ background: w.color }} />{w.label}{w.ms ? ` ${units === 'metric' ? `${Math.round(w.ms * 3.6)}+` : `${Math.round(w.ms * 2.237)}+`}` : ''}</span>)}
    </div>
  );
}
