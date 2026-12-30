# What visitors of the mall share

This folder runs the small container behind the mall's **high scores** and the **things people put down on the floor**. Without it the mall works as before, just without those two.

## Quick reference

Run these in this folder, as yourself, not with sudo.

| I want to | Do this |
|---|---|
| See if it works | `./shared status` |
| See the tables | `./shared scores`, or one: `./shared scores skyhop` |
| **Remove one score** | `./shared remove skyhop 3` takes away place 3. `./shared scores skyhop` shows the places |
| **Remove a whole table** | `./shared clear skyhop` |
| Sweep the floor now | `./shared sweep` |
| Switch it off for visitors, and on again | `./shared close`, `./shared open` |
| Read the log | `docker compose logs --tail 50` |
| Stop it | `docker compose down` |

Changes show in open pages within a few seconds.

## What's in this folder

| | |
|---|---|
| `compose.yaml` | How the container runs, and the limits |
| `shared` | The script above |
| `app/` | The program itself. `docker compose build` makes the image from it, on this machine |
| `state/` | `state.json`: the scores and the floor. The only thing worth backing up |

---

## Details

- **What is kept:** for each game the ten best scores with a name of three letters and the day; for each thing on the floor what it is and where it lies. No addresses, no accounts, no text.
- **What isn't:** games in progress stay in each visitor's own browser.
- **The floor** holds 60 things. When nobody has been in the mall for five minutes, it is swept.
- **Cheating:** games run in the visitor's browser, so someone determined can send a made-up score. Each game has a highest believable one, each address may send ten an hour, and a name has at most three places in a table. The rest is `./shared remove`.
- **Another rule for names:** `app/src/name.mjs`, the line `RULE`. The page asks for whatever it says. Then `docker compose build && docker compose up -d`. Names already in a table stay.
- **It has no way to the internet,** and no port on this machine. Only containers in the network `mall-worlds` reach it. It asks the mall's container which games have a table and where the floors are.
- **A new version:** replace `app/`, `shared`, `compose.yaml` and this file, then `docker compose build && docker compose up -d`. `state/` stays.

| What you see | Likely reason |
|---|---|
| "network mall-worlds … could not be found" | The worlds container made it. Start that one first, or `docker network create --internal mall-worlds` |
| "The mall hasn't said yet …" in `./shared status` | The mall's container is off, or older than this |
| "PROBLEM: state/ could not be written" | The folder belongs to someone else: `sudo chown -R $(id -u):$(id -g) state` |
| `state.json.broken-…` in `state/` | The file couldn't be read, so it was put aside and everything began empty |

**Removing it:** `docker compose down --rmi local`, then delete this folder. The mall needs no change.
