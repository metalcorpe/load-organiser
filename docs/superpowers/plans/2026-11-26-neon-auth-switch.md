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
