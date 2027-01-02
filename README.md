# Architecture Control Room

**Play it: [sa.gordeev.dev](https://sa.gordeev.dev/)**

An interactive page for learning the design patterns in the *Solutions Architect's Handbook* (chapters 2, 4, 5, 7 and 8).

Open `index.html` in a browser. There is no build step, and it works offline. Progress is saved in that browser, and signing in with Google or an email address also keeps it in an account, so you can carry it to another browser or machine. Sign-in needs the page served over http, so opened straight from `file://` the game stays local-only — as it does until `js/firebase-config.js` holds a real Firebase project.

- `js/engine.js`: the simulation. Requests hold worker slots while they wait, so overload and cascading failures come out of the model.
- `js/scenes.js`, `js/patterns.js`: one scene and one text per pattern.
- `js/shop.js`, `js/levels.js`, `js/puzzle.js`: the game systems and levels.

After changing a scene or level, run `node test/check.js`. It checks that every broken rule causes visible damage and that every level can be won, but not by doing nothing. `node test/merge.js` checks that merging a browser's progress with an account's never drops either side.

## Screenshots

### Campaign

Twelve sectors. Each one opens when the previous is secured, and fading patterns come back in a recall shift.

![Campaign map with secured and locked sectors](docs/screenshots/campaign.png)

### Lab

Watch a pattern run, pull the lever to break the rule, and see the damage. Here the circuit breaker is open, so the hanging recommendations service no longer takes the shop down with it.

![Circuit breaker lab with an open breaker and a hanging dependency](docs/screenshots/lab.png)

### Games

Four kinds of level, opened along the campaign.

![Game list: Survive Black Friday, Outage Detective, Pipeline Puzzle, Saboteur](docs/screenshots/games.png)

### Survive Black Friday

Spend a small budget on pattern cards, put them in the right place on the board, and see if the shop survives the waves.

![Black Friday level with pattern cards and a board of slots](docs/screenshots/friday.png)

### Outage Detective

Something is broken and the clock runs. Read logs, pin the evidence, then pick the missing pattern and where it belongs.

![Detective case with a failing board and a repair choice](docs/screenshots/detective.png)

### Pipeline Puzzle

Wire the parts into one line, so every message arrives and nobody pays twice.

![Pipeline puzzle board with parts wired together](docs/screenshots/puzzle.png)

### Mastery

Every pattern has a mastery level that rises on recall after a pause and falls on a miss.

![Mastery table with lamp rows and next recall dates](docs/screenshots/mastery.png)
