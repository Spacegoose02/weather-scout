import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { api } from '../../api.js';
import { baseMap } from '../basemap.js';
import { radarLoop } from '../map/radarLoop.js';

// Its own file so Leaflet loads in parallel with the rest of the dashboard
// instead of sitting in the main bundle (see Dashboard.jsx).
const darkQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');

// ---- radar ---------------------------------------------------------------------
// A small looping radar map. Tap through to the full-screen radar for products,
// sites and warnings.
export default function RadarCard({ location, size, onOpen }) {
  const el = useRef(null);
  const map = useRef(null);
  const loop = useRef(null);
  const [frames, setFrames] = useState([]);
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false })
      .setView([location.lat, location.lon], size === 's' ? 6 : 7);
    map.current = m;
    baseMap(darkQuery()?.matches ? 'dark' : 'light').addTo(m);
    L.circleMarker([location.lat, location.lon], { radius: 6, color: '#fff', weight: 3, fillColor: '#2f6fde', fillOpacity: 1 }).addTo(m);
    let live = true;
    const load = () => api('/api/radar').then((r) => {
      if (!live) return;
      loop.current?.remove();
      // The same look as the full radar, Canada and Mexico included.
      loop.current = radarLoop(m, r.frames, r);
      setFrames(r.frames);
      setFrame(r.frames.length - 1);
    }).catch(() => {});
    load();
    const refresh = setInterval(load, 5 * 60_000);
    // The card can change size while editing.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      live = false;
      clearInterval(refresh);
      ro.disconnect();
      m.remove();
      loop.current = null;
    };
  }, [location.lat, location.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (frames.length < 2) return;
    // Loop, then rest on the latest frame for a beat.
    const id = setInterval(() => setFrame((f) => (f + 1) % (frames.length + 3)), 550);
    return () => clearInterval(id);
  }, [frames.length]);

  const shown = Math.min(frame, frames.length - 1);
  useEffect(() => {
    const l = loop.current;
    if (!l) return;
    l.radar.forEach((layer, i) => layer.setOpacity(i === shown ? 0.75 : 0));
    l.fill.layers.forEach((layer) => layer.setOpacity(layer === l.fill.byFrame[shown] ? 0.75 : 0));
  }, [shown, frames.length]);

  const t = frames[shown]?.time;
  return (
    <section className="card dash-radar">
      <div className="card-title">
        <h2>📡 Radar</h2>
        <span className="hint">{t ? new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Loading…'}</span>
      </div>
      <div ref={el} className="dash-radar-map" aria-label="Radar loop map" />
      <button className="link" onClick={onOpen}>Open full radar →</button>
    </section>
  );
}

