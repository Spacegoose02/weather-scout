// Pro overlays for the Radar & Cams map: MRMS hail swaths and rotation tracks.
// Each is one server-made image for the lower 48 (already in map projection),
// refreshed every 5 minutes while it is on.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { api } from '../../api.js';

const MRMS_LAYERS = { hail: 'hail24', rotation: 'rotation24' };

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
          else overlays.current[layer] = L.imageOverlay(url, bounds, { pane: 'mrmsPane', opacity: 0.85, interactive: false, attribution: 'Hail & rotation: NOAA MRMS' }).addTo(m);
          setLegends((l) => ({ ...l, [layer]: d.legend }));
          setInfo((i) => ({ ...i, [layer]: `${layer === 'hail' ? 'Hail swaths' : 'Rotation tracks'} to ${d.validTime ? new Date(d.validTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'now'}` }));
        }).catch(() => !cancelled && setInfo((i) => ({ ...i, [layer]: `${layer === 'hail' ? 'Hail swaths' : 'Rotation tracks'} unavailable` })));
      }
    };
    load();
    const every = setInterval(load, 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(every);
    };
  }, [...deps, show.hail, show.rotation]); // eslint-disable-line react-hooks/exhaustive-deps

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
    <div key={k} className="ptype-legend mrms-legend" aria-label={k === 'hail' ? 'Hail size colors' : 'Rotation strength colors'}>
      <strong>{k === 'hail' ? '🧊 Hail' : '🌪️ Spin'}</strong>
      {stops.map((s) => <span key={s.label} title={s.word || ''}><i style={{ background: s.color }} />{s.label}</span>)}
    </div>
  ));
}
