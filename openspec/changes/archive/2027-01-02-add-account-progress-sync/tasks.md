# Tasks

## 1. Firebase project setup

- [x] 1.1 Create the Firebase project, enable the Google and Email/Password sign-in providers, and verify both appear enabled in the Authentication console
- [x] 1.2 Create the Firestore database and restrict Authentication authorized domains to the live host and `localhost`; verify an unlisted origin is rejected when attempting sign-in
- [x] 1.3 Add the web app config to the repo as a plain config module loaded by `index.html`, and verify the browser console shows the SDK initializing with no errors on page load

## 2. Merge function

- [x] 2.1 Write a pure `merge(localState, cloudState)` covering the `{ m, studied, won }` shape: max `lv`, union of `studied` keeping the earlier timestamp, max `won` per game, and `due` taken from whichever copy supplied the winning `lv` (design.md — Field-wise "best wins" merge)
- [x] 2.2 Add a headless Node test for merge covering: both copies populated, empty cloud copy, empty local copy, conflicting `lv` with differing `due`, and disjoint `studied` sets; verify it runs without a DOM or network
- [x] 2.3 Verify the merge test asserts no field present in either input is absent from the output

## 3. Progress seam

- [x] 3.1 Extend `js/progress.js` with a hook invoked from the existing `save()` chokepoint, so a cloud mirror can observe every mutation without changing any caller; verify existing pages still render with no sync module loaded
- [x] 3.2 Add an `adopt(mergedState)` entry point that replaces `s`, persists to `localStorage`, and reports whether anything changed; verify calling it with identical state reports no change
- [x] 3.3 Add a `clear()` entry point that empties the local copy and persists; verify the campaign returns to its unplayed state afterwards
- [x] 3.4 Run `node test/check.js` and verify it passes unchanged, confirming the simulation path never loads the new code

## 4. Auth and sync module

- [x] 4.1 Add a new module, loaded as `<script type="module">` from the CDN SDK, exposing sign-in with Google, register and sign-in with email/password, and sign-out; verify each method completes against the real project
- [x] 4.2 On auth state change, read `players/{uid}`, merge into local via `adopt`, write back when the merge differs from the cloud copy, and call `CR.route()` only when something changed; verify a second browser restores progress on sign-in
- [x] 4.3 Mirror `save()` to `players/{uid}` with debouncing; verify a burst of mastery changes produces a single write in the Firestore usage view
- [x] 4.4 Handle failure paths so play continues: failed read, failed write, quota or permission error, and SDK failing to load; verify the game stays playable and local saving works with the network disabled
- [x] 4.5 Map provider errors to the messages the spec requires — email already in use, weak password, one combined wrong-credentials message, and dismissed Google popup treated as a non-error; verify each by triggering the real condition

## 5. Firestore security rules

- [x] 5.1 Write and deploy rules allowing read and write on `players/{uid}` only when `request.auth.uid` equals the document id; verify with the Rules Playground that a mismatched uid and an unauthenticated request are both denied
- [x] 5.2 Verify from the browser that a signed-in client reading another uid's document receives a permission error and the game keeps running

## 6. Account control in the header

- [x] 6.1 Add the account control to the header in `index.html` with its styles, showing signed-out state with sign-in and register actions; verify it renders on every page without shifting existing nav
- [x] 6.2 Add the email/password form for register and sign-in, with inline error display that preserves the entered email on failure; verify against the error cases from task 4.5
- [x] 6.3 Show the signed-in identity and a sign-out action; verify the header reflects state immediately after each transition
- [x] 6.4 Add the sign-out confirmation warning that progress leaves this browser and returns on next sign-in, clearing local state only on confirm; verify cancelling leaves progress intact
- [x] 6.5 Show the paused-sync notice when cloud saving is unavailable, using the existing `CR.toast`; verify it appears on a forced write failure and never blocks interaction

## 7. Documentation

- [x] 7.1 Update the README line "Progress is saved in that browser only" to describe accounts and cloud sync, and note that sign-in needs an http origin so `file://` remains local-only; verify the stated `file://` behavior by opening the file directly

## 8. Integration verification

- [x] 8.1 Walk the `player-accounts` spec scenarios end to end in a browser and verify each observable outcome, including session persistence across a browser restart and Google sign-in reaching the same account as an existing email address
- [x] 8.2 Walk the `progress-sync` spec scenarios end to end and verify each, especially: anonymous play then register carries progress up, two browsers with divergent progress merge losslessly, and a slow cloud read never delays first paint
- [x] 8.3 Verify with the network throttled and then disabled that the game loads, plays and saves locally throughout
