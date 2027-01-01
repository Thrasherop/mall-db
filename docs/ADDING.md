# Keeping something new

One file in `src/kinds/`, one line in `src/kinds.mjs`, a few tests in `tests/check.mjs`. There is no general way to write anything, on purpose: each kind says exactly what may be sent. As an example, a guest book:

```js
// src/kinds/guests.mjs
export default {
  id: 'guests',
  // Steps for the database, in order. Never change one that has been released: add another. All missing steps
  // happen together or not at all, after a copy of the file.
  migrations: ['CREATE TABLE guests (n INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, date TEXT NOT NULL) STRICT;'],
  // How often one address, and everyone together, may do it. num() lets the compose file change a number.
  limits: (num) => ({ sign: { each: num('SIGNS_AN_HOUR', 3), all: 100, seconds: 3600 } }),
  setup({ db, today, changed, no }) {
    const list = () => db.all('SELECT name, date FROM guests ORDER BY n DESC LIMIT 50');
    return {
      state: () => ({ guests: list() }),            // goes into GET /db/state, for everyone
      closed: () => ({ guests: [] }),               // the same while the owner has closed the public parts
      routes: {                                     // here: POST /db/sign
        'POST /sign': { public: true, run({ v, may }) {
          if (typeof v.name !== 'string' || !/^[A-Za-z ]{1,20}$/.test(v.name)) return no(400, 'bad', 'Letters only, please.');
          if (!may('sign')) return no(429, 'slow');
          db.run('INSERT INTO guests (name, date) VALUES (?, ?)', v.name, today()); changed(); return { ok: true };
        } },
      },
      status: () => `Guests: ${list().length} lately.`,     // a line in ./db status
    };
  },
};
```

## What setup() gets, and what it can return

| It gets | |
|---|---|
| `db` | `all`, `get`, `run` (always with `?` for values) and `together(f)` for several writes that belong together |
| `changed()` | Call it after changing something that is in `state`: open pages then fetch it |
| `no(status, code, message)` | The answer that says no. The page shows `message` |
| `mall` | What the mall said, if the kind has `asks: { name: ['/file.json', check] }`. `null` until it has answered |
| `now()`, `today()` | The time, and the day in Utah |
| `num(name, standard)` | A setting from the compose file |
| `secret(name)` | A password from the compose file, or `''`. Never log it |
| `visitors.idle()` | Milliseconds since anyone asked for something |
| `dir` | The data folder, for a file under `export/`. Write it with `put()` from `db.mjs`, so nobody reads half of it |

| It can return | |
|---|---|
| `state`, `closed` | Its part of `GET /db/state` |
| `routes` | `'GET /x'` or `'POST /x'`: `{ public, most, run }` |
| `every` | `{ ms, run }`: something to do now and then |
| `ctl` | Commands for the owner. `src/ctl.mjs` prints them |
| `status` | A line for `./db status` |

- **`public: true`**: the owner can switch it off with `./db close`.
- **`run({ v, name, may, over })`**: the message, the `X-Name` a page sent (unchecked), `may('<limit>')`, and `over('<limit>')`, which looks without counting, for wrong code words and passwords.
- **`most`**: the largest message in bytes. Without it, 500.

## Before it is done

- Someone else's text is only ever text. Check its length and letters here, and show it with `textContent` in the page.
- No addresses, and nothing about a person that isn't needed.
- The page must work when `/db/` answers `{"off":true}`: that is what the mall says when this container isn't there.
- Tests: what is allowed, what isn't, the limit, and a restart.
