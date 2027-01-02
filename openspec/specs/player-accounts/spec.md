# player-accounts Specification

## Purpose

Gives a player a durable identity so their learning progress can follow them between browsers and devices, while keeping the game fully playable for anyone who never creates an account.

## Requirements

### Requirement: Play without an account

The game SHALL be fully playable with no account. Every page, lab, level and mastery view MUST work, and progress MUST be stored locally, when no player is signed in.

#### Scenario: First visit with no account

- **WHEN** a player opens the site and has never signed in
- **THEN** the campaign, lab, games and mastery pages all work
- **AND** progress earned in that session is stored locally
- **AND** no sign-in is demanded at any point

#### Scenario: Authentication unavailable

- **WHEN** the authentication service cannot be reached or fails to load
- **THEN** the game still loads and plays
- **AND** progress is stored locally
- **AND** the account control reports that sign-in is unavailable

### Requirement: Register with email and password

A player SHALL be able to create an account with an email address and a password. The system MUST reject a registration whose email is already in use or whose password does not meet the minimum strength the authentication provider enforces.

#### Scenario: Successful registration

- **WHEN** a player submits an unused email address and an acceptable password
- **THEN** an account is created
- **AND** the player becomes signed in
- **AND** the account control shows their email address

#### Scenario: Email already registered

- **WHEN** a player submits an email address that already has an account
- **THEN** registration is refused
- **AND** a message explains the address is already registered and offers sign-in instead
- **AND** the player stays signed out with local progress untouched

#### Scenario: Password too weak

- **WHEN** a player submits a password the provider rejects as too weak
- **THEN** registration is refused
- **AND** a message states the password requirement
- **AND** the form keeps the entered email so it need not be retyped

### Requirement: Sign in with email and password

A player with an email account SHALL be able to sign in with those credentials, and MUST be told when the credentials are wrong without being told which of the two was wrong.

#### Scenario: Correct credentials

- **WHEN** a player submits the email and password of an existing account
- **THEN** they become signed in
- **AND** the account control shows their email address

#### Scenario: Wrong credentials

- **WHEN** a player submits an unknown email or an incorrect password
- **THEN** sign-in is refused
- **AND** one message covers both cases without revealing whether the account exists
- **AND** the player stays signed out with local progress untouched

### Requirement: Sign in with Google

A player SHALL be able to register and sign in with a Google account in one action, with no separate registration step.

#### Scenario: Google sign-in succeeds

- **WHEN** a player chooses Google sign-in and completes the Google flow
- **THEN** they become signed in
- **AND** an account is created on first use without a separate registration step
- **AND** the account control shows their Google account name or email

#### Scenario: Player dismisses the Google flow

- **WHEN** a player opens the Google flow and closes it without choosing an account
- **THEN** no error is reported as a failure
- **AND** the player stays signed out and play continues

#### Scenario: Google account matches an existing email account

- **WHEN** a player signs in with Google using an address that already has an email/password account
- **THEN** they reach the same single account rather than a second one
- **AND** their existing progress remains associated with that account

### Requirement: Session persists across visits

A signed-in player SHALL remain signed in when they close and reopen the site in the same browser, until they sign out.

#### Scenario: Returning visit

- **WHEN** a signed-in player closes the browser and reopens the site later
- **THEN** they are still signed in
- **AND** their progress is available without signing in again

### Requirement: Sign out

A signed-in player SHALL be able to sign out. Signing out MUST NOT delete the cloud copy of their progress.

#### Scenario: Player signs out

- **WHEN** a signed-in player chooses sign out
- **THEN** they become signed out
- **AND** the account control offers sign-in and registration again
- **AND** the game stays playable with progress stored locally
- **AND** signing back in restores their progress

### Requirement: Account state is visible

The header SHALL always show whether a player is signed in, and who, so a player can tell at a glance whether their progress is being saved to the cloud.

#### Scenario: Signed out

- **WHEN** no player is signed in
- **THEN** the header offers sign-in and registration
- **AND** indicates progress is saved in this browser only

#### Scenario: Signed in

- **WHEN** a player is signed in
- **THEN** the header shows their email address or account name
- **AND** offers sign out
