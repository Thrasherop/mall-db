// Things that visitors put down in the mall, for others to find. Where there is a floor, the mall says: /floor.json
// Nobody there for five minutes: the floor is swept.
import { randomBytes } from 'node:crypto';
const whole = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max, number = (v) => typeof v === 'number' && Number.isFinite(v);

export function readFloor(v) {
  if (!v || typeof v !== 'object' || !v.zones || !v.kinds) return null; const out = { zones: {}, kinds: {} };
  for (const [n, l] of Object.entries(v.zones)) { const boxes = (Array.isArray(l) ? l : []).filter((b) => Array.isArray(b) && b.length === 5 && b.every(number) && b[0] < b[1] && b[2] < b[3]); if (/^[A-Z][A-Za-z]{1,30}$/.test(n) && boxes.length) out.zones[n] = boxes.slice(0, 200); }
  for (const [k, n] of Object.entries(v.kinds)) if (/^[a-z]{1,20}$/.test(k) && whole(n, 1, 50)) out.kinds[k] = n; return Object.keys(out.zones).length && Object.keys(out.kinds).length ? out : null;
}
/** A thing put down, checked and with nothing in it that wasn't asked for, or null. y must be a floor's own height: nothing hangs in the air. */
export function goodDrop(v, floor) {
  if (!floor || typeof v.kind !== 'string' || typeof v.zone !== 'string') return null; const { kind, zone, variant, x, y, z, turn } = v;
  if (!Object.hasOwn(floor.kinds, kind) || !Object.hasOwn(floor.zones, zone) || !whole(variant, 1, floor.kinds[kind]) || ![x, y, z, turn].every(number)) return null;
  const on = floor.zones[zone].find(([x0, x1, z0, z1, h]) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && Math.abs(y - h) <= 0.12); if (!on) return null;
  const r = (n) => Math.round(n * 1000) / 1000; return { kind, variant, zone, x: r(x), y: r(on[4]), z: r(z), turn: r(((turn % 6.2832) + 6.2832) % 6.2832) };
}

export default {
  id: 'floor',
  migrations: ['CREATE TABLE floor (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, variant INTEGER NOT NULL, zone TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL, turn REAL NOT NULL) STRICT;'],
  limits: (num) => ({ drop: { each: num('DROPS_A_MINUTE', 20), all: 200, seconds: 60 }, take: { each: num('TAKES_A_MINUTE', 40), all: 400, seconds: 60 } }),
  asks: { floor: ['/floor.json', readFloor] },
  setup({ db, mall, changed, no, num, visitors }) {
    const MOST = num('MOST_ITEMS', 60), EMPTY = num('EMPTY_SECONDS', 300) * 1000, count = () => db.get('SELECT count(*) AS n FROM floor').n;
    const items = () => db.all('SELECT id, kind, variant, zone, x, y, z, turn FROM floor ORDER BY n').map((r) => ({ ...r })), sweep = () => { const n = db.run('DELETE FROM floor').changes; if (n) changed(); return n; };
    return {
      state: () => ({ floor: !!mall.floor, items: mall.floor ? items() : [] }), closed: () => ({ floor: false, items: [] }),
      routes: {
        'POST /drop': { public: true, run({ v, may }) {
          const i = goodDrop(v, mall.floor); if (!i) return no(400, 'place', "There's no floor there to put it on."); if (!may('drop')) return no(429, 'slow'); const item = { id: randomBytes(9).toString('base64url'), ...i };
          db.together(() => { db.run('INSERT INTO floor (id, kind, variant, zone, x, y, z, turn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ...Object.values(item)); db.run('DELETE FROM floor WHERE n NOT IN (SELECT n FROM floor ORDER BY n DESC LIMIT ?)', MOST); }); changed(); return { item };
        } },
        'POST /take': { public: true, run({ v, may }) {
          if (typeof v.id !== 'string' || !/^[\w-]{12}$/.test(v.id)) return no(400, 'bad', "That can't be right."); if (!may('take')) return no(429, 'slow');
          const i = db.get('DELETE FROM floor WHERE id = ? RETURNING id, kind, variant, zone, x, y, z, turn', v.id); if (!i) return no(410, 'gone', 'Someone was faster.'); changed(); return { item: { ...i } };
        } },
      },
      // After a restart the five minutes begin again.
      every: { ms: Math.min(10000, EMPTY / 4), run() { if (visitors.idle() > EMPTY && count()) console.log(`nobody here: ${sweep()} things swept up`); } },
      ctl: { floor: () => ({ items: items() }), sweep: () => ({ removed: sweep() }) },
      status: () => (mall.floor ? `Floor: ${count()} things lie there. Last visitor ${Math.round(visitors.idle() / 1000)} s ago.` : "Floor: the mall hasn't said yet where its floors are, so nothing can be put down."),
    };
  },
};
