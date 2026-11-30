import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { RULE_CHOICES, RULE_INFO } from '../../../shared/thresholds.js';
import { ALERT_MILES } from '../../../shared/lightning.js';

const LEVEL_NAMES = { warning: 'Warnings', watch: 'Watches', advisory: 'Advisories' };
const FLAG_RULES = ['rain', 'snow', 'cell'];
const NUMBER_RULES = ['freeze', 'gust', 'heat'];

// Family & settings › Home Assistant › Webhooks: POST a JSON message to a URL
// (a Home Assistant webhook trigger, Node-RED, a script) on warnings, your own
// weather thresholds and lightning.
export default function WebhooksPanel({ PlaceFinder, units = 'imperial' }) {
  const u = units === 'metric' ? 'metric' : 'imperial';
  const blank = () => ({ name: '', url: '', secret: '', place: null, levels: ['warning'], rules: { units: u }, lightningMiles: 0 });
  const [data, setData] = useState(null);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api('/api/admin/webhooks').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!data) return error ? <p className="error-text">{error}</p> : null;

  const run = async (fn, ok) => {
    setError('');
    setNote('');
    setBusy(true);
    try {
      await fn();
      setNote(ok);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const add = () => run(async () => {
    await api('/api/admin/webhooks', { method: 'POST', body: { ...form, lightningMiles: form.lightningMiles || null } });
    setForm(blank());
  }, 'Webhook added. Press "Send a test" to check it.');
  const setRule = (id, v) => setForm((f) => ({ ...f, rules: { ...f.rules, [id]: v } }));
  const toggleLevel = (l) => setForm((f) => ({ ...f, levels: f.levels.includes(l) ? f.levels.filter((x) => x !== l) : [...f.levels, l] }));
  const what = (w) => [
    ...w.levels.map((l) => LEVEL_NAMES[l]),
    ...Object.entries(w.rules || {}).filter(([k, v]) => RULE_INFO[k] && v != null && v !== false).map(([k]) => RULE_INFO[k].name),
    ...(w.lightningMiles ? [`lightning within ${w.lightningMiles} mi`] : []),
  ].join(', ');

  return (
    <div className="email-recipients webhooks">
      <h4>Webhooks</h4>
      <p className="hint">Weather Scout sends a JSON POST (<code>event</code>, <code>title</code>, <code>message</code>, <code>place</code>, and the alert or rule) when something happens. In Home Assistant, make an automation with a <em>Webhook</em> trigger and paste its address here. With a secret, each message is signed in <code>X-WeatherScout-Signature</code> (sha256 HMAC of the body).</p>
      {data.webhooks.length > 0 ? (
        <ul className="feeds">
          {data.webhooks.map((w) => (
            <li key={w.id}>
              <strong>{w.name}</strong> · {w.place.name || `${w.place.lat}, ${w.place.lon}`}
              <span className="hint"> · {what(w)}{w.enabled ? '' : ' · paused'}{w.lastStatus ? ` · last: ${w.lastStatus}${w.lastAt ? ` (${new Date(`${w.lastAt}Z`).toLocaleString()})` : ''}` : ''}</span>
              <span className="row-actions">
                <button type="button" className="link" disabled={busy} onClick={() => run(() => api(`/api/admin/webhooks/${w.id}/test`, { method: 'POST' }), 'Test sent.')}>Send a test</button>
                <button type="button" className="link" disabled={busy} onClick={() => run(() => api(`/api/admin/webhooks/${w.id}`, { method: 'PATCH', body: { enabled: !w.enabled } }), w.enabled ? 'Paused.' : 'Resumed.')}>{w.enabled ? 'Pause' : 'Resume'}</button>
                <button type="button" className="link danger" disabled={busy} onClick={() => run(() => api(`/api/admin/webhooks/${w.id}`, { method: 'DELETE' }), 'Removed.')}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="hint">No webhooks yet.</p>}
      <fieldset className="email-add">
        <legend>Add a webhook</legend>
        <div className="ai-row">
          <label><span>Name</span><input type="text" value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Home Assistant" /></label>
          <label><span>Address</span><input type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="http://homeassistant.local:8123/api/webhook/weather-scout" /></label>
          <label><span>Secret (optional)</span><input type="text" value={form.secret} maxLength={200} onChange={(e) => setForm({ ...form, secret: e.target.value })} autoComplete="off" /></label>
        </div>
        <p className="hint">Place: {form.place ? <strong>{form.place.name}</strong> : 'find it below'}</p>
        <PlaceFinder onPick={(h) => setForm((f) => ({ ...f, place: { lat: h.lat, lon: h.lon, name: h.name } }))} />
        <div className="email-kinds">
          {Object.entries(LEVEL_NAMES).map(([k, label]) => <label key={k}><input type="checkbox" checked={form.levels.includes(k)} onChange={() => toggleLevel(k)} /> {label}</label>)}
          {FLAG_RULES.map((id) => <label key={id}><input type="checkbox" checked={!!form.rules[id]} onChange={(e) => setRule(id, e.target.checked)} /> {RULE_INFO[id].emoji} {RULE_INFO[id].name}</label>)}
          {NUMBER_RULES.map((id) => {
            const c = RULE_CHOICES[u][id];
            const on = form.rules[id] != null && form.rules[id] !== false;
            return (
              <label key={id}>
                <input type="checkbox" checked={on} onChange={(e) => setRule(id, e.target.checked ? c.default : null)} /> {RULE_INFO[id].emoji} {RULE_INFO[id].name}
                {on && (
                  <select value={form.rules[id]} onChange={(e) => setRule(id, Number(e.target.value))} aria-label={`${RULE_INFO[id].name} number`}>
                    {c.options.map((v) => <option key={v} value={v}>{v} {c.unit}</option>)}
                  </select>
                )}
              </label>
            );
          })}
          <label>⚡ Lightning within{' '}
            <select value={form.lightningMiles} onChange={(e) => setForm({ ...form, lightningMiles: Number(e.target.value) })}>
              <option value={0}>Off</option>
              {ALERT_MILES.map((m) => <option key={m} value={m}>{m} miles</option>)}
            </select>
          </label>
        </div>
        <div className="ai-actions"><button type="button" disabled={busy || !form.name || !form.url || !form.place} onClick={add}>Add</button></div>
      </fieldset>
      {note && <p className="ok-text" role="status">{note}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}
