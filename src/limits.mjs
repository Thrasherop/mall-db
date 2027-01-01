// How often one address, and everyone together, may do something. Addresses are only remembered in memory, scrambled, for an hour.
import { createHmac, randomBytes } from 'node:crypto';
const key = randomBytes(32);
/** An address becomes a short code that means nothing outside this run of the program. IPv6 homes count as one. */
export function visitor(ip) { const s = String(ip ?? '').trim().toLowerCase(), v6 = s.includes(':') && !s.startsWith('::ffff:') ? s.split(':').slice(0, 4).join(':') : s; return createHmac('sha256', key).update(v6 || 'unknown').digest('hex').slice(0, 16); }

export class Limits {
  /** rules: { drop: { each: 20, all: 200, seconds: 60 } } */
  constructor(rules, now = Date.now) { this.rules = rules; this.now = now; this.seen = new Map(); }
  count(k, t, seconds) { const l = (this.seen.get(k) ?? []).filter((x) => x > t - seconds * 1000); if (l.length) this.seen.set(k, l); else this.seen.delete(k); return l; }
  /** Counts it and says whether it may happen. What is refused isn't counted, so waiting always helps. */
  may(what, who) {
    const r = this.rules[what], t = this.now(), mine = this.count(`${what} ${who}`, t, r.seconds), all = this.count(what, t, r.seconds);
    if (mine.length >= r.each || all.length >= r.all) return false; this.seen.set(`${what} ${who}`, [...mine, t]); this.seen.set(what, [...all, t]); return true;
  }
  /** Whether it is used up, without counting: for what only counts when it goes wrong, such as a password. */
  over(what, who) { const r = this.rules[what], t = this.now(); return this.count(`${what} ${who}`, t, r.seconds).length >= r.each || this.count(what, t, r.seconds).length >= r.all; }
  sweep() { const t = this.now(); for (const [k, l] of this.seen) if (l.at(-1) < t - 3600000) this.seen.delete(k); }
}
