# Architecture Control Room

An interactive page for learning the design patterns in the *Solutions Architect's Handbook* (chapters 2, 4, 5, 7 and 8).

Open `index.html` in a browser. There is no build step, and it works offline. Progress is saved in that browser only.

- `js/engine.js`: the simulation. Requests hold worker slots while they wait, so overload and cascading failures come out of the model.
- `js/scenes.js`, `js/patterns.js`: one scene and one text per pattern.
- `js/shop.js`, `js/levels.js`, `js/puzzle.js`: the game systems and levels.

After changing a scene or level, run `node test/check.js`. It checks that every broken rule causes visible damage and that every level can be won, but not by doing nothing.
