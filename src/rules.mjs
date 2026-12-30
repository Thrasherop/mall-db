// What may be sent. Which games have a table and where one can put something down is asked from the mall, so a new game or a moved wall
// needs no change here:   <mall>/arcade/scores.json   and   <mall>/floor.json
export const NOTHING = { games: null, floor: null };
const whole = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max, number = (v) => typeof v === 'number' && Number.isFinite(v);

export function readGames(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null; const out = {};
  for (const [id, g] of Object.entries(v)) if (/^[a-z0-9-]{1,60}$/.test(id) && g && typeof g === 'object' && whole(g.max, 1, 1e12)) out[id] = { max: g.max }; return Object.keys(out).length && Object.keys(out).length <= 200 ? out : null;
}
export function readFloor(v) {
  if (!v || typeof v !== 'object' || !v.zones || !v.kinds) return null; const out = { zones: {}, kinds: {} };
  for (const [n, l] of Object.entries(v.zones)) { const boxes = (Array.isArray(l) ? l : []).filter((b) => Array.isArray(b) && b.length === 5 && b.every(number) && b[0] < b[1] && b[2] < b[3]); if (/^[A-Z][A-Za-z]{1,30}$/.test(n) && boxes.length) out.zones[n] = boxes.slice(0, 200); }
  for (const [k, n] of Object.entries(v.kinds)) if (/^[a-z]{1,20}$/.test(k) && whole(n, 1, 50)) out.kinds[k] = n; return Object.keys(out.zones).length && Object.keys(out.kinds).length ? out : null;
}
/** A thing put down, checked and with nothing in it that wasn't asked for, or null. y must be a floor's own height: nothing hangs in the air. */
export function goodDrop(v, floor) {
  if (!floor || !v || typeof v !== 'object' || typeof v.kind !== 'string' || typeof v.zone !== 'string') return null; const { kind, zone, variant, x, y, z, turn } = v;
  if (!Object.hasOwn(floor.kinds, kind) || !Object.hasOwn(floor.zones, zone) || !whole(variant, 1, floor.kinds[kind]) || ![x, y, z, turn].every(number)) return null;
  const on = floor.zones[zone].find(([x0, x1, z0, z1, h]) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && Math.abs(y - h) <= 0.12); if (!on) return null;
  const r = (n) => Math.round(n * 1000) / 1000; return { kind, variant, zone, x: r(x), y: r(on[4]), z: r(z), turn: r(((turn % 6.2832) + 6.2832) % 6.2832) };
}
export const goodScore = (game, score, games) => !!games && typeof game === 'string' && Object.hasOwn(games, game) && whole(score, 1, games[game].max);

/** Asks the mall again every few minutes, and soon again while there is no answer. What was known stays when the mall is away. */
export class Rules {
  constructor(mall, o = {}) { this.mall = mall; this.games = null; this.floor = null; this.every = o.every ?? 300000; this.soon = o.soon ?? 5000; }
  async get(p, read) { try { const r = await fetch(this.mall + p, { signal: AbortSignal.timeout(5000), redirect: 'error' }); if (!r.ok) return null; const t = await r.text(); return t.length > 200000 ? null : read(JSON.parse(t)); } catch { return null; } }
  async look() { const [g, f] = await Promise.all([this.get('/arcade/scores.json', readGames), this.get('/floor.json', readFloor)]); const was = !!(this.games && this.floor); this.games = g ?? this.games; this.floor = f ?? this.floor; const is = !!(this.games && this.floor); if (is && !was) console.log(`the mall says: ${Object.keys(this.games).length} games with scores, ${Object.keys(this.floor.zones).length} rooms with a floor`); this.timer = setTimeout(() => this.look(), is ? this.every : this.soon); this.timer.unref(); return this; }
}
