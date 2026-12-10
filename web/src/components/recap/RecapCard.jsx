import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { t } from '../../i18n.js';
import { badgeById } from '../../kid/badges.js';
import SpeakButton from '../kid/SpeakButton.jsx';
import './recap.css';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const short = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// Weekly family recap: the last 7 days of weather, what everyone did in the
// app (signed in only) and a look at next week. The same recap goes out on
// Sunday evenings as a push (🔔 alerts › Weekly family recap) and by email.
export default function RecapCard({ location, units, kidMode, size, user, onAlerts }) {
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    api(`/api/recap?lat=${location.lat}&lon=${location.lon}&units=${units}`).then((d) => live && setR(d)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [location.lat, location.lon, units, user?.id]);

  const head = <h2>📬 {kidMode ? t('My week in weather') : t('Week in review')}</h2>;
  if (err) return <section className="card dash-recap">{head}<p className="hint">{err}</p></section>;
  if (!r) return <section className="card dash-recap">{head}<p className="hint">{t('Looking back at the week…')}</p></section>;
  const w = r.weather;
  const f = r.family;
  const say = [w?.headline, ...(w?.facts || []).map((x) => `${x.label}: ${x.text}.`), w?.ahead?.text].filter(Boolean).join(' ');
  return (
    <section className={`card dash-recap ${size}`}>
      <div className="card-title">{head}{w && <span className="hint">{short(w.from)} – {short(w.to)}</span>}</div>
      {!w ? <p className="hint">{t('The week’s weather is not available right now.')}</p> : (
        <>
          <p className="recap-headline">{w.headline}</p>
          <ul className="recap-facts">
            {w.facts.map((x) => <li key={x.id}><span aria-hidden>{x.emoji}</span><span><small>{x.label}</small><b>{x.text}</b></span></li>)}
          </ul>
        </>
      )}
      {f && size !== 's' && (
        f.people.length ? (
          <div className="recap-family">
            <h3>{kidMode ? 'What we did' : 'What the family did'}</h3>
            <ul>
              {f.people.map((p) => (
                <li key={p.name}>
                  <b>{p.name}</b>{' '}
                  <span>{[p.badges.length && plural(p.badges.length, 'badge'), p.journal && plural(p.journal, 'journal page'), p.science && plural(p.science, 'science reading'), p.reports && plural(p.reports, 'weather report')].filter(Boolean).join(' · ')}</span>
                  {p.badges.length > 0 && <span className="recap-badges" aria-label="Badges earned">{p.badges.slice(0, 8).map((id) => <span key={id} title={badgeById[id]?.name || id}>{badgeById[id]?.emoji || '🏅'}</span>)}</span>}
                </li>
              ))}
            </ul>
          </div>
        ) : <p className="hint">{t('No badges, journal pages or science readings this week yet. There is still time!')}</p>
      )}
      {!f && size !== 's' && <p className="hint">{t('Sign in to see what the family did this week.')}</p>}
      {w?.ahead && <p className="recap-ahead">🔭 {w.ahead.text}</p>}
      <div className="row recap-actions">
        {kidMode && say && <SpeakButton text={say} label="Hear Rocky" />}
        {onAlerts && size === 'l' && <button className="link" onClick={onAlerts}>📲 {t('Get it every Sunday evening')}</button>}
      </div>
    </section>
  );
}
