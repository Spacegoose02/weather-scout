import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { t } from '../../i18n.js';
import './garden.css';

const dayName = (date, i) => (i === 0 ? 'Tonight' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }));

// Garden & frost helper: frost in the next three nights, what the soil is warm
// enough to plant, whether to water, and the usual last and first freeze here.
export default function GardenCard({ location, units, kidMode, size }) {
  const [g, setG] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    setErr('');
    api(`/api/garden?lat=${location.lat}&lon=${location.lon}&units=${units}`).then((r) => live && setG(r)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [location.lat, location.lon, units]);

  const head = <h2>🌱 {kidMode ? t("Rocky's garden") : t('Garden & frost')}</h2>;
  if (err) return <section className="card dash-garden">{head}<p className="hint">{err}</p></section>;
  if (!g) return <section className="card dash-garden">{head}<p className="hint">{t('Checking the soil…')}</p></section>;
  const tu = g.units.temp;
  return (
    <section className={`card dash-garden ${size}`}>
      <div className="card-title">{head}</div>
      <p className={`garden-tip${g.frost ? ' frost' : ''}`}>{g.tip}</p>

      <ul className="garden-nights" aria-label="Lows the next three nights">
        {g.nights.map((n, i) => (
          <li key={n.date} className={n.level || 'ok'}>
            <span>{dayName(n.date, i)}</span>
            <b>{n.low == null ? '–' : `${Math.round(n.low)}${tu}`}</b>
            <small>{n.level === 'hard' ? 'Hard freeze' : n.level === 'freeze' ? 'Freeze' : n.level === 'frost' ? 'Frost?' : 'No frost'}</small>
          </li>
        ))}
      </ul>

      {size !== 's' && (
        <>
          <h3>{kidMode ? 'Is the dirt warm enough?' : 'Ready to plant?'}{g.soil && <span className="hint"> {t('Soil')} {Math.round(g.soil.avg)}{tu}{g.soil.change3d != null && Math.abs(g.soil.change3d) >= 1 ? ` (${g.soil.change3d > 0 ? '+' : ''}${Math.round(g.soil.change3d)}° in 3 days)` : ''}</span>}</h3>
          <ul className="garden-crops">
            {g.crops.map((c) => (
              <li key={c.id} className={c.ready ? 'ready' : ''}>
                <span aria-hidden>{c.emoji}</span>
                <span><b>{c.name}</b><small>{c.ready ? `✓ Soil is ${c.soil}${tu}+` : c.why}</small></span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className={`garden-water ${g.water.status}`}>💧 {g.water.text}</p>
      {g.season && size !== 's' && <p className="garden-season">📅 {g.season.text}</p>}
      {size === 'l' && (
        <p className="hint source">
          Soil temperature at 6 cm and rain from Open-Meteo; freeze dates from the Season odds record. Planting temperatures are common rules of thumb.
          {' '}Turn on <b>Frost or freeze tonight</b> in 🔔 alerts for a heads-up to cover plants.
        </p>
      )}
    </section>
  );
}
