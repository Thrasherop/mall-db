// Lockers: a number and a code word, and in it the same loose things that can lie on the floor. The sweeping doesn't reach them.
// It's a bit of fun, so code words are kept as they are, and the management terminal shows them; ASK tells people so, right where they
// type one. They are never logged, and nothing but the terminal's list ever has them. Only the terminal itself has a real password.
// A thing is always in exactly one place. Every move is one step in the database, also between the floor and a locker, and has a code
// from the page (`once`): the same move sent again, because its answer got lost, gets that answer again and moves nothing.
import { createHash, timingSafeEqual } from 'node:crypto'; import { fresh, goodDrop, goodThing } from './floor.mjs';
/** What to show beside the input, for a free number and for a taken one. The page puts the number in for {number}. */
export const ASK = { claim: "Pick a code word for locker {number}. Don't use a real password: this isn't very secure, and whoever runs the mall can read it.", open: 'Code word for locker {number}. Not a real password.' };
const ANSWERS = 200;                                // how many answers are remembered for each locker
const whole = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max, hash = (s) => createHash('sha256').update(s).digest(), same = (a, b) => timingSafeEqual(hash(a), hash(b));

/** The code word as it is kept, or null: 1 to 30 signs of any language, none of them invisible. */
export function goodWord(v) { if (typeof v !== 'string') return null; const s = v.normalize('NFC').trim(); return /^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]{1,30}$/u.test(s) ? s : null; }

