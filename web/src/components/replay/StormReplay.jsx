import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { api } from '../../api.js';
import { baseMap } from '../basemap.js';
import { speak, stopSpeaking, canSpeak } from '../../kid/speak.js';
import { trackProgress } from '../../kid/badges.js';
import { prefersLessMotion } from '../../a11y.js';
import './replay.css';

const dark = () => window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
const FRAME_MS = 750;

// The story line for the current frame: the last step at or before it.
export function stepAt(steps, time) {
  let cur = null;
  for (const s of steps || []) if (s.at <= time) cur = s;
  return cur || steps?.[0] || null;
}

function frameLabel(iso, tz) {
  try {
    return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', ...(tz ? { timeZone: tz } : {}) });
  } catch {
    return new Date(iso).toLocaleString();
  }
}
// Famous storms are told in the time zone where they happened.
const STORM_TZ = { 'derecho-2020': 'America/Chicago', 'derecho-2012': 'America/New_York', 'blizzard-2016': 'America/New_York', 'lake-effect-2022': 'America/New_York', 'harvey-2017': 'America/Chicago', 'ian-2022': 'America/New_York', 'moore-2013': 'America/Chicago', 'el-reno-2013': 'America/Chicago', 'outbreak-2011': 'America/Chicago', 'quad-state-2021': 'America/Chicago' };

