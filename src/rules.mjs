// What the mall knows better than we do, such as which games there are and where the floors are. A kind of data says what it needs
// (`asks`), so a new game or a moved wall needs no change here. Asked again every few minutes, and soon again while there is no answer.
// What was known stays when the mall is away.
export class Mall {
  constructor(url, asks, soon = 5000) { Object.defineProperties(this, { url: { value: url }, asks: { value: asks }, soon: { value: soon } }); for (const k in asks) this[k] = null; }
  async get(p, read) { try { const r = await fetch(this.url + p, { signal: AbortSignal.timeout(5000), redirect: 'error' }); if (!r.ok) return null; const t = await r.text(); return t.length > 200000 ? null : read(JSON.parse(t)); } catch { return null; } }
  async look(heard) {
    const all = () => Object.keys(this.asks).every((k) => this[k]), was = all(), before = JSON.stringify(this);
    await Promise.all(Object.entries(this.asks).map(async ([k, [p, read]]) => { this[k] = await this.get(p, read) ?? this[k]; }));
    if (all() && !was) console.log(`the mall says: ${Object.entries(this).map(([k, v]) => `${k} (${Object.keys(v.zones ?? v).length})`).join(', ')}`); if (JSON.stringify(this) !== before) heard(); setTimeout(() => this.look(heard), all() ? 300000 : this.soon).unref();
  }
}
