// What visitors of the mall share: the best scores of each game, and things put down on the floor. Only the mall can reach it.
//   GET  /shared/state?rev=<n>   everything, or only { rev } if nothing has changed. Asking also says that someone is here.
//   POST /shared/score           { game, score, name }                          ->  { place, table }
//   POST /shared/drop            { kind, variant, zone, x, y, z, turn }          ->  { item }
//   POST /shared/take            { id }                                         ->  { item }
// A second door, only for this container itself, is for the script on the server: see ctl.mjs.
import http from 'node:http';
import { Store } from './store.mjs'; import { Limits, visitor } from './limits.mjs'; import { Rules, goodDrop, goodScore } from './rules.mjs'; import { goodName, RULE } from './name.mjs';

const E = process.env, num = (k, d) => { const n = Number(E[k]); return E[k] !== undefined && E[k] !== '' && Number.isFinite(n) && n > 0 ? n : d; };
const S = new Store(E.STATE_DIR ?? '/state', { items: num('MOST_ITEMS', 60) }), R = new Rules(E.MALL_URL ?? 'http://mall', { soon: num('ASK_SECONDS', 5) * 1000 }), EMPTY = num('EMPTY_SECONDS', 300) * 1000;
const L = new Limits({ state: { each: num('ASKS_A_MINUTE', 120), all: 6000, seconds: 60 }, score: { each: num('SCORES_AN_HOUR', 10), all: 300, seconds: 3600 }, drop: { each: num('DROPS_A_MINUTE', 20), all: 200, seconds: 60 }, take: { each: num('TAKES_A_MINUTE', 40), all: 400, seconds: 60 } });
const SAY = { closed: "The shared floor and the score tables are closed right now.", slow: 'That was a lot at once. Try again in a while.', bad: "That can't be right.", place: "There's no floor there to put it on.", gone: 'Someone was faster.', name: `${RULE.hint}, please. Not that one.`, low: "It isn't among the best any more.", none: 'Nothing here.', broken: "That didn't work." };
let lastSeen = Date.now();

const json = (res, code, v, more = {}) => { const b = JSON.stringify(v); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(b), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', ...more }); res.end(b); }, no = (res, status, code, more) => json(res, status, { code, message: SAY[code] }, more);
/** Reads at most 500 bytes. Whoever sends more is cut off instead of listened to. */
async function body(req) { let n = 0; const parts = []; if (+req.headers['content-length'] > 500) return null; for await (const b of req) { n += b.length; if (n > 500) return null; parts.push(b); } try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } }

const all = () => ({ rev: S.rev, open: !S.closed, name: RULE, items: S.closed || !R.floor ? [] : S.items, floor: !!R.floor && !S.closed, scores: S.closed || !R.games ? {} : Object.fromEntries(Object.keys(R.games).map((g) => [g, S.scores[g] ?? []])) });

const post = {
  score(res, v, who) {
    if (!goodScore(v.game, v.score, R.games)) return no(res, 400, 'bad'); const name = goodName(v.name); if (name === null) return no(res, 400, 'name'); if (!L.may('score', who)) return no(res, 429, 'slow');
    const place = S.add(v.game, name, v.score); if (!place) return json(res, 409, { code: 'low', message: SAY.low, table: S.scores[v.game] ?? [] }); json(res, 200, { place, table: S.scores[v.game], rev: S.rev });
  },
  drop(res, v, who) { const i = goodDrop(v, R.floor); if (!i) return no(res, 400, 'place'); if (!L.may('drop', who)) return no(res, 429, 'slow'); json(res, 200, { item: S.drop(i), rev: S.rev }); },
  take(res, v, who) { if (typeof v.id !== 'string' || !/^[\w-]{12}$/.test(v.id)) return no(res, 400, 'bad'); if (!L.may('take', who)) return no(res, 429, 'slow'); const i = S.take(v.id); if (!i) return no(res, 410, 'gone'); json(res, 200, { item: i, rev: S.rev }); },
};

const server = http.createServer({ maxHeaderSize: 8192 }, async (req, res) => {
  try {
    const [p, q = ''] = req.url.split('?'), m = req.method; if (p === '/healthz' && m === 'GET') return json(res, 200, { ok: true });
    // The mall sets this header itself and throws away whatever a visitor sent. Nothing else can reach this service.
    const who = visitor(req.headers['x-visitor']);
    if (p === '/shared/state' && m === 'GET') { if (!L.may('state', who)) return no(res, 429, 'slow'); lastSeen = Date.now(); return json(res, 200, q === `rev=${S.rev}` ? { rev: S.rev } : all()); }
    const what = /^\/shared\/(score|drop|take)$/.exec(p)?.[1]; if (!what || m !== 'POST') return no(res, 404, 'none');
    // Another website can't send this for someone: it needs JSON, and the browser says where a request comes from.
    const from = req.headers['sec-fetch-site']; if ((from && from !== 'same-origin') || !/^application\/json\b/.test(req.headers['content-type'] ?? '')) return no(res, 403, 'bad', { Connection: 'close' });
    if (S.closed) return no(res, 503, 'closed', { Connection: 'close' }); const v = await body(req); if (!v) return no(res, 400, 'bad', { Connection: 'close' }); lastSeen = Date.now(); post[what](res, v, who);
  } catch (e) { console.error('error:', e.message); if (!res.headersSent && !res.destroyed) no(res, 500, 'broken'); else res.destroy(); }
});
server.headersTimeout = 10000; server.requestTimeout = 10000; server.keepAliveTimeout = 20000; server.maxConnections = 500;

// ---- for the script on the server. Listens inside the container only: the mall can't reach it, and so nobody else can.
const inside = http.createServer(async (req, res) => {
  const [, what, a, b] = req.url.split('/').map(decodeURIComponent); if (req.method !== 'POST') return no(res, 404, 'none');
  if (what === 'status') return json(res, 200, { closed: S.closed, games: R.games, floor: R.floor && Object.keys(R.floor.zones), scores: S.scores, items: S.items, idle: Math.round((Date.now() - lastSeen) / 1000), sick: !!S.sick });
  if (what === 'remove') return json(res, 200, { removed: S.removeScore(a, Number(b)) }); if (what === 'clear') return json(res, 200, { removed: S.clearScores(a) }); if (what === 'sweep') return json(res, 200, { removed: S.clearFloor() });
  if (what === 'close' || what === 'open') { S.closed = what === 'close'; S.changed(false); return json(res, 200, { closed: S.closed }); } no(res, 404, 'none');
});

// Nobody has asked for five minutes: the floor is swept. After a restart the five minutes begin again.
setInterval(() => { L.sweep(); if (S.items.length && Date.now() - lastSeen > EMPTY) console.log(`nobody here: ${S.clearFloor()} things swept up`); }, Math.min(10000, EMPTY / 4));
server.listen(num('PORT', 8080), E.HOST, () => console.log(`shared: ${Object.keys(S.scores).length} tables, ${S.items.length} things on the floor`)); inside.listen(num('INSIDE_PORT', 8081), '127.0.0.1'); R.look();
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { if (S.timer) S.save(); process.exit(0); });
