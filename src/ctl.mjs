// For the script on the server (./db), never for visitors. What it can do is in HELP.
const HELP = `./db status                    is everything well?
./db link <name>               a private review link for the horses; it works on all their devices
./db links                     whose links there are, and when they were last used
./db revoke <number>           a link stops working at once
./db notes                     the horse notes; the same as mall-db/export/horse-notes.json
./db history <horse>           every version of the notes about one horse
./db scores [game]             the tables
./db remove <game> <place>     one score away
./db clear <game>              a whole table away
./db sweep                     the floor empty
./db close | open              scores and the floor off for visitors, and on again
./db backup                    a copy right now, beside the daily ones`;
const [what = 'status', ...rest] = process.argv.slice(2), stop = (t) => { console.error(t); process.exit(1); }, SITE = (process.env.SITE ?? 'https://mall.thrasherop.dev').replace(/\/+$/, ''), num = (n) => n.toLocaleString('en-US');
const ask = async (...p) => { let r; try { r = await (await fetch(`http://127.0.0.1:${process.env.INSIDE_PORT || 8081}/${p.map(encodeURIComponent).join('/')}`, { method: 'POST' })).json(); } catch { stop("mall-db doesn't answer. Is it running?  docker compose ps, and docker compose logs --tail 30 mall-db"); } if (r.error) stop(r.error); return r; };
const note = (n) => `${n.horse}, round ${n.round}, ${n.by}${n.saved ? `, ${n.saved.slice(0, 16).replace('T', ' ')} UTC` : `, ${n.date}`}: ${n.verdict ?? 'no verdict'}\n${n.note.split('\n').map((l) => '    ' + l).join('\n')}`;
const DO = {
  async status() { console.log((await ask('status')).lines.join('\n')); },
  async link(...name) { if (!name.length) stop('For whom?  ./db link <name>'); const r = await ask('link', name.join(' ')); console.log(`A review link for ${r.person}. It is shown only this once, and whoever has it can read and write ${r.person}'s notes:\n\n${SITE}/horses/#review=${r.key}\n${r.others ? `\n${r.person} has ${r.others} more. ./db links shows them; the notes are the same behind all of them.` : ''}`); },
  async links() { const { links } = await ask('links'); if (!links.length) return console.log('No links yet.  ./db link <name>'); for (const l of links) console.log(`${String(l.id).padStart(3)}  ${l.person.padEnd(16)} ${l.may}, made ${l.made}, ${l.revoked ? `REVOKED ${l.revoked}` : l.used ? `last used ${l.used}` : 'never used'}`); },
  async revoke(id) { if (!/^\d+$/.test(id ?? '')) stop('Which one?  ./db links shows the numbers'); console.log(`Link ${id} (${(await ask('revoke', id)).person}) doesn't work any more. The notes stay.`); },
  async notes() { const { notes } = await ask('notes'); console.log(notes.length ? notes.map(note).join('\n\n') : 'No notes yet.'); },
  async history(...horse) { if (!horse.length) stop('About which horse?  ./db history <horse>'); const { notes } = await ask('history', horse.join(' ')); console.log(notes.length ? notes.map(note).join('\n\n') : 'Nothing about that horse.'); },
  async scores(game) { const { scores } = await ask('scores'), l = game ? [game] : Object.keys(scores); if (!l.length) return console.log('No scores yet.'); for (const g of l) { console.log(`\n${g}`); (scores[g] ?? []).forEach((x, i) => console.log(`  ${String(i + 1).padStart(2)}.  ${x.name.padEnd(4)} ${num(x.score).padStart(12)}   ${x.date}`)); if (!scores[g]) console.log('  empty'); } },
  async remove(game, place) { if (!game || !/^\d+$/.test(place ?? '')) stop('Which one?  ./db remove <game> <place>    ./db scores shows both'); const { removed: x } = await ask('remove', game, place); console.log(`Removed: ${x.name} ${num(x.score)}, ${x.date}`); },
  async clear(game) { if (!game) stop('Which game?  ./db clear <game>'); console.log(`Removed the whole table of ${game}: ${(await ask('clear', game)).removed} scores.`); },
  async sweep() { console.log(`Swept up ${(await ask('sweep')).removed} things.`); },
  async close() { await ask('close'); console.log('Closed. The mall goes on without scores and the shared floor. Horse notes still work.'); },
  async open() { await ask('open'); console.log('Open.'); },
  async backup() { console.log(`Copied to mall-db/backups/${(await ask('backup')).file}`); },
};
if (what === 'help') { console.log(HELP); process.exit(0); } if (!Object.hasOwn(DO, what)) stop(HELP); await DO[what](...rest);
