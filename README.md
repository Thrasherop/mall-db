# mall-db

The one place where the [mall](https://github.com/Thrasherop/mall) keeps data: a small program with a SQLite file. Visitors never reach it directly, only through the mall, under `/db/`.

| It keeps | Who may |
|---|---|
| The ten best scores of each arcade game | everyone |
| Things put down on the mall's floor | everyone; swept after five minutes with nobody there |
| Lockers, with the same loose things in them | whoever knows the locker's code word; never swept |
| Notes about the horses in the Stables | anyone who types a name; it proves nothing |

**The mall works without it.** When it's missing or down, the scores, the shared floor and the lockers aren't offered, and horse notes wait in the writer's browser.

- **Running it on the server, copies:** [deploy/README.md in the mall's repo](https://github.com/Thrasherop/mall/blob/main/deploy/README.md). It is a second container in the mall's own stack
- **Keeping something new:** [docs/ADDING.md](docs/ADDING.md)
- **The rule for names** beside a score: [src/kinds/name.mjs](src/kinds/name.mjs), the only place

## What's where

| | |
|---|---|
| `src/kinds.mjs` | The list of all kinds of data |
| `src/kinds/` | One file for each: its tables, checks, limits and what one can ask it |
| `src/db.mjs` | Opening the file, updating it step by step, daily copies |
| `src/server.mjs` | What all kinds have in common: requests, sizes, limits, keys |
| `src/rules.mjs` | Asks the mall which games and floors there are |
| `src/ctl.mjs` | The commands for the server's owner |

In its folder `/data`: `mall.db`, `backups/` (a copy a day, the last 14, and one from before each update) and `export/horse-notes.json` (all current notes, for reading over SSH).

## Trying it

Node 24 and nothing else: `node tests/check.mjs`. It makes up its own mall. With a real one: `PORT=8154 INSIDE_PORT=8155 DATA_DIR=data MALL_URL=http://localhost:8130 node src/server.mjs`

## Lockers

Everything is a `POST` with JSON. `GET /db/state` says under `lockers` how many there are, which numbers are taken, and in `ask` what to show beside the input: `claim` for a free number, `open` for a taken one.

| Ask | With | Answer |
|---|---|---|
| `/db/locker` | `number`, `word` (the code word) | Opens it, or claims a free one (`fresh`): `things`, each `{ id, kind, variant }`. With `claim: false` it never claims: a free one is then `removed` |
| `/db/locker/put` | the same, `once`, and the `id` of a thing on the floor, or `kind` and `variant` from the hand | the `thing`, and all `things` |
| `/db/locker/take` | the same, `once`, `id`, and perhaps `to: { zone, x, y, z, turn }` | the `thing` for the hand, or the `item` on the floor, and all `things` |
| `/db/lockers` | `password`: the management password | every locker with `id`, `number`, `word`, `made`, `used`, `things` |
| `/db/lockers/remove` | `password`, and the locker's `id` | `removed`: its number. Its things are gone too |

`once` is a random code of 16 to 40 letters for each move. After a lost answer, send the same message with the same code: nothing moves twice.

| Setting | Without it | |
|---|---|---|
| `LOCKERS_PASSWORD` | management is off | The password of the management terminal |
| `LOCKERS`, `LOCKER_THINGS` | 120, 12 | How many lockers, and how many things fit in one |
| `LOCKERS_AN_HOUR`, `LOCKER_MOVES_A_MINUTE` | 5, 60 | New lockers, and openings and moves, for each address |

Ten wrong code words from an address, or five at the terminal, and it has to wait up to 15 minutes.

## What it promises

- **Saved means on the disk.** The answer comes after the write. The tests kill it in the middle, again and again.
- **A damaged or newer database is never replaced.** It stops and says so.
- **No addresses** are kept or logged. For the limits they are scrambled, in memory, for an hour.
- **Horse notes close by themselves** when more than 10 KB arrive within ten minutes, from everyone together (`NOTES_BYTES`), until `./db open notes`. A note is only ever text: bound into the SQL, written as JSON, without control characters. Notes and names never reach the log.
- **Code words of lockers are not protected,** on purpose: they are in `mall.db` and its copies as they were typed, and the mall tells people not to use a real password. They never reach the log, and only the management list shows them.
- **Games run in the visitor's browser,** so someone determined can send a made-up score. There is a highest believable one for each game, ten scores an hour for each address, and a command that removes one.
