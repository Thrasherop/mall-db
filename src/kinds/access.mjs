// The switches: scores, the floor and the lockers together, and the notes, can be closed for visitors and opened again. They stay as they are after a restart.
export default {
  id: 'access',
  migrations: [
    `CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
     CREATE TABLE keys (id INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL, may TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, made TEXT NOT NULL, used TEXT, revoked TEXT) STRICT;`,
    'DROP TABLE keys;',                               // there were private links once
  ],
  setup({ db, on }) {
    const is = (name) => db.get('SELECT value FROM settings WHERE name = ?', name)?.value === 'yes', put = (name, v) => { db.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value', name, v ? 'yes' : 'no'); return v; };
    const api = { closed: is('closed'), notesClosed: is('notes-closed'), close(v) { api.closed = put('closed', v); }, closeNotes(v) { api.notesClosed = put('notes-closed', v); } }; on.access = api;
    const turn = (v) => (what = '') => { if (what && what !== 'notes') return { error: `There is no "${what}" to open or close.` }; if (what) api.closeNotes(v); else api.close(v); return { closed: v }; };
    return { ctl: { close: turn(true), open: turn(false) } };
  },
};
