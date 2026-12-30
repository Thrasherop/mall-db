// The best scores of each game. Which games have a table, and the highest score to believe, the mall says: /arcade/scores.json
import { goodName, RULE } from './name.mjs';
const TOP = 10, SAME = 3;                           // places in a table, and how many of them one name can have
const whole = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;

export function readGames(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null; const out = {};
  for (const [id, g] of Object.entries(v)) if (/^[a-z0-9-]{1,60}$/.test(id) && g && typeof g === 'object' && whole(g.max, 1, 1e12)) out[id] = { max: g.max }; const n = Object.keys(out).length; return n && n <= 200 ? out : null;
}
/** Puts a score into a table: { table, place }, place 0 if it isn't good enough. */
export function placeIn(l, name, score, date) {
  const same = l.findIndex((x) => x.name === name && x.score === score); if (same >= 0) return { table: l, place: same + 1 };      // sent twice
  const at = l.filter((x) => x.score >= score).length; if (at >= TOP || (name && l.slice(0, at).filter((x) => x.name === name).length >= SAME)) return { table: l, place: 0 };
  const t = [...l]; t.splice(at, 0, { name, score, date }); let n = 0; return { table: t.filter((x) => !name || x.name !== name || ++n <= SAME).slice(0, TOP), place: at + 1 };
}

export default {
  id: 'scores',
  migrations: ['CREATE TABLE scores (game TEXT NOT NULL, place INTEGER NOT NULL, name TEXT NOT NULL, score INTEGER NOT NULL, date TEXT NOT NULL, PRIMARY KEY (game, place)) STRICT;'],
  limits: (num) => ({ score: { each: num('SCORES_AN_HOUR', 10), all: 300, seconds: 3600 } }),
  asks: { games: ['/arcade/scores.json', readGames] },
  setup({ db, today, mall, changed, no }) {
    const table = (game) => db.all('SELECT name, score, date FROM scores WHERE game = ? ORDER BY place', game).map((r) => ({ ...r }));
    const write = (game, l) => { db.together(() => { db.run('DELETE FROM scores WHERE game = ?', game); l.forEach((x, i) => db.run('INSERT INTO scores VALUES (?, ?, ?, ?, ?)', game, i + 1, x.name, x.score, x.date)); }); changed(); };
    const all = () => { const out = {}; for (const { game, ...x } of db.all('SELECT game, name, score, date FROM scores ORDER BY game, place')) (out[game] ??= []).push(x); return out; };
    return {
      state: () => { const s = all(); return { name: RULE, scores: Object.fromEntries(Object.keys(mall.games ?? {}).map((g) => [g, s[g] ?? []])) }; }, closed: () => ({ name: RULE, scores: {} }),
      routes: {
        'POST /score': { public: true, run({ v, may }) {
          const g = mall.games; if (!g || typeof v.game !== 'string' || !Object.hasOwn(g, v.game) || !whole(v.score, 1, g[v.game].max)) return no(400, 'bad', "That can't be right.");
          const name = goodName(v.name); if (name === null) return no(400, 'name', `${RULE.hint}, please. Not that one.`); if (!may('score')) return no(429, 'slow');
          const was = table(v.game), { table: t, place } = placeIn(was, name, v.score, today()); if (!place) return no(409, 'low', "It isn't among the best any more.", { table: was }); if (t !== was) write(v.game, t); return { place, table: t };
        } },
      },
      ctl: {
        scores: () => ({ scores: all() }),
        remove(game, place) { const l = table(game), [x] = l.splice((Number(place) || 0) - 1, Number(place) > 0 ? 1 : 0); if (!x) return { error: `There is no place ${place} in "${game}".` }; write(game, l); return { removed: x }; },
        clear(game) { const n = table(game).length; if (!n) return { error: `"${game}" has no scores.` }; write(game, []); return { removed: n }; },
      },
      status: () => (mall.games ? `Scores: ${Object.keys(mall.games).length} games can have a table, ${Object.keys(all()).length} have one.` : "Scores: the mall hasn't said yet which games there are, so none are taken."),
    };
  },
};
