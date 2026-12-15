import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { GRADE_COLORS, GRADE_WORDS, powerStars } from '../../../../shared/stormcard.js';
import { warningText } from '../../../../shared/stormcells.js';

const until = (iso) => (iso ? ` until ${new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '');

// A storm's report card: core, height, lightning, hail, spin and motion, each
// with a bar from none to extreme, and power stars from its strongest stat.
export function ReportCardBody({ card, kidMode }) {
  return (
    <div className="report-card">
      <div className="report-card-head">
        <strong>📋 {card.label}</strong>
        <span className="storm-stars" title={card.powerWhy} aria-label={`Storm power ${card.power} of 5. ${card.powerWhy}`}>{powerStars(card.power)}</span>
      </div>
      {(card.warnings || []).map((w) => (
        <p key={w.id} className="storm-warning" style={/^#[0-9a-f]{3,8}$/i.test(w.color || '') ? { borderLeftColor: w.color } : undefined}>
          {kidMode ? `⚠️ The weather service put a ${w.event} on this storm.` : `⚠️ ${warningText(w)}${until(w.ends)}`}
        </p>
      ))}
      {kidMode && <p className="storm-kid">{card.kid}</p>}
      <ul className="storm-stats">
        {card.stats.map((s) => (
          <li key={s.key} className={`grade-${s.grade}`}>
            <span className="stat-name">{s.icon} {s.label}</span>
            <b>{s.value}</b>
            {s.key !== 'motion' && <i className="stat-bar" style={{ '--w': `${Math.max(8, s.grade * 25)}%`, '--c': GRADE_COLORS[s.grade] }} title={GRADE_WORDS[s.grade]} />}
            <small>{kidMode ? s.kid : s.detail}</small>
          </li>
        ))}
      </ul>
      {card.notes.map((n) => <p key={n.text} className="storm-note">{kidMode ? n.kid : n.text}</p>)}
    </div>
  );
}

export default function StormReportCard({ id, kidMode }) {
  const [card, setCard] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    setErr('');
    api(`/api/cells/${encodeURIComponent(id)}/card`)
      .then((c) => live && setCard(c))
      .catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [id]);
  if (err) return <p className="hint">Report card unavailable: {err}</p>;
  if (!card) return <p className="hint">Loading report card…</p>;
  return <ReportCardBody card={card} kidMode={kidMode} />;
}
