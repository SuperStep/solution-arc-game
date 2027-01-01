# Design

## Context

See proposal.md — Why. Constraints that shape the approach:

- **No build step.** `index.html` loads plain `<script>` files that attach to a `CR` global. The README advertises "no build step, works offline". Any dependency has to arrive as a CDN module, not an npm install.
- **Progress is read synchronously at render.** `js/progress.js` parses `localStorage` once at load into a closure variable `s`, and `js/main.js`, `js/ui.js`, `js/lab.js` and `js/games/detective.js` call `CR.progress.*` directly while building DOM. Authentication and cloud reads are async, so they cannot sit on the path that produces `s`.
- **There is one write chokepoint.** Every mutation in `progress.js` ends in `save()`. That is the natural place to mirror to the cloud.
- **Progress is monotonic.** Mastery level only rises except on an explicit `miss`, `studied` entries are only added, and `win` already stores `Math.max`. This is what makes a field-wise merge correct without version vectors or timestamps.
- **There is a re-render entry point.** `CR.route()` rebuilds the current page from scratch and `CR.refresh()` updates the header, so applying merged state after load is a matter of calling them.
- **Existing tests are headless Node.** `test/check.js` `eval`s simulation modules with no DOM. Auth and sync code must not be required by that path.

## Goals / Non-Goals

**Goals:**

- Keep the game's first paint and playability completely independent of network and auth.
- Confine cloud concerns to one new module plus a small seam in `progress.js`, so game and page code keep calling `CR.progress` unchanged.
- Make the merge provably lossless by relying on the monotonic shape of the data.

**Non-Goals:**

- Offline write queuing across sessions. A write that fails is retried on the next change in the same session; it is not persisted to a durable outbox.
- Real-time sync between two simultaneously open sessions. Reconciliation happens at sign-in and on write, not through a live subscription.
- Account management beyond sign-in/out: no password change, email change, or account deletion UI in this change.

## Decisions

### Firebase Authentication + Cloud Firestore over a self-hosted backend

Firebase gives hosted identity for both required methods with no server to run, and the Spark free tier (50k monthly active users; 50k Firestore reads / 20k writes per day) is far above this site's load. Exceeding a free quota disables the product for the month rather than generating a bill, which suits a personal project.

*Alternatives considered:* a small API with a database — rejected, it ends the zero-backend property for the sake of one JSON blob. Google Drive `appdata` — attractive because the save belongs to the player and there is no project to operate, but it is more OAuth plumbing and raises an app-verification question; it also does not give email/password accounts, which are in scope.

### Firebase Web SDK from CDN as an ES module

`index.html` gains a single `<script type="module">` that imports the auth and firestore entry points from the CDN and hands an API to the rest of the app on `CR`. This preserves "no build step". The module is deferred by nature, so it cannot be a dependency of first paint — which is exactly the constraint we want enforced structurally.

*Alternative considered:* the compat build via plain `<script>`. Rejected: larger, deprecated direction of travel, and the classic-script global would make it too easy to accidentally call Firebase from synchronous render code.

### Local-first with the cloud as a mirror, not a source

`progress.js` keeps owning `s` and `localStorage`. The new module registers two hooks: `save()` also pushes the current `s` to the cloud (debounced), and on auth state change the module pulls the cloud document, merges it into `s`, persists, and calls `CR.route()`.

This means no caller has to become async and no page has to handle a loading state. The only visible effect of a late cloud response is that the page re-renders with more unlocked.

*Alternative considered:* making `CR.progress` async and awaiting Firestore before first render. Rejected — it would touch every call site, add a spinner to a site that currently has none, and make play depend on the network.

### Field-wise "best wins" merge, no timestamps or conflict UI

Merge is: `lv` takes the maximum; `studied` takes the union keeping the earlier timestamp; `won` takes the per-game maximum. `due` follows whichever copy supplied the winning `lv`, so the recall schedule stays coherent with the level it belongs to.

This is correct because the values only improve, so the maximum is always the truthful "best the player has reached". It needs no clock agreement between devices — important, since `due` is computed from `Date.now()` on whichever machine played.

*Alternative considered:* last-write-wins on a whole document with a timestamp. Rejected: it silently destroys progress made on a second device, which is the exact failure the change exists to prevent.

*Accepted imprecision:* a deliberate `miss` that lowered mastery on one device is undone by merging with a device that still holds the higher level. Losing a penalty is a far better failure than losing earned progress.

### First sign-in adopts local progress through the same merge

No special case. An account with no document merges against an empty cloud copy, so the local state wins every field and is written up. Registration and sign-in therefore share one code path, which is also what makes the "played anonymously, then registered" scenario work without extra logic.

### Sign-out clears the local copy, behind a confirmation

A shared browser must not show one player's unlocks to the next. Clearing on sign-out is the simplest way to guarantee that, and it is safe because the cloud copy is intact and sign-in restores it. The confirmation exists so a player is never surprised by an empty campaign.

*Alternative considered:* snapshot the pre-sign-in local state and restore it on sign-out. Rejected as more machinery than the problem justifies, and the restored state is usually stale anyway. **Worth revisiting at review** if the single-user case matters more than the shared-browser case.

### One Firestore document per user, keyed by uid

Path `players/{uid}`, holding the same `{ m, studied, won }` shape already serialized to `localStorage`. Keeping the wire format identical to the stored format means no translation layer and no schema drift. A security rule allows read and write only where `request.auth.uid` matches the document id.

The existing `control-room.v1` key stays as-is, so players who never sign in are unaffected and no local migration is needed.

## Risks / Trade-offs

- **Firebase config is committed to a public repo** → Expected; web API keys are public identifiers, not secrets. Protection comes from Firestore rules and from restricting authorized domains in the Firebase console to the live host and localhost.
- **Sign-in breaks when the page is opened from `file://`** → Auth needs an http origin. Local play is unaffected; the account control reports sign-in unavailable, and the README's offline claim gets a qualifying sentence.
- **A late merge re-renders the page under the player** → `CR.route()` is only called when the merge actually changed something, and the auth resolution lands within a second or two of load. Not called while a level is mid-run.
- **Two devices open at once drift until the next sign-in** → Accepted; the merge makes the eventual reconciliation lossless, and this is a single-player learning tool.
- **A `miss` penalty can be erased by a merge** → Accepted, as above. Mastery is a study aid, not a score.
- **Firestore quota exhaustion disables cloud writes for the month** → Writes are debounced and the payload is a few KB, so reaching 20k writes/day is implausible for this traffic. If it happens, play and local saving continue and the player sees a paused-sync notice.
- **New untested surface in a repo whose tests are headless** → `test/check.js` must keep passing untouched; the auth module is not loaded in that path. Auth and merge behavior are verified manually against the spec scenarios, with the merge function written as a pure function so it can be unit-tested without a DOM or network.

## Open Questions

- Which Firebase project and host domain to use for the live site (`sa.gordeev.dev`) — needed before deploying, but it does not affect the specs, the approach, or the task breakdown.
