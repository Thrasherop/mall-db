// The database: one SQLite file, opened, brought up to date and copied here. The kinds of data themselves are in kinds/.
import { DatabaseSync } from 'node:sqlite'; import fs from 'node:fs'; import path from 'node:path';
const DAYS = 14, BEFORE = 5;                        // daily copies kept, and copies from before an update

/** The day in Utah, where the mall is. */
export const day = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Denver' });

/** Replaces a file in one step: whoever reads it at any moment gets a whole one, the old or the new. */
export function put(file, text, mode = 0o644) {
  const t = file + '.new'; const fd = fs.openSync(t, 'w', mode); try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } fs.renameSync(t, file);
}

export class Db {
  /** kinds: [{ id, migrations: [sql, …] }]. Throws if the file can't be used; it is never replaced by an empty one. */
  constructor(dir, kinds, now = Date.now) {
    this.dir = dir; this.now = now; this.file = path.join(dir, 'mall.db'); this.copies = path.join(dir, 'backups'); this.sick = '';
    const old = fs.existsSync(this.file) && fs.statSync(this.file).size > 0; fs.mkdirSync(this.copies, { recursive: true });
    if (!old && fs.readdirSync(this.copies).length) console.error('WARNING: there is no mall.db, but there are copies of one in backups/. Starting empty.');
    this.sql = new DatabaseSync(this.file, { timeout: 5000 });
    try { this.check(kinds, old); } catch (e) { this.sql.close(); throw e; }
  }

  check(kinds, old) {
    // One plain file, and every change is on the disk before it is called saved.
    this.sql.exec('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL; PRAGMA temp_store = MEMORY; PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF;');
    const ok = this.sql.prepare('PRAGMA quick_check').get(); if (Object.values(ok)[0] !== 'ok') throw new Error(`mall.db is damaged: ${Object.values(ok)[0]}`);
    this.update(kinds, old);
    try { this.run('UPDATE versions SET version = version'); } catch (e) { throw new Error(`mall.db can't be written: ${e.message}. Who owns it, and the folder?`); }      // rather now than at the first note
  }

  /** Every kind counts its own steps. All that are missing happen together or not at all, after a copy of the file. */
  update(kinds, old) {
    const has = this.get("SELECT 1 FROM sqlite_schema WHERE name = 'versions'"), at = Object.fromEntries((has ? this.all('SELECT kind, version FROM versions') : []).map((r) => [r.kind, r.version]));
    for (const k of kinds) if ((at[k.id] ?? 0) > k.migrations.length) throw new Error(`mall.db was already used by a newer version of this program ("${k.id}" is at step ${at[k.id]}, this one knows ${k.migrations.length})`);
    const todo = kinds.filter((k) => (at[k.id] ?? 0) < k.migrations.length); if (!todo.length && has) return;
    if (old) { const n = `before-${new Date(this.now()).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`; this.copy(n); console.log(`a copy before the update: backups/${n}`); this.prune(/^before-.*\.db$/, BEFORE); }
    this.together(() => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS versions (kind TEXT PRIMARY KEY, version INTEGER NOT NULL) STRICT');
      for (const k of todo) { for (const step of k.migrations.slice(at[k.id] ?? 0)) this.sql.exec(step); this.run('INSERT INTO versions VALUES (?, ?) ON CONFLICT (kind) DO UPDATE SET version = excluded.version', k.id, k.migrations.length); console.log(`${k.id}: now at step ${k.migrations.length}`); }
    });
  }

  all(q, ...v) { return this.sql.prepare(q).all(...v); }
  get(q, ...v) { return this.sql.prepare(q).get(...v); }
  run(q, ...v) { return this.sql.prepare(q).run(...v); }
  /** Everything f does is kept, or nothing of it. */
  together(f) { this.sql.exec('BEGIN IMMEDIATE'); try { const v = f(); this.sql.exec('COMMIT'); return v; } catch (e) { try { this.sql.exec('ROLLBACK'); } catch {} throw e; } }

  copy(name) { const f = path.join(this.copies, name), t = f + '.new'; fs.rmSync(t, { force: true }); this.run('VACUUM INTO ?', t); fs.renameSync(t, f); }
  prune(which, keep) { for (const f of fs.readdirSync(this.copies).filter((f) => which.test(f)).sort().reverse().slice(keep)) fs.rmSync(path.join(this.copies, f)); }
  /** Once a day, and soon again if it didn't work. */
  daily() {
    const n = `mall-${day(this.now())}.db`; if (fs.existsSync(path.join(this.copies, n))) return false;
    try { this.copy(n); this.prune(/^mall-\d{4}-\d\d-\d\d\.db$/, DAYS); this.sick = ''; return true; } catch (e) { if (!this.sick) console.error('the daily copy did not work:', e.message); this.sick = `the daily copy did not work: ${e.message}`; return false; }
  }
  close() { this.sql.close(); }
}
