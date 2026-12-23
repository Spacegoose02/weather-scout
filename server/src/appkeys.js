// Keys for other family apps (Den-Duty, Home Assistant, scripts) and AI assistants
// to read the weather. Only a SHA-256 of each key is stored; the key is shown once.
//
// Each key has scopes, so a key handed to an AI assistant can't also be used as a
// family app key, and the other way round:
//   apps  the kid-safe summary, widgets and dashboard tiles (/api/connect/*)
//   ai    the MCP connector for AI assistants (/mcp), weather only
// Keys made before scopes existed keep working as `apps` keys.
// No scope reaches family data (journals, photos, dashboards, accounts).
import crypto from 'node:crypto';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const KEY_SCOPES = ['apps', 'ai'];
const cleanScopes = (scopes) => {
  const list = KEY_SCOPES.filter((s) => (Array.isArray(scopes) ? scopes : ['apps']).includes(s));
  return list.length ? list : ['apps'];
};
const parseScopes = (raw) => cleanScopes(String(raw || 'apps').split(','));

export class AppKeys {
  constructor(db) {
    this.db = db;
  }

  create(name, scopes) {
    const clean = String(name || '').trim().slice(0, 60) || 'App';
    const list = cleanScopes(scopes);
    const key = `wsk_${crypto.randomBytes(24).toString('base64url')}`;
    const info = this.db.prepare('INSERT INTO app_keys (name, key_hash, hint, scopes) VALUES (?, ?, ?, ?)').run(clean, sha256(key), key.slice(-4), list.join(','));
    return { id: Number(info.lastInsertRowid), name: clean, key, scopes: list };
  }

  list() {
    return this.db.prepare('SELECT id, name, hint, scopes, created_at AS createdAt, last_used_at AS lastUsedAt FROM app_keys ORDER BY id').all()
      .map((r) => ({ ...r, scopes: parseScopes(r.scopes) }));
  }

  revoke(id) {
    return this.db.prepare('DELETE FROM app_keys WHERE id = ?').run(id).changes > 0;
  }

  // Returns the key's row for a valid "Authorization: Bearer wsk_..." header,
  // when the key has `scope`.
  check(header, scope = 'apps') {
    const m = /^Bearer\s+(wsk_[A-Za-z0-9_-]{20,})$/.exec(String(header || '').trim());
    if (!m) return null;
    const row = this.db.prepare('SELECT id, name, scopes FROM app_keys WHERE key_hash = ?').get(sha256(m[1]));
    if (!row) return null;
    const scopes = parseScopes(row.scopes);
    if (!scopes.includes(scope)) return null;
    this.db.prepare("UPDATE app_keys SET last_used_at = datetime('now') WHERE id = ?").run(row.id);
    return { id: row.id, name: row.name, scopes };
  }
}
