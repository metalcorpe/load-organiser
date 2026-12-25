# UI libraries and structure — design

Status: draft for the owner's approval (2026-12-25). Starts after PR #328 merges.

## Intent

Stop maintaining hand-built UI code where an established library provides it. Today the web app has
almost no runtime libraries (only Leaflet for the map): about 2,900 lines of hand-written CSS, its
own icons, its own sheet/dialog, its own client-side form checker and form-error handling. The owner
accepts some visual change in exchange for less code to maintain, and chose the stack used in Fluke
(`passish/platform`, ADR 0002) so both projects share one way of building UI.

The app is used at dropzones, where reception is poor. **It must stay light and usable at once**:
this is a hard limit on every choice below, not a nice-to-have.

## Goals

- Replace hand-built styling with Tailwind 4 and Skeleton 5's styling classes, themed from our
  existing tokens.
- Replace hand-built form validation, error mapping and the client form checker with Superforms
  and Valibot.
- Replace hand-drawn icons with Lucide.
- Use Skeleton's interactive components where a widget is needed, instead of building our own.
- Reorganise `web/src/lib` into shared UI (`lib/ui`) and feature folders (`lib/features/*`), and
  break up the largest pages.
- Keep the app at least as fast as today on a slow connection (budgets below).

## Non-goals

- No change to the backend, API contract, routes or URLs.
- No new product features; copy changes only where a component's wording must change.
- No client-side data layer, router or global store: SvelteKit's loads and form actions stay.
- No server rendering change: every page stays server-rendered.

## Anti-goals (a failure even if it works)

- A heavier app: more JavaScript or CSS on first load than today, or a page that is blank or
  unusable until its JavaScript arrives.
- Library code copied into the repository (shadcn-style) — that is reimplementing with extra steps.
- A component catalogue imported "in case": a library component enters only with a page that uses it.
- Losing what the tokens guarantee today: contrast checks, dark mode, forced colours, 320px / 200% text.

## Decisions (owner, 2026-12-25)

- **Stack: option A** — Tailwind 4 + Skeleton 5 (Svelte), Superforms + Valibot, Lucide.
- **JavaScript is allowed.** The old rule "every form and control works without JavaScript" is
  dropped. Two things are kept because SvelteKit gives them for free and they protect the
  poor-signal case: pages are server-rendered, and saves go through SvelteKit form actions (so a
  form submitted before the JavaScript arrives still saves).
- **No no-JavaScript fallbacks (owner, 2026-12-25).** The app does not support, test or design
  for browsers with JavaScript off, Add jump included. Skeleton widgets load eagerly with the page
  that uses them (no lazy loading behind a click or a visibility check).
- **Visual change is acceptable**; the graphite look (design H) is the starting point, expressed as a
  Skeleton theme, not a pixel-exact copy.

## Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | Tailwind 4 + Skeleton 5 themed from our tokens, Superforms, Lucide | Deletes the most code; same stack as Fluke; touches every page; Skeleton 5 is young; class-heavy markup | **Chosen** |
| B | Bits UI (headless) for the few widgets, keep our own CSS in layers, Superforms, Lucide | Least churn, look unchanged; keeps ~2,000 lines of our CSS to maintain | Rejected: keeps the maintenance the owner wants gone |
| C | Tailwind only, no component kit, Superforms, Lucide | Removes CSS, but buttons/cards/fields become our own Tailwind patterns | Rejected: still our own design system, in another syntax |

## Weight budget (hard limits)

Baseline measured on the integration build (2026-12-25, gzip -9): all CSS 18 KB; all JavaScript
227 KB across pages, of which the map's Leaflet chunk is 52 KB (map page only), the Svelte runtime
about 19 KB, the app entry under 4 KB, and no page chunk over 10 KB.

1. **First-load CSS** (one stylesheet for every page) ends at or under **20 KB** gzipped. Tailwind
   emits only classes in use; Skeleton's CSS is imported per used part, not as a whole. While old
   and new styles coexist (steps 2–5) the limit is **35 KB**; step 6 must bring it back to 20 KB.
   The JavaScript limits below apply to every PR from step 1. *(Builder's call, recorded.)*
2. **JavaScript on first load of the shell pages** — Explore, Logbook list, Friends, Me — does not
   grow by more than **5 KB** gzipped each over the baseline. No Skeleton interactive component and
   no Superforms client code in the header, tab bar or the Logbook list.
3. **Add jump** (the core job) may add Superforms' client and one Skeleton component (the place
   combobox) for at most **+25 KB** gzipped, loaded only on that page.
