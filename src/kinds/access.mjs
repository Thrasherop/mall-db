// Who may see or change what isn't for everyone: private links with a long random key. Only a hash of a key is kept, so a link can be
// shown once, when it is made. What a key may do is the id of a kind, such as "horse-notes". Also the switch for the public parts.
import { createHash, randomBytes } from 'node:crypto';
const hash = (key) => createHash('sha256').update(key).digest('hex'), NAME = /^\p{L}[\p{L}\p{N} .'-]{0,39}$/u;

export default {
  id: 'access',
  migrations: [
    `CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
     CREATE TABLE keys (id INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL, may TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, made TEXT NOT NULL, used TEXT, revoked TEXT) STRICT;`,
  ],
  setup({ db, today, on }) {
    const api = {
      closed: db.get("SELECT value FROM settings WHERE name = 'closed'")?.value === 'yes',
      close(v) { db.run("INSERT INTO settings VALUES ('closed', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value", v ? 'yes' : 'no'); api.closed = v; },
      /** The person a key belongs to, or null. */
      person(key, may) {
        if (!/^[\w-]{43}$/.test(key ?? '')) return null; const k = db.get('SELECT id, person, used FROM keys WHERE hash = ? AND may = ? AND revoked IS NULL', hash(key), may); if (!k) return null;
        if (k.used !== today()) db.run('UPDATE keys SET used = ? WHERE id = ?', today(), k.id); return k.person;
      },
    };
    on.access = api;
    return {
      ctl: {
        close() { api.close(true); return { closed: true }; }, open() { api.close(false); return { closed: false }; },
        link(name = '', may = 'horse-notes') {
          const n = name.trim(); if (!NAME.test(n)) return { error: 'A name, please: letters, digits, spaces, at most 40.' }; const same = db.get('SELECT person FROM keys WHERE person = ? COLLATE NOCASE', n)?.person ?? n;      // "ann" is the same person as "Ann"
          const key = randomBytes(32).toString('base64url'); db.run('INSERT INTO keys (person, may, hash, made) VALUES (?, ?, ?, ?)', same, may, hash(key), today()); return { person: same, key, others: db.get('SELECT count(*) AS n FROM keys WHERE person = ? AND may = ? AND revoked IS NULL', same, may).n - 1 };
        },
        links: () => ({ links: db.all('SELECT id, person, may, made, used, revoked FROM keys ORDER BY id') }),
        revoke(id) { const k = db.get('SELECT id, person, revoked FROM keys WHERE id = ?', Number(id) || 0); if (!k) return { error: `There is no link number ${id}.` }; if (!k.revoked) db.run('UPDATE keys SET revoked = ? WHERE id = ?', today(), k.id); return { person: k.person }; },
      },
    };
  },
};
