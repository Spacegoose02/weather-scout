import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { t } from '../../i18n.js';
import { trackProgress, localDay } from '../../kid/badges.js';
import { CLOUD_TYPES } from '../../learn/topics.js';
import { SCIENCE_KINDS, SKY_COVER, FALLING } from '../../../../shared/science.js';
import SpeakButton from '../kid/SpeakButton.jsx';
import RockyFace from '../RockyFace.jsx';
import './science.css';

const KIND_ORDER = ['rain', 'snow', 'sky', 'falling'];

export function readingText(o) {
  const r = o.reading || {};
  if (o.kind === 'rain') return `${r.value} ${o.units === 'metric' ? 'mm' : 'in'}`;
  if (o.kind === 'snow') return `${r.value} ${o.units === 'metric' ? 'cm' : 'in'}`;
  if (o.kind === 'sky') return `${SKY_COVER.find((c) => c.id === r.cover)?.label || r.cover}${r.clouds?.length ? ` · ${r.clouds.join(', ')}` : ''}`;
  if (o.kind === 'falling') return FALLING.find((f) => f.id === r.type)?.label || r.type;
  return '';
}

const when = (t0) => new Date(t0).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });

// One "share with real scientists" box for a fresh reading.
function ShareBox({ share, kidMode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(share.line);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="sci-share">
      <p><b>🌎 {kidMode ? 'Help real scientists' : 'Send it to a real science program'}: {share.name}</b></p>
      <p className="hint">{share.what}{kidMode ? ' Ask a grown-up to help you sign up.' : ''}</p>
      <p className="sci-line"><code>{share.line}</code></p>
      <div className="row">
        <button className="ghost" onClick={copy}>{copied ? '✓ Copied' : '📋 Copy my reading'}</button>
        <a className="ghost-link" href={share.url} target="_blank" rel="noopener noreferrer">Open {share.name} ↗</a>
      </div>
    </div>
  );
}