// The radar player: archived NEXRAD mosaic frames over a base map, a scrubber,
// and Rocky's narration for the part of the storm on screen.
function Player({ storm, kid, onFinished }) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef(new Map());
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(!prefersLessMotion());
  const [readAlong, setReadAlong] = useState(false);
  const done = useRef(false);
  const frames = storm.frames || [];
  const tz = STORM_TZ[storm.id];

  useEffect(() => {
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    baseMap(dark() ? 'dark' : 'light').addTo(m);
    m.attributionControl.addAttribution('Radar archive: <a href="https://mesonet.agron.iastate.edu/" target="_blank" rel="noopener">Iowa Environmental Mesonet</a> / NWS NEXRAD');
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      layers.current = new Map();
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    for (const l of layers.current.values()) l.remove();
    layers.current = new Map();
    done.current = false;
    setI(0);
    if (storm.center) m.setView(storm.center, storm.zoom || 7);
  }, [storm.id, storm.start]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep a few frames loaded around the one showing, so the loop stays smooth
  // without asking for every tile of every frame at once.
  useEffect(() => {
    const m = map.current;
    if (!m || !frames.length) return;
    const want = new Set([i, (i + 1) % frames.length, (i + 2) % frames.length, (i + 3) % frames.length]);
    for (const k of want) {
      if (!layers.current.has(k)) layers.current.set(k, L.tileLayer(frames[k].url, { opacity: 0, zIndex: 5, maxNativeZoom: 9, maxZoom: 12 }).addTo(m));
    }
    for (const [k, l] of layers.current) {
      if (want.has(k) || k === (i - 1 + frames.length) % frames.length) l.setOpacity(k === i ? 0.75 : 0);
      else {
        l.remove();
        layers.current.delete(k);
      }
    }
  }, [i, frames]);

  useEffect(() => {
    if (!playing || frames.length < 2) return undefined;
    const id = setInterval(() => setI((n) => {
      const next = (n + 1) % frames.length;
      if (next === 0 && !done.current) {
        done.current = true;
        onFinished?.();
      }
      return next;
    }), FRAME_MS);
    return () => clearInterval(id);
  }, [playing, frames.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const time = frames[i]?.time || storm.start;
  const step = stepAt(storm.steps, time);
  const text = step ? (kid ? step.kid || step.adult : step.adult) : '';
  const lastSpoken = useRef('');
  useEffect(() => {
    if (readAlong && text && text !== lastSpoken.current) {
      lastSpoken.current = text;
      setPlaying(false); // pause while Rocky talks; press play to go on
      speak(text);
    }
  }, [readAlong, text]);
  useEffect(() => () => stopSpeaking(), []);

  return (
    <div className="replay-player">
      <div className="replay-map" ref={el} role="img" aria-label={`Radar replay of ${storm.title}`} />
      <div className="replay-time" aria-live="off">{frameLabel(time, tz)}</div>
      <div className="replay-controls">
        <button onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '⏸' : '▶'}</button>
        <input type="range" min={0} max={Math.max(0, frames.length - 1)} value={i} aria-label="Radar frame" onChange={(e) => { setPlaying(false); setI(Number(e.target.value)); }} />
        <span className="hint">{i + 1}/{frames.length}</span>
        {canSpeak() && <label className="check replay-read"><input type="checkbox" checked={readAlong} onChange={(e) => setReadAlong(e.target.checked)} /> 🔊 {kid ? 'Rocky reads along' : 'Read along'}</label>}
      </div>
      {text && <p className="replay-story" aria-live="polite"><span aria-hidden>🦝</span> {text}</p>}
      <ol className="replay-steps">
        {(storm.steps || []).map((s) => {
          const idx = Math.max(0, frames.findIndex((f) => f.time >= s.at));
          return (
            <li key={s.at} className={s === step ? 'on' : ''}>
              <button className="link" onClick={() => { setPlaying(false); setI(idx); }}>{frameLabel(s.at, tz).replace(/^\w+ \d+, /, '')}</button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const todayIso = () => new Date().toISOString().slice(0, 10);

// Storm replay: famous storms, the biggest rain near you this week, or any day since 1995.
export default function StormReplay({ location, kidMode = false, audience }) {
  const kid = audience ? audience === 'kid' : kidMode;
  const [storms, setStorms] = useState([]);
  const [recent, setRecent] = useState(null);
  const [pick, setPick] = useState(null);
  const [custom, setCustom] = useState({ date: '', time: '12:00', hours: 6 });
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    api(`/api/replay/storms?kid=${kid ? 1 : 0}`).then((d) => {
      if (!live) return;
      setStorms(d.storms);
      setPick((p) => p || d.storms[0] || null);
    }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [kid]);
  useEffect(() => {
    if (!location) return undefined;
    let live = true;
    api(`/api/replay/recent?lat=${location.lat}&lon=${location.lon}`).then((d) => live && setRecent(d.storm)).catch(() => {});
    return () => { live = false; };
  }, [location?.lat, location?.lon]);

  const list = useMemo(() => (recent ? [recent, ...storms] : storms), [recent, storms]);
  const playCustom = async () => {
    setErr('');
    try {
      const start = new Date(`${custom.date}T${custom.time || '00:00'}`); // the viewer's own clock
      const d = await api(`/api/replay/frames?start=${encodeURIComponent(start.toISOString())}&hours=${custom.hours}`);
      const c = location ? [location.lat, location.lon] : [39, -96];
      setPick({ id: `custom-${d.start}`, emoji: '📅', title: `Radar on ${start.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })}`, kind: 'Your pick', start: d.start, end: d.end, center: c, zoom: location ? 7 : 4, frames: d.frames, steps: [] });
    } catch (e) {
      setErr(e.message);
    }
  };
  const finished = () => {
    if (pick && !pick.id.startsWith('custom-')) trackProgress({ replays: { [pick.id === 'recent' ? `recent-${pick.start.slice(0, 10)}` : pick.id]: 1 } }).catch(() => {});
  };

  return (
    <section className="card storm-replay">
      <div className="card-title">
        <h2>📼 {kid ? "Rocky's storm replay" : 'Storm replay'}</h2>
        <span className="hint">{kid ? 'Watch real storms from the past on real radar!' : 'Archived national radar, every 5 minutes since 1995'}</span>
      </div>
      <div className="replay-list" role="list">
        {list.map((s) => (
          <button key={s.id} role="listitem" className={`replay-pick${pick?.id === s.id ? ' active' : ''}`} onClick={() => setPick(s)} aria-pressed={pick?.id === s.id}>
            <span className="replay-emoji" aria-hidden>{s.emoji}</span>
            <span><b>{s.title}</b><small>{s.kind} · {s.date}</small></span>
          </button>
        ))}
      </div>
      {pick && (
        <>
          {pick.blurb && <p className="replay-blurb">{pick.blurb}</p>}
          {pick.frames?.length ? <Player storm={pick} kid={kid} onFinished={finished} /> : <p className="hint">No radar frames for that time.</p>}
        </>
      )}
      <details className="replay-custom">
        <summary>📅 {kid ? 'Pick your own day' : 'Replay any day since 1995'}</summary>
        <div className="row">
          <label>Day <input type="date" min="1995-01-01" max={todayIso()} value={custom.date} onChange={(e) => setCustom({ ...custom, date: e.target.value })} /></label>
          <label>Starting <input type="time" value={custom.time} onChange={(e) => setCustom({ ...custom, time: e.target.value })} /></label>
          <label>For <select value={custom.hours} onChange={(e) => setCustom({ ...custom, hours: Number(e.target.value) })}>{[3, 6, 12, 24].map((h) => <option key={h} value={h}>{h} hours</option>)}</select></label>
          <button disabled={!custom.date} onClick={playCustom}>▶ Play</button>
        </div>
        <p className="hint">Lower 48 only. Before November 2010 the archive has fewer colors.</p>
      </details>
      {err && <p className="error">{err}</p>}
    </section>
  );
}
