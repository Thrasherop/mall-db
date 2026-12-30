// The mall's data. Only the mall can reach this, and passes on what visitors ask for under /db/. What there is to ask for is in kinds/;
// here is what all kinds have in common:
//   GET  /db/state?rev=<n>   everything public, or only { rev } if nothing has changed. Asking also says that someone is here.
//   what the kinds add       such as POST /db/score, or GET /db/horse-notes with a private key
// A second door, only for this container itself, is for the script on the server: see ctl.mjs.
import http from 'node:http'; import path from 'node:path'; import fs from 'node:fs'; import { Db, day } from './db.mjs'; import { Limits, visitor } from './limits.mjs'; import { Mall } from './rules.mjs'; import kinds from './kinds.mjs';

const E = process.env, num = (k, d) => { const n = Number(E[k]); return E[k] !== undefined && E[k] !== '' && Number.isFinite(n) && n > 0 ? n : d; }, now = Date.now, today = () => day(now()), dir = E.DATA_DIR ?? '/data';
process.umask(0o022); let db; try { db = new Db(dir, kinds, now); } catch (e) { console.error(`NOT STARTED, and nothing was changed: ${e.message}\nCopies are in ${path.join(dir, 'backups')}. The README beside the compose file says how to put one back.`); process.exit(1); }

const mall = new Mall(E.MALL_URL ?? 'http://mall', Object.assign({}, ...kinds.map((k) => k.asks ?? {})), num('ASK_SECONDS', 5) * 1000);
const limits = new Limits(Object.assign({ state: { each: num('ASKS_A_MINUTE', 120), all: 6000, seconds: 60 }, wrong: { each: 20, all: 300, seconds: 60 } }, ...kinds.map((k) => k.limits?.(num) ?? {})));
let rev = now(), lastSeen = now(); const visitors = { idle: () => now() - lastSeen }, changed = () => { rev++; }, on = {};
/** An answer that says no: a number for the browser, a word for the page, a sentence for the visitor. */
class No { constructor(status, code, message, more = {}) { this.status = status; this.body = { code, message, ...more }; } } const no = (status, code, message = NO[code], more) => new No(status, code, message, more);
const NO = { slow: 'That was a lot at once. Try again in a while.', bad: "That can't be right.", none: 'Nothing here.', closed: 'The shared floor and the score tables are closed right now.', key: "This link doesn't work any more.", broken: "That didn't work." };
const parts = kinds.map((k) => ({ id: k.id, ...k.setup({ db, dir, now, today, mall, changed, no, num, visitors, on }) })), routes = Object.assign({}, ...parts.map((p) => p.routes ?? {})), ctl = Object.assign({}, ...parts.map((p) => p.ctl ?? {}));

const send = (res, status, v, more = {}) => { const b = JSON.stringify(v); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(b), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', ...more }); res.end(b); }, answer = (res, r, more) => r instanceof No ? send(res, r.status, r.body, more) : send(res, 200, r, more);
/** Reads at most so many bytes. Whoever sends more is cut off instead of listened to. */
async function body(req, most) { let n = 0; const l = []; if (+req.headers['content-length'] > most) return null; for await (const b of req) { n += b.length; if (n > most) return null; l.push(b); } try { const v = JSON.parse(Buffer.concat(l).toString('utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } }
const state = () => Object.assign({ rev, open: !on.access.closed }, ...parts.map((p) => (on.access.closed ? p.closed : p.state)?.() ?? {})), BYE = { Connection: 'close' };

const server = http.createServer({ maxHeaderSize: 8192 }, async (req, res) => {
  try {
    const [p, q = ''] = req.url.split('?'), m = req.method; if (p === '/healthz' && m === 'GET') return send(res, 200, { ok: true });
    // The mall sets this header itself and throws away whatever a visitor sent. Nothing else can reach this service.
    const who = visitor(req.headers['x-visitor']), may = (what) => limits.may(what, who); if (!p.startsWith('/db/')) return answer(res, no(404, 'none'));
    if (p === '/db/state' && m === 'GET') { if (!may('state')) return answer(res, no(429, 'slow')); lastSeen = now(); return send(res, 200, q === `rev=${rev}` ? { rev } : state()); }
    const key = `${m} ${p.slice(3)}`, r = Object.hasOwn(routes, key) ? routes[key] : null; if (!r) return answer(res, no(404, 'none'));
    // Another website can't send this for someone: it needs JSON, and the browser says where a request comes from.
    const from = req.headers['sec-fetch-site']; if ((from && from !== 'same-origin') || (m !== 'GET' && !/^application\/json\b/.test(req.headers['content-type'] ?? ''))) return answer(res, no(403, 'bad'), BYE);
    let person = null; if (r.key) { if (!limits.left('wrong', who)) return answer(res, no(429, 'slow'), BYE); person = on.access.person(/^Bearer ([\w-]+)$/.exec(req.headers.authorization ?? '')?.[1], r.key); if (!person) { may('wrong'); return answer(res, no(401, 'key'), BYE); } }
    if (r.public && on.access.closed) return answer(res, no(503, 'closed'), BYE); let v = null; if (m !== 'GET') { v = await body(req, r.most ?? 500); if (!v) return answer(res, no(400, 'bad'), BYE); } lastSeen = now();
    const a = r.run({ v, person, may }); if (r.public && !(a instanceof No)) a.rev = rev; answer(res, a);
  } catch (e) { console.error('error:', e.message); if (!res.headersSent && !res.destroyed) answer(res, no(500, 'broken')); else res.destroy(); }
});
server.headersTimeout = 10000; server.requestTimeout = 10000; server.keepAliveTimeout = 20000; server.maxConnections = 500;

// ---- for the script on the server. Listens inside the container only: the mall can't reach it, and so nobody else can.
Object.assign(ctl, {
  status: () => ({ lines: [on.access.closed ? 'CLOSED for scores and the floor: open them again with ./db open' : 'Open.', ...parts.flatMap((p) => p.status?.() ?? []), `Database: ${Math.ceil(fs.statSync(db.file).size / 1024)} KB, ${fs.readdirSync(db.copies).filter((f) => f.endsWith('.db')).length} copies in backups/.`, ...(db.sick ? [`PROBLEM: ${db.sick}`] : [])] }),
  backup: () => { const n = `mall-by-hand-${new Date(now()).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`; db.copy(n); return { file: n }; },
});
const inside = http.createServer(async (req, res) => { try { const [, what, ...a] = req.url.split('/').map(decodeURIComponent); if (req.method !== 'POST' || !Object.hasOwn(ctl, what)) return answer(res, no(404, 'none')); const r = ctl[what](...a); if (['close', 'open'].includes(what)) changed(); send(res, 200, r); } catch (e) { send(res, 200, { error: e.message }); } });

const quietly = (f) => () => { try { f(); } catch (e) { console.error('error:', e.message); } }; setInterval(() => limits.sweep(), 60000).unref(); for (const p of parts) if (p.every) setInterval(quietly(p.every.run), p.every.ms).unref();
db.daily(); setInterval(() => db.daily(), num('COPY_CHECK_SECONDS', 600) * 1000).unref();
server.listen(num('PORT', 8080), E.HOST, () => console.log('mall-db: ready')); inside.listen(num('INSIDE_PORT', 8081), '127.0.0.1'); mall.look(changed);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { try { db.close(); } catch {} process.exit(0); });
