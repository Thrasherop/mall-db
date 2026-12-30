// What reviewers write about the horses in the Stables. Only someone with a private link can read or write, and only their own notes.
// Nothing is ever overwritten: every save is a new line in the table, and the newest one counts. A page says which line it started
// from; if there is a newer one, written somewhere else, it gets that instead of replacing it, and asks its reader.
// All current notes are also in export/horse-notes.json, for reading on the server without any program.
import path from 'node:path'; import fs from 'node:fs'; import { put } from '../db.mjs';
const LONG = 4000, SAVES = 500, NOTES = 600;        // letters in a note, old versions kept of each, and notes of one person
const VERDICTS = [null, 'approved', 'changes'], HORSE = /^[\p{L}\p{N}][\p{L}\p{N} '’.&,-]{0,59}$/u;

/** What was sent, checked and cleaned, or null. The note stays plain text: whoever shows it must show it as text. */
export function goodNote(v, today) {
  if (typeof v.horse !== 'string' || !HORSE.test(v.horse) || !Number.isInteger(v.round) || v.round < 1 || v.round > 99 || !VERDICTS.includes(v.verdict ?? null) || typeof v.note !== 'string' || v.note.length > LONG || !Number.isSafeInteger(v.base ?? 0) || (v.base ?? 0) < 0) return null;
  const note = v.note.toWellFormed().replace(/\r\n?/g, '\n').replace(/[\0-\x08\x0b-\x1f\x7f-\x9f]/g, '').trim();      // no invisible commands for a terminal
  const date = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v.date ?? '') && v.date <= today ? v.date : today; return { horse: v.horse, round: v.round, verdict: v.verdict ?? null, note, date, base: v.base ?? 0 };
}

export default {
  id: 'horse-notes',
  migrations: [
    `CREATE TABLE horse_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL, horse TEXT NOT NULL, round INTEGER NOT NULL, verdict TEXT, note TEXT NOT NULL, date TEXT NOT NULL, saved TEXT NOT NULL) STRICT;
     CREATE INDEX horse_notes_newest ON horse_notes (person, horse, round, id);`,
  ],
  limits: (num) => ({ note: { each: num('NOTES_A_MINUTE', 120), all: 600, seconds: 60 }, notes: { each: 60, all: 600, seconds: 60 } }),
  setup({ db, today, now, no, dir }) {
    const NEWEST = 'id IN (SELECT max(id) FROM horse_notes GROUP BY person, horse, round)', file = path.join(dir, 'export', 'horse-notes.json');
    const newest = (person, horse, round) => db.get('SELECT id AS rev, horse, round, verdict, note, date FROM horse_notes WHERE person = ? AND horse = ? AND round = ? ORDER BY id DESC LIMIT 1', person, horse, round);
    const notes = () => db.all(`SELECT person AS "by", horse, round, verdict, note, date FROM horse_notes WHERE ${NEWEST} AND (verdict IS NOT NULL OR note <> '') ORDER BY horse, round, person`);
    let last = '', sick = ''; const write = () => { try { const l = notes(), s = JSON.stringify(l); if (s === last) return; fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o755 }); put(file, JSON.stringify({ made: new Date(now()).toISOString(), notes: l }, null, 2) + '\n'); last = s; sick = ''; } catch (e) { if (!sick) console.error('export/horse-notes.json could not be written:', e.message); sick = e.message; } }; write();
    return {
      routes: {
        'GET /horse-notes': { key: 'horse-notes', run({ person, may }) { if (!may('notes')) return no(429, 'slow'); return { person, notes: db.all(`SELECT id AS rev, horse, round, verdict, note, date FROM horse_notes WHERE person = ? AND ${NEWEST} ORDER BY horse, round`, person) }; } },
        'POST /horse-notes': { key: 'horse-notes', most: 30000, run({ v, person, may }) {
          const n = goodNote(v, today()); if (!n) return no(400, 'bad', "That note can't be kept."); if (!may('note')) return no(429, 'slow');
          const r = db.together(() => {
            const was = newest(person, n.horse, n.round); if (was ? was.verdict === n.verdict && was.note === n.note : !n.verdict && !n.note) return { rev: was?.rev ?? 0 };      // already so: sent twice, or the same from another device
            if ((was?.rev ?? 0) !== n.base) return { now: { ...(was ?? { rev: 0, horse: n.horse, round: n.round, verdict: null, note: '', date: today() }) } };
            if (!was && db.get('SELECT count(DISTINCT horse || round) AS n FROM horse_notes WHERE person = ?', person).n >= NOTES) return { full: true };
            const rev = Number(db.run('INSERT INTO horse_notes (person, horse, round, verdict, note, date, saved) VALUES (?, ?, ?, ?, ?, ?, ?)', person, n.horse, n.round, n.verdict, n.note, n.date, new Date(now()).toISOString()).lastInsertRowid);
            db.run('DELETE FROM horse_notes WHERE person = ? AND horse = ? AND round = ? AND id NOT IN (SELECT id FROM horse_notes WHERE person = ? AND horse = ? AND round = ? ORDER BY id DESC LIMIT ?)', person, n.horse, n.round, person, n.horse, n.round, SAVES); return { rev, fresh: true };
          });
          if (r.full) return no(409, 'full', 'There are too many notes already.'); if (r.now) return no(409, 'newer', 'It was changed on another device.', { now: r.now }); if (r.fresh) write(); return { rev: r.rev };
        } },
      },
      every: { ms: 60000, run: write },
      ctl: {
        notes: () => ({ notes: notes() }),
        history: (horse) => ({ notes: db.all('SELECT person AS "by", horse, round, verdict, note, saved FROM horse_notes WHERE horse = ? COLLATE NOCASE ORDER BY id', horse ?? '') }),
      },
      status: () => `Horse notes: ${notes().length} current.` + (sick ? ` PROBLEM: export/horse-notes.json could not be written: ${sick}` : ''),
    };
  },
};
