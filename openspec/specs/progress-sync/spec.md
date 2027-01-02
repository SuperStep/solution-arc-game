# progress-sync Specification

## Purpose

Keeps a player's learning progress safe and consistent across browsers and devices by reconciling a local copy with a per-account cloud copy, without ever making the cloud a prerequisite for playing.

## Requirements

### Requirement: Local storage stays authoritative for play

The game SHALL read progress from local storage synchronously when it loads, and SHALL render every page from that local copy. Cloud state MUST NOT be awaited before the game becomes playable.

#### Scenario: Slow or failing network at load

- **WHEN** a signed-in player loads the site and the cloud read is slow or fails
- **THEN** the game loads immediately from the local copy
- **AND** every campaign gate, mastery level and star count reflects that local copy
- **AND** the player can start playing before any cloud response arrives

#### Scenario: Cloud progress arrives after load

- **WHEN** a cloud read completes after the page has already rendered
- **THEN** the cloud copy is merged into the local copy
- **AND** the current page re-renders so newly unlocked sectors, games and mastery levels appear
- **AND** the player is not interrupted mid-level

### Requirement: Tracked progress is synchronized

The system SHALL synchronize exactly the progress the game persists today: per-pattern mastery level and next-recall time, which patterns have been studied, and the best star count per game.

#### Scenario: Progress earned while signed in

- **WHEN** a signed-in player studies a pattern, wins a level or changes a mastery level
- **THEN** the change is written to the local copy
- **AND** the change is written to that player's cloud copy

#### Scenario: Progress restored on another device

- **WHEN** a player signs in on a second browser where they have no local progress
- **THEN** their mastery levels, studied patterns and star counts are restored from the cloud
- **AND** the campaign unlocks match the first browser

### Requirement: Merge keeps the best of both copies

When a local copy and a cloud copy both exist, the system SHALL merge them field by field keeping the better value, rather than letting either copy overwrite the other wholesale. Mastery level takes the higher value, studied patterns take the union with the earlier study time, and each game's stars take the higher count.

#### Scenario: Both copies have progress

- **WHEN** a player signs in on a browser holding local progress that differs from their cloud progress
- **THEN** the merged result holds the higher mastery level per pattern
- **AND** holds every pattern studied in either copy
- **AND** holds the higher star count per game
- **AND** no progress present in either copy is lost

#### Scenario: Merge result is written back

- **WHEN** a merge produces a result that differs from the cloud copy
- **THEN** the merged result is written to the cloud
- **AND** the merged result is written to local storage
- **AND** both copies agree after the merge

#### Scenario: Recall schedule after merge

- **WHEN** a pattern has a different next-recall time in each copy
- **THEN** the merged recall time is the one belonging to the copy whose mastery level was kept
- **AND** the mastery page shows a single consistent next-recall time

### Requirement: Local progress is adopted on first sign-in

A player who has played without an account SHALL keep that progress when they first sign in or register. The local copy MUST be carried into the account rather than discarded.

#### Scenario: Registering after playing anonymously

- **WHEN** a player who has studied patterns and won levels locally registers a new account
- **THEN** their existing local progress becomes the progress of that account
- **AND** it is written to the cloud
- **AND** nothing is lost or reset

#### Scenario: Signing in to an existing account after anonymous play

- **WHEN** a player with local progress signs in to an account that already has cloud progress
- **THEN** the two are merged so the best of each is kept
- **AND** the player is told their local progress was merged into the account

### Requirement: Sync failures never block play

A failed cloud read or write SHALL NOT interrupt play, discard local progress, or prevent further progress from being earned. The local copy MUST remain authoritative and the system MUST retry on the next change.

#### Scenario: Write fails while playing

- **WHEN** a cloud write fails for a signed-in player
- **THEN** the local copy still holds the change
- **AND** play continues uninterrupted
- **AND** the next successful write carries the pending change

#### Scenario: Storage quota or permission denied

- **WHEN** the cloud rejects a write because of quota or permissions
- **THEN** the player is shown an unobtrusive notice that cloud saving is paused
- **AND** local progress keeps working exactly as it does without an account

### Requirement: A player can only access their own progress

Each player's cloud progress SHALL be stored under their own account identity, and the storage rules MUST prevent any account from reading or writing another account's progress.

#### Scenario: Request for another account's document

- **WHEN** a signed-in player's client requests a progress document belonging to a different account
- **THEN** the request is denied by the storage rules

#### Scenario: Request with no account

- **WHEN** an unauthenticated client requests any progress document
- **THEN** the request is denied by the storage rules

### Requirement: Signing out clears the local copy

Signing out SHALL clear the local progress copy, so one player's progress is not presented as the next player's on a shared browser. The cloud copy MUST be left intact so signing back in restores it.

#### Scenario: Shared browser after sign-out

- **WHEN** a player signs out and a different person uses the same browser
- **THEN** the local copy no longer holds the first player's progress
- **AND** the second person sees an unplayed campaign

#### Scenario: Player signs back in

- **WHEN** a player who signed out signs in again
- **THEN** their progress is restored in full from the cloud

#### Scenario: Sign-out is confirmed before clearing

- **WHEN** a player chooses sign out
- **THEN** they are warned that progress will be removed from this browser and restored on next sign-in
- **AND** the local copy is cleared only after they confirm
