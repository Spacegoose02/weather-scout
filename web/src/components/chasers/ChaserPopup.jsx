import { useState } from 'react';
import Modal from '../Modal.jsx';
import { freshStreams, readDismissed, shouldWatch, stormyAlerts, writeDismissed } from '../../chasers/chasers.js';
import { useLiveChasers } from './useLiveChasers.js';
import { ChaserPlayer, KidChaserTip, StreamList } from './LiveChasers.jsx';
import '../../chasers/chasers.css';

// A small pop-up in the corner when storm chasers are streaming live: with
// severe alerts near you (default), any time, or never (Live chasers setting).
// Each stream pops up once; dismissing hides those streams for 12 hours.
// When no pop-up is due (no storms near you, or already dismissed), grown-ups
// still get a slim "chasers are live" strip under the tabs, one tap from the
// stream, unless pop-ups are set to Never. `feed` is the app's shared feed.
export default function ChaserPopup({ alerts, kidMode, mode, onMode, feed, onPage, onAll }) {
  const watching = shouldWatch(mode, alerts);
  const own = useLiveChasers({ kid: kidMode, enabled: !feed && watching });
  const { data } = feed || own;
  const [dismissed, setDismissed] = useState(readDismissed);
  const [stripHidden, setStripHidden] = useState(readStripHidden);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(null);
  const all = data?.streams || [];
  const streams = watching ? all : [];
  const fresh = freshStreams(streams, dismissed);

  const dismiss = () => {
    const ids = streams.map((s) => s.videoId);
    writeDismissed(ids);
    setDismissed((d) => [...d, ...ids]);
    setOpen(false);
    setPlaying(null);
  };

  if (open) {
    return (
      <Modal title="🎥 Storm chasers live" wide onClose={dismiss}>
        {kidMode && <KidChaserTip />}
        {kidMode && stormyAlerts(alerts).some((a) => /warning/i.test(a.event)) && (
          <p className="chaser-safety">⚠️ There is a warning where you are. Make sure you are in your safe place first, then watch with a grown-up.</p>
        )}
        {playing && <ChaserPlayer stream={playing} kid={kidMode} onClose={() => setPlaying(null)} />}
        <StreamList streams={streams} onPlay={setPlaying} />
        <p className="hint">
          <button className="link" onClick={() => { onMode('off'); dismiss(); }}>Turn off these pop-ups</button>
          {' '}(you can turn them back on in Learn, Live chasers).
        </p>
      </Modal>
    );
  }
  if (!fresh.length) {
    const showStrip = !kidMode && mode !== 'off' && !onPage && all.length > 0 && !all.every((s) => stripHidden.includes(s.videoId));
    if (!showStrip) return null;
    const hideStrip = () => {
      const ids = all.map((s) => s.videoId);
      writeStripHidden(ids);
      setStripHidden((h) => [...h, ...ids]);
    };
    return (
      <LiveStrip
        streams={all}
        onWatch={() => { setOpen(true); setPlaying(all[0]); }}
        onAll={onAll}
        onHide={hideStrip}
      />
    );
  }
  const n = fresh.length;
  return (
    <aside className="chaser-toast card" role="status" aria-live="polite">
      <span className="live-badge">LIVE</span>
      <div className="chaser-toast-text">
        <strong>{n === 1 ? `${fresh[0].channel} is chasing storms live!` : `${n} storm chasers are live!`}</strong>
        <span className="hint">{stormyAlerts(alerts).length ? 'Severe weather is around. ' : ''}Watch the storms from your couch.</span>
      </div>
      <button onClick={() => { setOpen(true); setPlaying(fresh[0]); }}>Watch</button>
      <button className="ghost" onClick={dismiss} aria-label="Dismiss">✕</button>
    </aside>
  );
}

// The slim "LIVE · Max Velocity is chasing storms" strip under the tabs.
function LiveStrip({ streams, onWatch, onAll, onHide }) {
  const n = streams.length;
  const first = streams[0];
  return (
    <aside className="chaser-strip card" aria-label="Storm chasers live">
      <span className="live-badge">LIVE</span>
      <button className="chaser-strip-text link" onClick={onWatch} title={first.title}>
        {n === 1 ? <><strong>{first.channel}</strong> is chasing storms live</> : <><strong>{first.channel}</strong> and {n - 1} more are chasing storms live</>}
      </button>
      <button onClick={onWatch}>▶ Watch</button>
      {onAll && n > 1 && <button className="ghost" onClick={onAll}>All {n}</button>}
      <button className="ghost" onClick={onHide} aria-label="Hide until a new chaser goes live">✕</button>
    </aside>
  );
}

// Hiding the strip lasts for this visit and only for these streams.
const STRIP_KEY = 'weather-scout:chaser-strip-hidden';
function readStripHidden() {
  try { return JSON.parse(sessionStorage.getItem(STRIP_KEY) || '[]'); } catch { return []; }
}
function writeStripHidden(ids) {
  try { sessionStorage.setItem(STRIP_KEY, JSON.stringify([...new Set([...readStripHidden(), ...ids])].slice(-100))); } catch { /* private mode */ }
}
