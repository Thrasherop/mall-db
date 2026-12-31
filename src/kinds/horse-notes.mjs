// What people write about the horses in the Stables. Everyone says a name once, and has their notes under it on every device. A name is no
// password: this is a guest book. If more comes in than anyone reviewing horses would write, the notes close until the owner has looked.
// Nothing is ever overwritten: every save is a new line in the table, and the newest one counts. A page says which line it started
// from; if there is a newer one, written somewhere else, it gets that instead of replacing it, and asks its reader.
// All current notes are also in export/horse-notes.json, for reading on the server without any program.
import path from 'node:path'; import fs from 'node:fs'; import { put } from '../db.mjs';
const LONG = 4000, SAVES = 500, NOTES = 600, SPAN = 600000, NAME = /^\p{L}[\p{L}\p{N} .'-]{0,39}$/u;        // letters in a note, old versions kept of each, notes of one person, and the ten minutes in which only so much may come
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
  setup({ db, today, now, no, num, dir, on }) {
    const MOST = num('NOTES_BYTES', 10240); let came = [];        // [when, how many bytes]
    /** The name someone gave, as it was first written: "ann" is the same person as "Ann". */
    const called = (v) => { let n; try { n = decodeURIComponent(v ?? '').normalize('NFC').trim(); } catch { return null; } return NAME.test(n) ? db.get('SELECT person FROM horse_notes WHERE person = ? COLLATE NOCASE LIMIT 1', n)?.person ?? n : null; };
    /** Counts what comes in, and closes the notes when it is too much. */
    const tooMuch = (note) => { const t = now(); came = came.filter(([at]) => at > t - SPAN); came.push([t, Math.max(20, Buffer.byteLength(note))]); if (came.reduce((n, [, b]) => n + b, 0) <= MOST) return false; came = []; on.access.closeNotes(true); console.error(`the horse notes are CLOSED: more than ${MOST} bytes in ten minutes. Look with ./db notes, open with ./db open notes`); return true; };
    const CLOSED = 'Notes are closed: a lot was written in a short time, and someone has to look at it first. Please tell whoever runs the mall.';
    const NEWEST = 'id IN (SELECT max(id) FROM horse_notes GROUP BY person, horse, round)', file = path.join(dir, 'export', 'horse-notes.json');
    const newest = (person, horse, round) => db.get('SELECT id AS rev, horse, round, verdict, note, date FROM horse_notes WHERE person = ? AND horse = ? AND round = ? ORDER BY id DESC LIMIT 1', person, horse, round);
    const notes = () => db.all(`SELECT person AS "by", horse, round, verdict, note, date FROM horse_notes WHERE ${NEWEST} AND (verdict IS NOT NULL OR note <> '') ORDER BY horse, round, person`);
    let last = '', sick = ''; const write = () => { try { const l = notes(), s = JSON.stringify(l); if (s === last) return; fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o755 }); put(file, JSON.stringify({ made: new Date(now()).toISOString(), notes: l }, null, 2) + '\n'); last = s; sick = ''; } catch (e) { if (!sick) console.error('export/horse-notes.json could not be written:', e.message); sick = e.message; } }; write();
    return {
      routes: {
        'GET /horse-notes': { run({ name, may }) { const person = called(name); if (!person) return no(400, 'name', 'A name, please.'); if (!may('notes')) return no(429, 'slow'); return { person, notes: db.all(`SELECT id AS rev, horse, round, verdict, note, date FROM horse_notes WHERE person = ? AND ${NEWEST} ORDER BY horse, round`, person) }; } },
        'POST /horse-notes': { most: 30000, run({ v, name, may }) {
          const person = called(name); if (!person) return no(400, 'name', 'A name, please.'); const n = goodNote(v, today()); if (!n) return no(400, 'bad', "That note can't be kept."); if (!may('note')) return no(429, 'slow');
          if (on.access.notesClosed || tooMuch(n.note)) return no(503, 'notes-closed', CLOSED);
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
      status: () => `Horse notes: ${notes().length} current.` + (on.access.notesClosed ? ' CLOSED for new ones: a lot came in at once. Look with ./db notes, then ./db open notes' : '') + (sick ? ` PROBLEM: export/horse-notes.json could not be written: ${sick}` : ''),
    };
  },
};
