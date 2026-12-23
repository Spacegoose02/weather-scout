import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const KIND = { manual: 'made by hand', daily: 'daily', 'before-restore': 'saved just before a restore', uploaded: 'uploaded' };

export const backupSize = (bytes) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
  : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB`
  : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function restoredText(r) {
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  const parts = [n(r.people, 'person', 'people'), n(r.journalEntries, 'journal entry', 'journal entries'), n(r.photos, 'photo', 'photos'), n(r.dashboards, 'dashboard', 'dashboards')];
  let s = `Restored ${parts.join(', ')}.`;
  if (r.restartNeeded) s += ' Restart Weather Scout so push alerts and camera feeds use the restored settings.';
  if (r.signedOut) s += ' Your username is not in that backup, so sign in with an account from it.';
  return s;
}

// Family & settings › Backups: everything the family made (people, journals,
// photos, badges, dashboards, settings) in one file, saved daily and on demand,
// and put back from a saved backup or a file.
export default function BackupsPanel() {
  const [data, setData] = useState({ backups: [], keep: 0, dir: '' });
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const load = () => api('/api/admin/backups').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const act = async (fn) => {
    setError('');
    setNote('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      load();
    }
  };

  // The whole app's data changed: reload so every tab shows it.
  const restored = (r) => {
    alert(restoredText(r));
    window.location.reload();
  };

  const restoreSaved = (b) => {
    if (!confirm(`Put everything back the way it was on ${new Date(b.createdAt).toLocaleString()}? Anything added since then is replaced. A backup of today's data is saved first, so you can undo this.`)) return;
    act(async () => restored(await api(`/api/admin/backups/${encodeURIComponent(b.name)}/restore`, { method: 'POST' })));
  };

  const restoreFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm(`Restore everything from ${file.name}? The family's data here is replaced with what is in that file. A backup of today's data is saved first, so you can undo this.`)) return;
    act(async () => {
      const res = await fetch('/api/admin/restore', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body: file });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Restore failed (${res.status})`);
      restored(body);
    });
  };

  return (
    <>
      <h3>Backups</h3>
      <p className="hint">
        One file with everything the family made here: people and passwords, journals, Seasons photos, badges, dashboards,
        the safety plan and these settings.{' '}
        {data.keep ? `A backup is saved every day and the newest ${data.keep} are kept.` : 'Daily backups are off (BACKUP_KEEP=0).'}{' '}
        They are in <code>{data.dir}</code>. Download one now and then to keep a copy somewhere else, like a USB stick or cloud drive.
        The file holds passwords and API keys, so keep it private.
      </p>
      {data.lastError && <p className="error-text">The last daily backup failed: {data.lastError}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
      {note && <p className="hint" role="status">{note}</p>}
      <div className="backup-actions">
        <button disabled={busy} onClick={() => act(async () => setNote(`Saved ${(await api('/api/admin/backups', { method: 'POST' })).backup.name}.`))}>💾 Back up now</button>
        <button className="ghost" disabled={busy} onClick={() => fileRef.current?.click()}>📂 Restore from a file…</button>
        <input ref={fileRef} type="file" accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3,application/x-sqlite3" hidden onChange={restoreFile} />
      </div>
      {data.backups.length === 0 ? (
        <p className="hint">No backups yet.</p>
      ) : (
        <table className="users backups">
          <thead><tr><th>Saved</th><th>Kind</th><th>Size</th><th /></tr></thead>
          <tbody>
            {data.backups.map((b) => (
              <tr key={b.name}>
                <td>{new Date(b.createdAt).toLocaleString()}</td>
                <td>{KIND[b.kind] || b.kind}</td>
                <td>{backupSize(b.size)}</td>
                <td className="row-actions">
                  <a className="link" href={`/api/admin/backups/${encodeURIComponent(b.name)}`} download={b.name}>download</a>
                  <button className="link" disabled={busy} onClick={() => restoreSaved(b)}>restore</button>
                  <button className="link danger" disabled={busy} onClick={() => confirm(`Delete the backup from ${new Date(b.createdAt).toLocaleString()}?`) && act(() => api(`/api/admin/backups/${encodeURIComponent(b.name)}`, { method: 'DELETE' }))}>delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hint">Each person can also download their own journal, photos and badges as a .zip from ⚙️ Settings, or use <strong>export</strong> next to their name under People.</p>
    </>
  );
}
