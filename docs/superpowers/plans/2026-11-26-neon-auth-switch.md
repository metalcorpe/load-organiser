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
- **B as built (2026-11-26).** Commits 9c1f76a (adapter), 6b4e75a (code confirmation, cutoff), a106176
  (deletion intent, hardening), then the web pages. Calls made while building:
  - **Cutoff in whole seconds, strict.** A provider sign-in counts only if its `auth_time` is *after* the
    cutoff second; a sign-in in the same second as sign out everywhere is refused (sign in again). Cost if
    wrong: a rare extra sign-in.
  - **The sign-in time counts only with the proxy key** (security review): like the forwarded client
    address. Without a key configured (local only) the header is trusted. Cost if wrong: none outside local.
  - **Password sign-out paths set the cutoff too** (security review): sign out everywhere with a password,
    password change and reset also end provider sign-ins to the same account.
  - **The code goes to `email_at_link`**, the verified address the identity was linked with (Neon cannot
    change a user's email). Cost if wrong: a code to an old address if Neon ever allows changes.
  - **Code buckets are shared names** (`code_send_*`, `code_check_*`) so the sign-in page's throttle
    endpoint (spec 6, still to build) uses the same budget per address.
  - **Deletion retries** at start-up (background thread) and when the deleted identity is presented, at most
    once a minute (compare-and-swap on `last_attempt_at`). Without the management key, intents stay pending.
  - Still open from 3.4/8: erasure-ledger replay re-creating the intent after a restore, and
    `scripts/staging.sh deletion-intents`; both belong to the switch-over (step 6).
- **Ruling: C is the web; the API's password endpoints go with step 6.** The recovery drill
  (`app/tests/skydiver/recovery.py`, `verify.sh recovery`) changes and re-signs-in with passwords to prove
  erasure-ledger password replay, and 26 backend test files create accounts through the service's
  `register`/`login`. Both change with step 6 (ledger replay for provider identities, migration (b) dropping
  legacy credentials), so the API endpoints, the service's password methods and the test fixtures move then,
  in one piece. After C nothing in the web offers or sends a password, and the hosted API only answers the
  web server (proxy key), so the endpoints are unreachable in practice. Cost if wrong: dead code for one step.
- **C as built (web).** `/sign-in` starts the provider flow (a page only for a notice or an unconfirmed
  session); the sheet, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` (308 to
  `/sign-in`, keeping a safe `returnTo`), password helpers and UI are gone; the web no longer reads the old
  password-session cookie (sign-out still clears it). Header "Sign in" and "Join" both go to `/sign-in`.
  Rulings: **the per-page "confirm your email" refusals stay** until step 6, because the API still enforces
  verified email (`verified_actor`); provider sign-ins are always verified, so they never show. Cost if
  wrong: dead copy for one step. **The register-form FormGuard test is dropped**; the two others now use the
  public profile handle and the new code field (whose errors now name the `code` field). Cost if wrong:
  FormGuard's own-field-error branch is untested until a form with per-field errors returns.
- **Product review fixes (2026-11-26, owner: "implement all").** Rulings that change the spec:
  - **Sessions slide:** 30 days idle, 90 days absolute (sealed cookie `lastActiveAt`, extended on each hourly
    refresh), replacing the seven-day absolute lifetime of section 6. Fresh codes still guard sign out
    everywhere, deletion and restore. Cost if wrong: a stolen cookie lives longer (still ended by sign out
    everywhere and the cutoff). Neon's own refresh-token lifetime may end a session sooner (untested).
  - **Send limits are visible** for a signed-in person's own confirmation codes (429 with the reason), and a
    provider 429 on the sign-in page says "too many codes" instead of "sent": the neutral answer of section 6
    only protects account existence, which neither case reveals. Cost if wrong: none found.
  - **Restore confirms only before a real write:** the code (or password) is checked after the file is valid,
    not already restored and the records are empty, so a refused file never uses up a code.
  - **A deleted identity still at the provider** gets `identity_deleted` and its own message, not "service
    unavailable". Old password links answer 303 (not cached) with a "passwords are gone" notice.
- **C. Removal.** `/sign-in` starts the provider flow (a page only for notices); the sheet, `/register`,
  `/verify-email`, `/forgot-password`, `/reset-password` (redirect to `/sign-in`), the account page's
  password section, the API's password endpoints and the unconfirmed-email states go; auth/account suites
  rewritten.
