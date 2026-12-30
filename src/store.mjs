// What is kept: the best scores of each game, and what lies on the floor. One small file, always replaced as a whole.
import fs from 'node:fs'; import path from 'node:path'; import { randomBytes } from 'node:crypto';
export const TOP = 10, SAME = 3;                   // places in a table, and how many of them one name can have

export class Store {
  constructor(dir, o = {}) { this.dir = dir; this.file = path.join(dir, 'state.json'); this.now = o.now ?? Date.now; this.most = o.items ?? 60; this.rev = this.now(); this.scores = {}; this.items = []; this.closed = false; this.timer = 0; this.load(); }

  // ---- the file
  load() {
    let raw; try { raw = fs.readFileSync(this.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; return; }      // no file yet: everything is empty. A folder that can't be read stops the program instead of starting over
    try {
      const v = JSON.parse(raw); if (!v || typeof v !== 'object') throw new Error('not an object');
      for (const [g, l] of Object.entries(v.scores ?? {})) if (/^[a-z0-9-]{1,60}$/.test(g) && Array.isArray(l)) this.scores[g] = l.filter((x) => typeof x?.name === 'string' && Number.isSafeInteger(x.score) && /^\d{4}-\d\d-\d\d$/.test(x.date)).slice(0, TOP);
      this.items = (Array.isArray(v.items) ? v.items : []).filter((i) => typeof i?.id === 'string' && typeof i.kind === 'string' && [i.x, i.y, i.z, i.turn].every(Number.isFinite)).slice(-this.most); this.closed = v.closed === true;
    } catch (e) { const aside = `${this.file}.broken-${this.now()}`; fs.renameSync(this.file, aside); console.error(`state.json can't be read (${e.message}). It was put aside as ${path.basename(aside)}, and everything starts empty.`); }
  }
  /** Written to a new file first, which then takes the old one's place in one step: whenever the power goes, one whole file is there. */
  save() {
    clearTimeout(this.timer); this.timer = 0; const f = this.file + '.new';
    try { const fd = fs.openSync(f, 'w'); try { fs.writeFileSync(fd, JSON.stringify({ closed: this.closed, scores: this.scores, items: this.items }) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } fs.renameSync(f, this.file); this.sick = false; } catch (e) { if (!this.sick) console.error('state.json could not be written:', e.code ?? e.message); this.sick = true; }
  }
  changed(soon = true) { this.rev++; if (!soon) return this.save(); this.timer ||= setTimeout(() => this.save(), 300); }

  // ---- scores
  /** Which place this score would have, from 1, or 0 if none. */
  place(game, name, score) {
    const l = this.scores[game] ?? [], at = l.filter((x) => x.score >= score).length; if (at >= TOP) return 0;
    if (name && l.slice(0, at).filter((x) => x.name === name).length >= SAME) return 0; return at + 1;
  }
  add(game, name, score) {
    const l = this.scores[game] ?? []; if (l.some((x) => x.name === name && x.score === score)) return l.findIndex((x) => x.name === name && x.score === score) + 1;      // sent twice
    const at = this.place(game, name, score); if (!at) return 0; l.splice(at - 1, 0, { name, score, date: new Date(this.now()).toLocaleDateString('sv-SE', { timeZone: 'America/Denver' }) });
    if (name) { let n = 0; for (let i = 0; i < l.length; i++) if (l[i].name === name && ++n > SAME) l.splice(i--, 1); } this.scores[game] = l.slice(0, TOP); this.changed(false); return at;
  }
  removeScore(game, at) { const l = this.scores[game]; if (!l?.[at - 1]) return null; const [x] = l.splice(at - 1, 1); if (!l.length) delete this.scores[game]; this.changed(false); return x; }
  clearScores(game) { if (!this.scores[game]) return 0; const n = this.scores[game].length; delete this.scores[game]; this.changed(false); return n; }

  // ---- the floor
  drop(i) { const item = { id: randomBytes(9).toString('base64url'), ...i }; this.items.push(item); while (this.items.length > this.most) this.items.shift(); this.changed(); return item; }
  take(id) { const at = this.items.findIndex((i) => i.id === id); if (at < 0) return null; const [i] = this.items.splice(at, 1); this.changed(); return i; }
  clearFloor() { const n = this.items.length; if (n) { this.items = []; this.changed(false); } return n; }
}
