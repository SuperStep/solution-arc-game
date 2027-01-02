# Proposal

## Why

All player progress — mastery levels, studied patterns and game stars — lives in one browser's `localStorage` under `control-room.v1`. Clearing site data, switching machines or opening the site in another browser silently loses everything, and the campaign gates (`missionOpen`, `gameOpen`) mean a lost save costs the player the whole twelve-sector unlock chain. Players have no way to carry a save anywhere.

## What Changes

- Players can register and sign in with **Google** or with **email and password**, using Firebase Authentication.
- A signed-in player's progress is mirrored to Firestore, one document per user, and restored on sign-in from any browser or device.
- **Local-first is preserved**: the game remains fully playable with no account, storing progress exactly as it does today. Sign-in is additive.
- On a player's first sign-in or registration, progress already accumulated locally is carried up into the new account rather than discarded.
- When local and cloud progress differ, they are merged rather than one overwriting the other. Merge is by "best result wins" per field, which is safe because every tracked value only ever improves.
- The header gains an account control showing who is signed in, with sign-in, register and sign-out.
- Sync failures never block play: a network or quota error leaves the local save authoritative and the player continues.

Out of scope: resuming an interrupted run (mid-wave board state) — that data is not tracked today and is not monotonic, so it needs its own change.

## Capabilities

### New Capabilities
- `player-accounts`: registration, sign-in and sign-out for a player identity, covering the Google and email/password methods, the signed-in/anonymous states the rest of the app observes, and how authentication errors surface.
- `progress-sync`: how progress is persisted and reconciled across local storage and the cloud — the local-first invariant, the merge rules, adoption of pre-account local progress, and behavior when the cloud is unreachable.

### Modified Capabilities
None. The project has no existing specs; local progress behavior is described where `progress-sync` now depends on it.

## Impact

- `js/progress.js` — the single `save()` chokepoint and `s` state object gain a cloud mirror and a merge-and-reload path. Its synchronous read-at-load contract must survive, since `js/main.js`, `js/ui.js`, `js/lab.js` and `js/games/detective.js` all read `CR.progress` during render.
- New module for auth and sync, plus an account control rendered into the existing header in `index.html`.
- `index.html` — loads the Firebase SDK from CDN, keeping the no-build-step property.
- `js/main.js` — re-render on sign-in state change, so campaign gates and the fading-pattern count reflect restored progress.
- New dependency on Firebase Authentication and Cloud Firestore (Spark free tier covers the expected load). Firestore security rules restrict each player to their own document.
- The site currently works when opened directly from `file://`; authentication requires an http origin, so sign-in is unavailable in that mode while local play is not. README's "Progress is saved in that browser only" line needs updating.