export default {
  id: 'lockers',
  migrations: [
    `CREATE TABLE lockers (id INTEGER PRIMARY KEY AUTOINCREMENT, number INTEGER NOT NULL UNIQUE, word TEXT NOT NULL, made TEXT NOT NULL, used TEXT NOT NULL) STRICT;
     CREATE TABLE locker_things (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, locker INTEGER NOT NULL REFERENCES lockers (id) ON DELETE CASCADE, kind TEXT NOT NULL, variant INTEGER NOT NULL) STRICT;
     CREATE INDEX locker_things_in ON locker_things (locker, n);
     CREATE TABLE locker_answers (n INTEGER PRIMARY KEY AUTOINCREMENT, locker INTEGER NOT NULL REFERENCES lockers (id) ON DELETE CASCADE, once TEXT NOT NULL, asked TEXT NOT NULL, answer TEXT NOT NULL, UNIQUE (locker, once)) STRICT;`,
  ],
  limits: (num) => ({
    locker: { each: num('LOCKER_MOVES_A_MINUTE', 60), all: 600, seconds: 60 }, 'locker-claim': { each: num('LOCKERS_AN_HOUR', 5), all: 60, seconds: 3600 }, 'locker-wrong': { each: 10, all: 1000, seconds: 900 },
    manage: { each: 60, all: 200, seconds: 60 }, 'manage-wrong': { each: 5, all: 50, seconds: 900 },
  }),
  setup({ db, today, mall, changed, no, num, secret, on }) {
    const COUNT = num('LOCKERS', 120), ROOM = num('LOCKER_THINGS', 12), MANAGE = secret('LOCKERS_PASSWORD'), LATER = 'Try again in a quarter of an hour.', GONE = "This locker isn't there any more.";
    const things = (l) => db.all('SELECT id, kind, variant FROM locker_things WHERE locker = ? ORDER BY n', l.id).map((r) => ({ ...r })), full = () => db.get('SELECT count(*) AS n FROM lockers').n;
    /** The locker with this number, if the code word is right: { l }. { l: null } if it is free, and { not } with the answer if it can't be opened. */
    const enter = (v, may, over) => {
      if (!whole(v.number, 1, 1e6)) return { not: no(400, 'number', `There are lockers 1 to ${COUNT}.`) }; const word = goodWord(v.word); if (!word) return { not: no(400, 'letters', 'A code word of 1 to 30 letters, digits or signs, please.') };
      if (over('locker-wrong')) return { not: no(429, 'slow', `Too many wrong code words. ${LATER}`) }; const l = db.get('SELECT id, number, word, used FROM lockers WHERE number = ?', v.number); if (!l) return { l: null, word };
      if (!same(word, l.word)) { may('locker-wrong'); return { not: no(403, 'wrong', "This locker is taken, and that isn't its code word.") }; } return { l };
    };
    const manage = (v, may, over) => {
      if (!MANAGE) return no(403, 'manage-off', 'The management terminal is switched off.'); if (over('manage-wrong')) return no(429, 'slow', `Too many wrong passwords. ${LATER}`);
      if (typeof v.password !== 'string' || !same(v.password, MANAGE)) { may('manage-wrong'); return no(403, 'wrong', "That isn't the password."); } return may('manage') ? null : no(429, 'slow');
    };
    /** One thing in or out. act() says what came of it, or { no: [status, code, message] }; that is remembered together with the move itself. */
    const move = ({ v, may, over }, asked, floor, act) => {
      if (typeof v.once !== 'string' || !/^[\w-]{16,40}$/.test(v.once)) return no(400, 'bad'); const { l, not } = enter(v, may, over); if (not) return not; if (!l) return no(410, 'removed', GONE);
      const say = (a) => (a.no ? no(...a.no, { things: things(l) }) : { ...a, things: things(l) }), was = db.get('SELECT asked, answer FROM locker_answers WHERE locker = ? AND once = ?', l.id, v.once); asked = JSON.stringify(asked);
      if (was) return was.asked === asked ? say(JSON.parse(was.answer)) : no(400, 'bad'); if (!may('locker') || (floor === 'onto' && !may('drop'))) return no(429, 'slow');
      const a = db.together(() => {
        const a = act(l); db.run('INSERT INTO locker_answers (locker, once, asked, answer) VALUES (?, ?, ?, ?)', l.id, v.once, asked, JSON.stringify(a));
        db.run('DELETE FROM locker_answers WHERE locker = ? AND n NOT IN (SELECT n FROM locker_answers WHERE locker = ? ORDER BY n DESC LIMIT ?)', l.id, l.id, ANSWERS); return a;
      });
      if (floor && !a.no) changed(); return say(a);
    };
    return {
      state: () => ({ lockers: { count: COUNT, room: ROOM, taken: db.all('SELECT number FROM lockers ORDER BY number').map((r) => r.number), manage: !!MANAGE, ask: ASK } }), closed: () => ({ lockers: null }),
      routes: {
        // Opens it, or makes a free one yours. With claim: false it only opens: for a page that looks again at a locker it has open.
        'POST /locker': { public: true, most: 1000, run({ v, may, over }) {
          if (v.claim !== undefined && typeof v.claim !== 'boolean') return no(400, 'bad'); const { l, not, word } = enter(v, may, over); if (not) return not; if (!l && v.claim !== false && v.number > COUNT) return no(400, 'number', `There are lockers 1 to ${COUNT}.`); if (!may('locker')) return no(429, 'slow');
          if (l) { if (l.used !== today()) db.run('UPDATE lockers SET used = ? WHERE id = ?', today(), l.id); return { number: l.number, fresh: false, things: things(l), room: ROOM }; }
          if (v.claim === false) return no(410, 'removed', GONE); if (!may('locker-claim')) return no(429, 'slow', 'That was a lot of new lockers. Try again in an hour.'); db.run('INSERT INTO lockers (number, word, made, used) VALUES (?, ?, ?, ?)', v.number, word, today(), today()); changed();
          return { number: v.number, fresh: true, things: [], room: ROOM };
        } },
        // From the floor (id), or from a visitor's hand (kind, variant): the page alone knows what is in a hand, as when something is put down.
        'POST /locker/put': { public: true, most: 1000, run(r) {
          const { id, kind, variant } = r.v, lies = id !== undefined; if (lies ? typeof id !== 'string' || !/^[\w-]{12}$/.test(id) || kind !== undefined : typeof kind !== 'string' || !Number.isSafeInteger(variant)) return no(400, 'bad');
          return move(r, lies ? ['put', id] : ['put', kind, variant], lies && 'from', (l) => {
            if (things(l).length >= ROOM) return { no: [409, 'full', `It's full: ${ROOM} things fit in.`] }; const i = lies ? on.floor.pick(id) : goodThing(r.v, mall.floor); if (!i) return { no: lies ? [410, 'gone', 'Someone was faster.'] : [400, 'kind', "That can't be put in a locker."] };
            const thing = { id: fresh(), kind: i.kind, variant: i.variant }; db.run('INSERT INTO locker_things (id, locker, kind, variant) VALUES (?, ?, ?, ?)', thing.id, l.id, thing.kind, thing.variant); return { thing };
          });
        } },
        // Into the hand, or with `to` { zone, x, y, z, turn } onto the floor.
        'POST /locker/take': { public: true, most: 1000, run(r) {
          const { id, to = null } = r.v; if (typeof id !== 'string' || !/^[\w-]{12}$/.test(id) || (to && (typeof to !== 'object' || Array.isArray(to))) || (!to && to !== null)) return no(400, 'bad');
          return move(r, ['take', id, to], to && 'onto', (l) => {
            const t = db.get('SELECT id, kind, variant FROM locker_things WHERE locker = ? AND id = ?', l.id, id); if (!t) return { no: [410, 'gone', "It isn't in there any more."] };
            const place = to && goodDrop({ ...to, kind: t.kind, variant: t.variant }, mall.floor); if (to && !place) return { no: [400, 'place', "There's no floor there to put it on."] };
            db.run('DELETE FROM locker_things WHERE id = ?', id); return place ? { item: on.floor.lay(place) } : { thing: { ...t } };
          });
        } },
        // The management terminal. These stay open when the rest is closed.
        'POST /lockers': { run({ v, may, over }) { return manage(v, may, over) ?? { lockers: db.all('SELECT id, number, word, made, used FROM lockers ORDER BY number').map((l) => ({ ...l, things: things(l) })) }; } },
        // By the locker's own id from the list, not its number: sent twice, it can't hit whoever took the number meanwhile.
        'POST /lockers/remove': { run({ v, may, over }) {
          const not = manage(v, may, over); if (not) return not; if (!whole(v.id, 1, Number.MAX_SAFE_INTEGER)) return no(400, 'bad');
          const l = db.get('DELETE FROM lockers WHERE id = ? RETURNING number', v.id); if (!l) return no(410, 'removed', GONE); changed(); return { removed: l.number };
        } },
      },
      status: () => `Lockers: ${full()} of ${COUNT} taken, ${db.get('SELECT count(*) AS n FROM locker_things').n} things in them. The management terminal is ${MANAGE ? 'on' : 'off: LOCKERS_PASSWORD is not set'}.`,
    };
  },
};
