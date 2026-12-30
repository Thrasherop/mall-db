# Shared floor and scores

A small service behind the mall: the ten best scores of each arcade game, and things visitors put down on the floor for others to find. Visitors never reach it directly, only through the mall.

- **Setting it up:** [docs/DEPLOY.md](docs/DEPLOY.md)
- **Running it, removing a score or a table:** [deploy/README.md](deploy/README.md)
- **The rule for names** beside a score: [src/name.mjs](src/name.mjs), the only place. The page builds its question from it.

It keeps to itself for a reason: it is the only part of the mall that writes something visitors send. The mall's own container can't write anything, and stays that way. When this one is missing or down, the mall simply has no scores and no shared floor.

| File | |
|---|---|
| `src/server.mjs` | What can be asked and sent |
| `src/rules.mjs` | What is believable: games, highest scores, floors. It asks the mall, so a new game or a moved wall needs no change here |
| `src/name.mjs` | Names |
| `src/limits.mjs` | How often |
| `src/store.mjs` | The file, always replaced as a whole |
| `src/ctl.mjs` | For the script `shared` on the server |

`node tests/check.mjs` tries everything against a made-up mall: impossible scores and places, floods, huge messages, being killed while writing, and the sweeping with a short clock. It needs only Node 20. The mall's `tests/shared.mjs` tries it in two browsers.