// Science station: kids measure rain, snow, the sky and what's falling, see how
// it compares with the weather model right away, and can pass it on to
// CoCoRaHS, mPING or NASA GLOBE. Readings are saved for the family (sign-in).
export default function ScienceStation({ location, units, user, kidMode = true, size = 'l', onSignIn }) {
  const [kind, setKind] = useState('rain');
  const [value, setValue] = useState('');
  const [cover, setCover] = useState(null);
  const [clouds, setClouds] = useState([]);
  const [type, setType] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [fresh, setFresh] = useState(null);
  const [data, setData] = useState(null);
  const metric = units === 'metric';

  const load = useCallback(() => {
    if (!user || !location) return;
    api(`/api/science?lat=${location.lat}&lon=${location.lon}&units=${units}`).then(setData).catch((e) => setErr(e.message));
  }, [user?.id, location?.lat, location?.lon, units]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);

  const title = <h2>🔬 {kidMode ? t("Rocky's science station") : t('Science station')}</h2>;
  if (!user) {
    return (
      <section className={`card science ${size}`}>
        {title}
        <p>{kidMode ? 'Measure the rain, the snow and the sky like a real weather scientist, and see if the weather model got it right!' : 'Kids log rain gauge, snow, sky cover and "what is falling" readings, compare them with the model and pass them on to CoCoRaHS, mPING and NASA GLOBE.'}</p>
        {onSignIn ? <button onClick={onSignIn}>{t('Sign in to save your readings')}</button> : <p className="hint">{t('Sign in to save your readings.')}</p>}
      </section>
    );
  }

  const ready = kind === 'rain' || kind === 'snow' ? value !== '' && Number(value) >= 0 : kind === 'sky' ? !!cover : !!type;
  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      const body = { kind, lat: location.lat, lon: location.lon, units };
      if (kind === 'rain' || kind === 'snow') body.value = Number(value);
      if (kind === 'sky') Object.assign(body, { cover, clouds });
      if (kind === 'falling') body.type = type;
      const o = await api('/api/science', { method: 'POST', body });
      setFresh(o);
      setValue('');
      setCover(null);
      setClouds([]);
      setType(null);
      const day = o.day || localDay();
      const patch = { sciDays: { [day]: 1 } };
      if (kind === 'rain') patch.sciRain = { [day]: 1 };
      if (kind === 'sky') patch.sciSky = { [day]: 1 };
      if (o.compare?.match) patch.sciMatch = { [day]: 1 };
      if (kind === 'sky' && o.reading.clouds?.length) patch.clouds = Object.fromEntries(o.reading.clouds.map((c) => [c, day]));
      trackProgress(patch).catch(() => {});
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id) => {
    try {
      await api(`/api/science/${id}`, { method: 'DELETE' });
      if (fresh?.id === id) setFresh(null);
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const s = data?.stats;
  return (
    <section className={`card science ${size}`}>
      <div className="card-title">{title}{s && <span className="hint">{s.total} reading{s.total === 1 ? '' : 's'}{s.streak > 1 ? ` · 🔥 ${s.streak} days in a row` : ''}</span>}</div>
      {kidMode && <p className="sci-intro"><RockyFace /> Real scientists need real measurements. Yours count too!</p>}

      <div className="sci-kinds" role="tablist" aria-label="What did you measure?">
        {KIND_ORDER.map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'active' : 'ghost'} onClick={() => { setKind(k); setFresh(null); setErr(''); }}>
            <span aria-hidden>{SCIENCE_KINDS[k].emoji}</span> {kidMode ? SCIENCE_KINDS[k].kidName : SCIENCE_KINDS[k].name}
          </button>
        ))}
      </div>

      <div className="sci-form" role="tabpanel">
        {(kind === 'rain' || kind === 'snow') && (
          <>
            <p className="hint">
              {kind === 'rain'
                ? (kidMode ? 'Check your rain gauge at the same time each morning (scientists use 7 AM). Read the line at the bottom of the curve, then empty it!' : 'Read the gauge once a day, ideally around 7 AM, then empty it. Enter the total since the last reading.')
                : (kidMode ? 'Push a ruler straight down into the new snow in a flat spot away from buildings. Try 3 spots and use the middle number.' : 'Measure new snow on a flat surface away from drifts; take three measurements and use the average.')}
            </p>
            <label className="sci-amount">
              <span>{kind === 'rain' ? 'Rain in the gauge' : 'New snow'}</span>
              <input type="number" inputMode="decimal" min="0" step={metric ? '0.5' : '0.01'} value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === 'rain' ? (metric ? '6.5' : '0.25') : (metric ? '5' : '2')} />
              <span>{kind === 'rain' ? (metric ? 'mm' : 'inches') : (metric ? 'cm' : 'inches')}</span>
            </label>
          </>
        )}
        {kind === 'sky' && (
          <>
            <p className="hint">{kidMode ? 'Go outside and look at the whole sky. How much of it is covered by clouds?' : 'Estimate the share of the whole sky covered by cloud (GLOBE classes).'}</p>
            <div className="sci-choices">
              {SKY_COVER.map((c) => (
                <button key={c.id} className={cover === c.id ? 'active' : 'ghost'} aria-pressed={cover === c.id} onClick={() => setCover(c.id)}>
                  <span aria-hidden>{c.emoji}</span> {kidMode ? c.kid : c.label}<small>{c.min}–{Math.min(100, c.max)}%</small>
                </button>
              ))}
            </div>
            <p className="hint">{kidMode ? 'Can you name any clouds? (optional)' : 'Cloud types (optional)'}</p>
            <div className="sci-chips">
              {CLOUD_TYPES.map((c) => (
                <button key={c.id} className={clouds.includes(c.id) ? 'chip active' : 'chip'} aria-pressed={clouds.includes(c.id)} onClick={() => setClouds((l) => (l.includes(c.id) ? l.filter((x) => x !== c.id) : [...l, c.id].slice(0, 5)))}>
                  {c.emoji} {c.name}
                </button>
              ))}
            </div>
          </>
        )}
        {kind === 'falling' && (
          <>
            <p className="hint">{kidMode ? 'Hold out your hand or look out the window. What is falling from the sky right now?' : 'What is reaching the ground right now (mPING categories)?'}</p>
            <div className="sci-choices">
              {FALLING.map((f) => (
                <button key={f.id} className={type === f.id ? 'active' : 'ghost'} aria-pressed={type === f.id} onClick={() => setType(f.id)}>
                  <span aria-hidden>{f.emoji}</span> {f.label}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="row">
          <button disabled={!ready || busy} onClick={send}>{busy ? 'Sending…' : kidMode ? 'Send my reading 🚀' : 'Save reading'}</button>
        </div>
        {err && <p className="error">{err}</p>}
      </div>

      {fresh && (
        <div className={`sci-result ${fresh.compare?.match ? 'match' : fresh.compare?.match === false ? 'miss' : ''}`} aria-live="polite">
          <p><b>{fresh.compare?.match ? '✅ ' : fresh.compare?.match === false ? '🔍 ' : ''}{fresh.compare?.text}</b></p>
          {kidMode && fresh.compare?.text && <SpeakButton text={fresh.compare.text} label="Hear Rocky" />}
          {fresh.share && <ShareBox share={fresh.share} kidMode={kidMode} />}
        </div>
      )}

      {s && size !== 's' && (
        <ul className="sci-stats" aria-label="My science stats">
          <li><b>{s.days}</b><small>days</small></li>
          <li><b>{s.byKind.rain}</b><small>rain</small></li>
          <li><b>{s.byKind.sky}</b><small>sky</small></li>
          <li><b>{s.matches}</b><small>matches</small></li>
        </ul>
      )}

      {data?.mine?.length > 0 && size !== 's' && (
        <details className="sci-log">
          <summary>{kidMode ? 'My science log' : 'My readings'} ({data.mine.length})</summary>
          <ul>
            {data.mine.slice(0, 20).map((o) => (
              <li key={o.id}>
                <span aria-hidden>{o.emoji}</span>
                <span><b>{readingText(o)}</b> <small>{when(o.t)}</small>{o.compare?.text && <small className="sci-cmp">{o.compare.match ? '✅' : o.compare.match === false ? '🔍' : ''} {o.compare.text}</small>}</span>
                <button className="link" onClick={() => remove(o.id)} aria-label={`Delete ${o.name} reading`}>✕</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {data?.family?.length > 0 && size === 'l' && (
        <div className="sci-family">
          <h3>{kidMode ? 'Family scientists this week' : 'Family readings this week'}</h3>
          {data.leaderboard.length > 1 && <p className="hint">{data.leaderboard.map((p) => `${p.name} ${p.n}`).join(' · ')}</p>}
          <ul>
            {data.family.slice(0, 8).map((o) => (
              <li key={o.id}><span aria-hidden>{o.emoji}</span> <b>{o.by}</b> {readingText(o)} <small>{when(o.t)}</small></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
