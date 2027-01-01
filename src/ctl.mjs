// For the script on the server (./db), never for visitors. What it can do is in HELP.
const HELP = `./db status                    is everything well?
./db notes                     the horse notes; the same as mall-db/export/horse-notes.json
./db history <horse>           every version of the notes about one horse
./db scores [game]             the tables
./db remove <game> <place>     one score away
./db clear <game>              a whole table away
./db sweep                     the floor empty
./db close | open              scores, floor and lockers off for visitors, and on again
./db close notes | open notes  the same for new horse notes; they close by themselves when too much comes in
./db backup                    a copy right now, beside the daily ones`;
const [what = 'status', ...rest] = process.argv.slice(2), stop = (t) => { console.error(t); process.exit(1); }, num = (n) => n.toLocaleString('en-US');
const ask = async (...p) => { let r; try { r = await (await fetch(`http://127.0.0.1:${process.env.INSIDE_PORT || 8081}/${p.map(encodeURIComponent).join('/')}`, { method: 'POST' })).json(); } catch { stop("mall-db doesn't answer. Is it running?  docker compose ps, and docker compose logs --tail 30 mall-db"); } if (r.error) stop(r.error); return r; };
const note = (n) => `${n.horse}, round ${n.round}, ${n.by}${n.saved ? `, ${n.saved.slice(0, 16).replace('T', ' ')} UTC` : `, ${n.date}`}: ${n.verdict ?? 'no verdict'}\n${n.note.split('\n').map((l) => '    ' + l).join('\n')}`;
const DO = {
  async status() { console.log((await ask('status')).lines.join('\n')); },
  async notes() { const { notes } = await ask('notes'); console.log(notes.length ? notes.map(note).join('\n\n') : 'No notes yet.'); },
  async history(...horse) { if (!horse.length) stop('About which horse?  ./db history <horse>'); const { notes } = await ask('history', horse.join(' ')); console.log(notes.length ? notes.map(note).join('\n\n') : 'Nothing about that horse.'); },
  async scores(game) { const { scores } = await ask('scores'), l = game ? [game] : Object.keys(scores); if (!l.length) return console.log('No scores yet.'); for (const g of l) { console.log(`\n${g}`); (scores[g] ?? []).forEach((x, i) => console.log(`  ${String(i + 1).padStart(2)}.  ${x.name.padEnd(4)} ${num(x.score).padStart(12)}   ${x.date}`)); if (!scores[g]) console.log('  empty'); } },
  async remove(game, place) { if (!game || !/^\d+$/.test(place ?? '')) stop('Which one?  ./db remove <game> <place>    ./db scores shows both'); const { removed: x } = await ask('remove', game, place); console.log(`Removed: ${x.name} ${num(x.score)}, ${x.date}`); },
  async clear(game) { if (!game) stop('Which game?  ./db clear <game>'); console.log(`Removed the whole table of ${game}: ${(await ask('clear', game)).removed} scores.`); },
  async sweep() { console.log(`Swept up ${(await ask('sweep')).removed} things.`); },
  async close(what) { await ask('close', ...(what ? [what] : [])); console.log(what ? 'Closed: no new horse notes. What there is stays.' : 'Closed. The mall goes on without scores, the shared floor and the lockers. Horse notes still work.'); },
  async open(what) { await ask('open', ...(what ? [what] : [])); console.log('Open.'); },
  async backup() { console.log(`Copied to mall-db/backups/${(await ask('backup')).file}`); },
};
if (what === 'help') { console.log(HELP); process.exit(0); } if (!Object.hasOwn(DO, what)) stop(HELP); await DO[what](...rest);
