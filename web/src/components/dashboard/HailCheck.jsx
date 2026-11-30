import { useEffect, useState } from 'react';
import { api } from '../../api.js';

// "Did hail hit our house?" The biggest hail the radars estimated (MRMS MESH)
// and the strongest rotation track within 2 miles in the last 24 hours.
export default function HailCheck({ location, kidMode, size }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    setErr('');
    const load = () => api(`/api/mrms/near?lat=${location.lat}&lon=${location.lon}`).then((r) => live && setD(r)).catch((e) => live && setErr(e.message));
    load();
    const id = setInterval(load, 10 * 60_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [location.lat, location.lon]);

  const title = '🧊 Hail & rotation';
  if (err) return <section className="card dash-hail"><h2>{title}</h2><p className="hint">{err}</p></section>;
  if (!d) return <section className="card dash-hail"><h2>{title}</h2><p className="hint">Checking the radar…</p></section>;
  if (!d.inCoverage) return <section className="card dash-hail"><h2>{title}</h2><p className="hint">Hail swaths and rotation tracks cover the lower 48 US states only.</p></section>;

  const hit = d.hail?.word;
  return (
    <section className={`card dash-hail ${size}`}>
      <div className="card-title">
        <h2>{title}</h2>
        {hit && <span className="hail-pill">{d.hail.inches}″ {d.hail.word}</span>}
      </div>
      {kidMode ? (
        <p>{hit ? `The radar spotted hail about the size of a ${d.hail.word} near here in the last day. Ask a grown-up to check the car and roof!` : 'No hail near here in the last day.'}</p>
      ) : (
        <>
          {d.hail && <p>{d.hail.text}</p>}
          {size !== 's' && d.rotation && <p>{d.rotation.text}</p>}
        </>
      )}
      {size !== 's' && <p className="hint">Turn on 🧊 Hail swaths and 🌀 Rotation tracks in the map's Layers to see where storms went.</p>}
      <p className="source">{d.source}{d.hail?.validTime ? `, ${new Date(d.hail.validTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</p>
    </section>
  );
}
