# Sign-in through Neon — build order

Spec: `docs/superpowers/specs/2026-11-25-auth-provider-design.md` (branch `docs/auth-provider-plan`).
Branch: `feat/neon-auth`. Owner decision 2026-11-26: no separate gate phase; checks happen while building.

## Done

1. Preview: our `/sign-in/neon` (Google, email code), every Neon call server-side, `/auth/callback`
   exchanging the code, validating the ID token, userinfo and introspection. Owner-verified in Chrome
   (Google, code) and Safari (code).

## Calls made while building (owner to check)

- **The account row stays the root.** `identity_link(issuer, subject)` points at the existing account
  (`user.id`), not at the person. Person, roles, account state, deletion cascades and the erasure ledger stay
  as they are; only credentials go. Replaces the spec's "re-root on person" (section 8): far less migration,
  and rolling back is trivial. Cost if wrong: a later move to person-rooted identity is a separate migration.
- **Existing accounts link by verified email.** The first sign-in whose Neon identity has a *verified* email
  equal to an existing account's email links to that account. Neon verifies the address (email code, or
  Google's verified email), which is the same proof today's password reset relies on. This links the owner's
  account and every test account with no operator step. Accounts created through Neon get an unusable
  password marker until the legacy credential columns go. Cost if wrong: an address someone else controls at
  Google could claim an account with that address; Google only reports `email_verified` for addresses it has
  verified.
- **Test provider before the removal (order change).** The local test identity provider (step 5's first
  item) is built before passwords go, so the e2e suite, which signs in with a password in about 30 files,
  moves over file by file and stays green at every commit. Cost if wrong: none to the result, only order.
- **One Neon client for web and API.** The API introspects with the same confidential client credentials
  as the web server (both are ours). Cost if wrong: one secret to rotate in two places.

## Next

2. API: `identity_link` table (additive migration); Neon introspection (2 s timeout, read cache ≤ 30 s and ≤
   token expiry, live for mutations); bearer access tokens resolve to the account; unlinked identities link by
   verified email or are provisioned under the registration switch and ceiling (compare-and-swap).
3. Web: encrypted session cookie (AES-GCM, `SESSION_ENCRYPTION_KEY`), callback creates it, viewer resolution
   sends the access token, refresh near expiry, sign-out revokes at Neon; `/sign-in` and the sign-in sheet go
   through Neon.
4. Remove password sign-in, registration, verification, reset; fresh email code for sign-out-everywhere,
   deletion and restore; deletion also deletes the Neon user.
5. Tests: local test identity provider for e2e; unit tests for each piece; full verify gate; Codex review.
6. Switch-over (section 8a of the spec).

## Step 4 in three commits (each green)

- **A. Suites on the provider.** Shared e2e helpers sign in by code through the test provider; the
  reviewer is created through it. Suites that test password features (auth, account, the sign-in sheet in
  discover, records restore) keep password accounts until B and C replace those features.
- **B. Fresh email code** (spec 3.4), behind a small account adapter (spec 11) with a Neon implementation
  and a test-provider double:
  - `POST /auth/confirmation-code`: the API asks the provider to email a code to the caller's own linked
    address (throttled per account; never an address from the request).
  - sign out everywhere, deletion and records restore take `code` instead of `password`. The API checks the
    code with the provider in the same request (`/sign-in/email-otp`), requires the returned user to be the
    token's subject, ends the provider session that check created, then acts.
  - **Sign out everywhere, enforced by us:** Neon has no "revoke every token of a user" call outside its
    admin plugin, and other devices hold refresh tokens we cannot see. So the account gets
    `sessions_not_before`; the web server forwards the sign-in time from its sealed cookie
    (`x-organiser-signed-in-at`, trusted like the bearer) and the API refuses a provider session that
    started before it. Immediate, provider-independent, testable locally. Neon's browser sessions are also
    revoked (`/revoke-sessions` with the session the code check made). Cost if wrong: a refresh token on
    another device stays valid at Neon (useless against this app) until it expires.
  - Codex review of B (2026-11-26), all accepted: (1) every provider-session API call carries the sign-in
    time; the web server always sets it itself; missing, malformed or future times are refused, and the
    cutoff is read from the database on every request. (2) The sign-in time is the ID token's `auth_time`
    (when the person authenticated), not the callback time, so a Neon session left from before the cutoff
    cannot mint a "new" sign-in. (3) Spec records Better Auth 1.7.12; GHSA-2f9c-7xj7-gh55 (concurrent OTP
    guesses beat the attempt limit) is fixed in 1.7.16: confirm Neon's version or backport before relying on
    its limits (owner/gate item). (4) Throttles per spec section 6: sends per account and per IP, failed
    checks per account+IP, reserved atomically before the provider call. (5) Sign out everywhere calls
    `/revoke-sessions` with the temporary session (which ends it too); deletion and restore sign it out
    explicitly; cleanup failures are logged and do not undo the operation. (6) Deviation from spec 3.4/G5:
    refresh tokens at Neon stay valid until they expire (useless against this app); real-Neon contract
    tests stay (replay, wrong account, expiry, attempts, temporary session ended).
  - **Deletion** deletes the Neon user through Neon's management API (`neon-auth user delete`; key held by
    the API only), with the spec's `deletion_intent` row and retries.
- **C. Removal.** `/sign-in` starts the provider flow (a page only for notices); the sheet, `/register`,
  `/verify-email`, `/forgot-password`, `/reset-password` (redirect to `/sign-in`), the account page's
  password section, the API's password endpoints and the unconfirmed-email states go; auth/account suites
  rewritten.