4. **Interactive components load with the page that uses them** (route-level code splitting, the
   default), never from the root layout.
5. **Server-rendered first paint:** every page's content is readable on the server render, so a slow
   connection shows content before the JavaScript arrives. There is no no-JavaScript fallback
   (owner decision 2026-12-25): Add jump does not save with JavaScript off, and nothing is tested
   that way.
6. **Icons:** imported one by one (`@lucide/svelte/icons/<name>`), never the barrel.
7. **Fonts:** unchanged (self-hosted Outfit and Figtree subsets); no icon font.

A budget test (unit test over the build output's manifest) fails the web stage when a limit is
exceeded, and prints each page's first-load JS and CSS so a change shows its cost.

A Playwright check runs Add jump on a throttled profile (slow 3G-like: 400 kbps, 400 ms latency):
the form is visible and accepts typing before hydration, and a save completes.

## Design

### Styling: Tailwind 4 + Skeleton 5, themed from our tokens

- Tokens stay the single source: `src/lib/design/tokens/*.json` (Style Dictionary). The build gains
  one more output: a Skeleton theme file (CSS variables in Skeleton's theme format) for light and
  dark, so Skeleton's classes (`btn`, `card`, `input`, `badge`, `chip`, `table`) paint our colours.
- The contrast tests (`tokens.spec.ts`) keep running against the token JSON; they also check the
  pairs Skeleton's classes actually combine (for example `preset-filled-primary` text on fill).
- `app.css` shrinks to: Tailwind and Skeleton imports, the theme, a short base layer (focus ring,
  skip link, forced-colours edges) and nothing page-specific.
- Page `<style>` blocks are replaced by Tailwind classes. Repeated combinations (the 12 copies of
  `.meta`, 9 of `.title`) become one Svelte component or a documented class list, not `@apply` sprawl.
- Dark mode keeps the current behaviour (system setting, overridable by the theme button); forced
  colours keep a drawn edge on cards and controls.

### Interactive components (Skeleton)

Use where a widget is needed; each loads only on its page.

| Today (hand-built) | Replacement | Page |
|---|---|---|
| Place search in `LocationPicker` (a GET search form with result links) | Skeleton Combobox on the search form (JavaScript required); the server still finds the matches, and Search / Enter submit the same GET form | Add jump |
| `Disclosure` (`<details>`) | stays native `<details>` styled with Skeleton classes | — (no JS needed, zero cost) |
| `ExploreSwitch` (links as segments) | stays links (each view has its own URL) | — |
| Logbook pager | Skeleton Pagination with `type="link"` | Logbook — only if it adds no first-load JS; otherwise links |
| Status lines after a save | **stay server-rendered** (`role="status"`), no toasts: a toast would only duplicate the line, which must stay for saves made before hydration | — |

Navigation stays links; tab bar and header stay plain markup. The old `SignInSheet` is already gone
with #328 (sign-in is a link to `/sign-in`, then the provider), so no sign-in dialog is needed.

### Forms: Superforms + Valibot

- One Valibot schema per form, shared by the server action and the client; Superforms maps errors to
  fields and the form-level message. Request-body schemas are **generated** from the existing OpenAPI
  contract by adding the `valibot` plugin to `openapi-ts.config.ts` (today it generates TypeScript
  types only), so client rules cannot drift from the API; form-only fields (confirmation checkboxes,
  unit pickers) get small hand-written schemas that extend the generated ones. No backend change.
- Forms other than Add jump: the server action still validates and returns errors, so a post before
  hydration works, but only Add jump keeps a JavaScript-off test; the others are best effort.
- Replaces `account-form.ts`, `field-errors.ts`, the server form parsing in `lib/server/*-form.ts`
  where it duplicates validation, the 105 hand-written `form-error` alerts (one `FormError` /
  Superforms message slot), and `FormGuard` (client checks and unsaved-change warnings come from
  Superforms' client validation and tainted-form warning).
- Saves stay form actions with `use:enhance`; the server returns the same errors, and a form
  submitted before the JavaScript arrives still posts. Saving with JavaScript off is not supported.
- The kept jump draft (`jump-draft.ts`) and the retry keys stay; they integrate with the Superforms
  form state rather than reading the DOM.

### Icons: Lucide

`NavIcon` and `TypeIcon` become thin wrappers that pick a Lucide icon per name/type (so call sites do
not change), or are removed if call sites can import the icon directly. Listing types keep an icon
and never rely on colour alone.

### Structure

```
src/lib/ui/                shared, no domain knowledge (Notice, FormError, EmptyState, PageHeader…)
src/lib/features/logbook/  jumps.ts, jump-filters.ts, jump-batch.ts, jump-draft.ts, JumpForm, JumpCard…
src/lib/features/gear/     gear.ts, wing-loading.ts, DueList…
src/lib/features/explore/  listings.ts, dz-map.ts, DropzoneMap, ListingItem, FeaturedListing…
src/lib/features/social/   social.ts, posts.ts, InviteLink…
src/lib/features/records/  records.ts, imports.ts, history.ts, stats.ts…
src/lib/server/            unchanged (API client, auth)
```

- A unit test fails if `lib/ui` imports from `lib/features` or `lib/server`.
- Large pages are split into feature components: Logbook (`jumps/+page.svelte`, 1,025 lines) into
  undo banner, filters, totals card, matching-jumps panel and list; Home (542) and gear detail (423)
  likewise. A page file is mostly loads and composition.
- Storybook stays; every `lib/ui` component has a story (a test lists components without one,
  with an explicit exemption list).

### Removed

`PasswordInput` (dead after #328), `FormGuard` (if the Superforms spike passes), `account-form.ts`, `field-errors.ts`, hand-drawn icon
paths, most of `app.css` and the page `<style>` blocks, and the browser tests that assert behaviour
without JavaScript, Add jump saving included (no-JavaScript fallbacks dropped, owner decision
2026-12-25).

### Measured limit change (2026-12-25)

With the place Combobox loaded eagerly on Add jump, `/jumps/new` measures 123,133 bytes of
first-load JavaScript (gzip). Its limit in `web/budget.json` moved from 93,669 to **126,976**
(measured, rounded up to the next 1 KB = 121 KB, plus 3 KB headroom). This is larger than the
+25 KB allowed in item 3 above and is the owner-accepted cost of eager loading. The other limits
are unchanged.

## Migration order

Each step is its own PR, gated by `scripts/verify.sh` (backend, web, Storybook, e2e, recovery) plus
the new budget test and throttled Add jump check.

1. **Foundation:** Tailwind 4 + Skeleton 5 installed; Style Dictionary emits the Skeleton theme;
   budget test and throttled check added with today's numbers; `lib/ui` / `lib/features` folders and
   the import-guard test (files moved, no behaviour change).
2. **Shell and primitives:** layout, header, tab bar, buttons, cards, fields, notices on Skeleton
   classes; Lucide icons. `app.css` cut down.
3. **Forms:** Superforms + Valibot, one feature at a time (account → plans → gear → logbook/Add jump
   last), removing `FormGuard` and the old helpers as their last user goes.
4. **Pages:** Tailwind classes replace page styles feature by feature; large pages split.
5. **Widgets:** sign-in Dialog, place Combobox, toasts, pager (each only if within budget).
6. **Clean-up:** dead CSS, components and tests removed; README and Storybook foundations updated.

## Risks

- **Skeleton 5 is young**: breaking changes between minors. Pin exact versions (as today) and upgrade
  deliberately.
- **Visual drift** from design H: the theme maps tokens, but component shapes change. The owner
  reviews screenshots of the shell and Add jump in light and dark at step 2.
- **Tailwind markup noise**: long class lists. Repeated combinations become components.
- **Superforms with SvelteKit 3.4 / Svelte 5.57**: compatibility is confirmed in step 1 with a spike
  on one form. If it does not fit, step 3 uses Valibot with plain form actions on the server, keeps
  `FormGuard` and the client helpers as they are, and only the error-markup consolidation
  (`FormError`) goes ahead; the rest of the plan does not depend on Superforms.
- **e2e churn**: selectors are role- and label-based, so most tests survive; tests about no-JS
  behaviour (including Add jump saving with JavaScript off) are removed deliberately, not left failing.

## Left to the builder

- Exact Skeleton theme mapping (which token feeds which Skeleton variable), within the contrast tests.
- Which repeated class combinations become components.
- Whether the pager earns its weight (budget decides).
- File moves within the feature folders.

## Verification

- `scripts/verify.sh` green at every step; e2e stays role/label based.
- Budget test numbers reported in each PR description against the baseline.
- Throttled Add jump check green.
- Contrast, dark, forced-colours and 320px/200% tests unchanged and green.
- Owner screenshot review after step 2.
