# UI libraries and structure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace hand-built UI code in `web/` with Tailwind 4, Skeleton 5, Superforms + Valibot and Lucide, reorganised into `lib/ui` and `lib/features/*`, without making the app heavier on a poor connection.

**Architecture:** Tokens stay the source (Style Dictionary JSON) and gain a Skeleton theme output. A build-output budget script and a throttled-network e2e check land first with today's numbers, so every later task proves its cost. Migration then goes shell → forms → pages → widgets → clean-up, one PR per task group, each gated by `scripts/verify.sh`.

**Tech Stack:** SvelteKit 3.4, Svelte 5.57, Tailwind 4, `@skeletonlabs/skeleton` + `@skeletonlabs/skeleton-svelte` 5, `sveltekit-superforms`, `valibot`, `@hey-api/openapi-ts` valibot plugin, `@lucide/svelte`, Style Dictionary 5, Playwright, Vitest, Storybook 10.

**Spec:** `docs/superpowers/specs/2026-12-25-ui-libraries-design.md`

**Starts after:** PR #328 is merged into `main`. Branch each PR from the then-current `main`.

## Global Constraints

- Every page stays server-rendered; saves stay SvelteKit form actions with `use:enhance`.
- Add jump: content visible and typing accepted before hydration; saves with JavaScript off.
- First-load CSS ≤ 35 KB gzip during Tasks 2–8, ≤ 20 KB gzip from Task 9.
- Shell pages (`/`, `/jumps`, `/activity`, `/profile`): first-load JS ≤ baseline + 5 KB gzip each, from Task 1 on.
- Add jump (`/jumps/new`): first-load JS ≤ baseline + 25 KB gzip.
- No Skeleton interactive component and no Superforms client code in the root layout, header, tab bar or Logbook list.
- Lucide icons imported per icon (`@lucide/svelte/icons/<name>`), never the package root.
- No library source copied into the repository.
- Exact version pins in `package.json` (no `^`/`~`), as today.
- Never run prettier or eslint on `web/`; tabs; match surrounding style.
- Never run web check, vitest or a build in a checkout while its e2e runs.
- Contrast, dark mode, forced colours and 320px / 200% text tests stay green.
- No backend, API contract, route or URL change.

## Review Focus

1. **Typing before hydration on Add jump** — text typed while the JS is still loading must survive hydration (Svelte must not reset uncontrolled inputs). Test: Task 1 throttled check types first, then waits for hydration, then asserts the value.
2. **Kept jump draft after the Superforms switch** — a draft restored from localStorage must refill Superforms' form state, including the tandem role and carried gear. Test: Task 6 keeps `logging-reliability.e2e.ts` green unchanged.
3. **Forced colours** — Skeleton classes that rely on background colour alone lose their edge in Windows high contrast. Test: Task 3 keeps `layout.e2e.ts` "in forced colours the card keeps a drawn edge" and adds the same for `.btn`.
4. **Server-returned errors without JavaScript** — a post before hydration must render field errors from the server. Test: Task 6 JS-off test submits an invalid Add jump and asserts the field error.
5. **Theme switch with Skeleton** — the header's Light/Dark override must drive Skeleton's colours, not only ours. Test: Task 3 `theme.e2e.ts` asserts a `.btn.preset-filled-primary` computed colour changes with the switch.

---

### Task 1: Baseline guards — weight budget and slow-signal check

**Files:**
- Create: `web/scripts/budget.ts`, `web/budget.json`, `web/tests/slow-signal.e2e.ts`
- Modify: `web/package.json` (script `"budget": "node scripts/budget.ts"`), `scripts/verify.sh` (`stage_web`: run `npm run budget` after `npm run build`)

**Interfaces:**
- Produces: `npm run budget` — reads `.svelte-kit/output/client/.vite/manifest.json`, computes per route the gzip size of the route's entry plus its static imports (JS) and the CSS they pull in, compares with `budget.json`, prints a table, exits 1 on any excess.
- Produces: `budget.json` shape `{ "css": 20480, "cssMigration": 35840, "routes": { "/": n, "/jumps": n, "/activity": n, "/profile": n, "/jumps/new": n } }` (bytes; route values = measured baseline + 5120, `/jumps/new` = baseline + 25600).

- [ ] **Step 1:** Write `tests/slow-signal.e2e.ts`, project `pixel-7` only (`test.skip` otherwise): signed in via `signInByCode`, open a CDP session, `Network.emulateNetworkConditions({ latency: 400, downloadThroughput: 50_000, uploadThroughput: 50_000 })`, go to `/jumps/new?place=<id>` with `waitUntil: 'commit'`, wait for the Date field to be visible, fill Notes with `Typed before the app loaded.` before `html[data-form-guard="ready"]` exists, then wait for it and assert Notes still has that value; save and expect `Saved privately.`.
- [ ] **Step 2:** Add a second test in the same file: `test.use({ javaScriptEnabled: false })`, Add jump with Date and Type, save, expect `Saved privately.`; submit with an invalid date and expect the field error text the server returns today.
- [ ] **Step 3:** Run `E2E_ARGS="tests/slow-signal.e2e.ts --project=pixel-7" scripts/verify.sh e2e`. Expected: PASS on today's code (it is a guard, not a red test). If typing is lost at hydration, stop and report — that is a pre-existing bug to fix first.
- [ ] **Step 4:** Implement `scripts/budget.ts`; run `npm run build && npm run budget` once with an empty `routes` map to print the baseline; write `budget.json` from it.
- [ ] **Step 5:** Run `npm run budget`. Expected: PASS and a table. Temporarily lower one route by 1 byte; expected FAIL naming it; restore.
- [ ] **Step 6:** Commit `feat(web): weight budget and slow-signal checks with today's baseline`.

### Task 2: Folders and boundaries (no behaviour change)

**Files:**
- Move: shared components to `web/src/lib/ui/` (`Notice`, `Disclosure`, `TextArea`, `ThemeToggle`, `NavIcon`, `TypeIcon`, `TabSkeleton`, `NavigationStatus`, `AppNav`, `PrivacyLabel`, `BarTable`); feature code to `web/src/lib/features/{logbook,gear,explore,social,records}/` per the spec's tree (components with their `.ts`, `.spec.ts`, `.stories.ts`).
- Create: `web/src/lib/ui/boundary.spec.ts`, `web/src/lib/ui/stories.spec.ts`
- Modify: every import of a moved file.

**Interfaces:**
- Produces: import paths `#lib/ui/<Name>.svelte`, `#lib/features/<feature>/<file>`.

- [ ] **Step 1:** Write `boundary.spec.ts`: for every file under `src/lib/ui`, assert no import specifier contains `lib/features`, `lib/server`, `#lib/features` or `#lib/server`.
- [ ] **Step 2:** Write `stories.spec.ts`: every `*.svelte` in `src/lib/ui` has a sibling `*.stories.ts` unless listed in `const EXEMPT = ['NavigationStatus', 'TabSkeleton', 'AppNav']`.
- [ ] **Step 3:** Run `npx vitest run src/lib/ui`. Expected: FAIL (folders do not exist / stories missing).
- [ ] **Step 4:** Move files with `git mv`, update imports, add stories for `Notice`, `TextArea`, `ThemeToggle`, `NavIcon`.
- [ ] **Step 5:** Run `npm run check && npm run test:unit && npm run storybook:build`. Expected: PASS.
- [ ] **Step 6:** Run `scripts/verify.sh web e2e`. Expected: PASS.
- [ ] **Step 7:** Commit `refactor(web): shared UI in lib/ui, features in lib/features, with boundary and story checks`.

### Task 3: Tailwind 4 + Skeleton 5 with a theme from our tokens

**Files:**
- Modify: `web/package.json` (add pinned `tailwindcss`, `@tailwindcss/vite`, `@skeletonlabs/skeleton`, `@skeletonlabs/skeleton-svelte`), `web/vite.config.ts` (Tailwind plugin), `web/src/app.css` (imports at top), `web/sd.light.json`, `web/sd.dark.json`
- Create: `web/sd.skeleton.json` (or a second platform in the existing configs) emitting `web/src/lib/design/skeleton-theme.css`
- Modify: `web/src/lib/design/tokens.spec.ts`, `web/tests/layout.e2e.ts`, `web/tests/theme.e2e.ts`

**Interfaces:**
- Produces: `src/lib/design/skeleton-theme.css` defining one Skeleton theme `graphite` (`[data-theme='graphite']`, light values on `:root`, dark under the same selectors the app uses today: `prefers-color-scheme` plus the `data-theme` override from `ThemeToggle`).
- Produces: the mapping rule — Skeleton `primary` ← token `accent`, `surface` ramp ← `bg`/`surface`/`surface-soft`/`fg`, `success` ← `ok`, `error` ← `bad`, `warning` ← `warn`; base radius ← `radius`.

- [ ] **Step 1:** Extend `tokens.spec.ts`: the committed `skeleton-theme.css` equals a fresh build; contrast ≥ 4.5 for text on `primary`, `success`, `error`, `warning` fills in light and dark.
- [ ] **Step 2:** Add to `layout.e2e.ts`: a `.btn` keeps a drawn edge in forced colours. Add to `theme.e2e.ts`: a `.btn.preset-filled-primary` background differs between Light and Dark chosen with the header switch.
- [ ] **Step 3:** Run the unit spec. Expected: FAIL (no theme file).
- [ ] **Step 4:** Install, configure Vite, generate the theme, import Tailwind + Skeleton (only the parts used: base, theme, the `btn`/`card`/`input`/`badge`/`chip`/`table` styles) in `app.css`.
- [ ] **Step 5:** Run `npm run check && npm run test:unit && npm run build && npm run budget`. Expected: PASS within `cssMigration`.
- [ ] **Step 6:** Run `scripts/verify.sh web storybook e2e`. Expected: PASS.
- [ ] **Step 7:** Commit `feat(web): Tailwind 4 and Skeleton 5 with the graphite theme generated from tokens`.

### Task 4: Shell and primitives on Skeleton classes, Lucide icons

**Files:**
- Modify: `web/src/routes/+layout.svelte`, `web/src/lib/ui/AppNav.svelte`, `web/src/lib/ui/NavIcon.svelte`, `web/src/lib/ui/TypeIcon.svelte`, `web/src/lib/ui/Notice.svelte`, `web/src/app.css`
- Modify: `web/package.json` (pinned `@lucide/svelte`)

**Interfaces:**
- Consumes: the theme from Task 3.
- Produces: `.button` → `btn preset-filled-primary` (and `preset-tonal`/`preset-filled-error` for secondary/danger), `.card` → `card`, `.field input/select/textarea` → `input`/`select`/`textarea`; `NavIcon` and `TypeIcon` keep their props (`name` / `category`, `size`) and render a Lucide icon.

- [ ] **Step 1:** Run `scripts/verify.sh e2e` filtered to `layout`, `reflow`, `shell`, `theme`, `a11y`, `perf` to confirm green before changes.
- [ ] **Step 2:** Replace the shell and primitive styles; delete the corresponding `app.css` rules; swap icon paths for Lucide imports.
- [ ] **Step 3:** Run `npm run check && npm run test:unit && npm run build && npm run budget`. Expected: PASS; shell routes within budget.
- [ ] **Step 4:** Run `scripts/verify.sh web storybook e2e`. Expected: PASS.
- [ ] **Step 5:** Take screenshots of `/`, `/jumps`, `/jumps/new`, `/profile` at 390px in light and dark; attach to the PR for the owner's review (spec: owner screenshot review after step 2).
- [ ] **Step 6:** Commit `feat(web): shell, buttons, cards, fields and icons on Skeleton and Lucide`.

### Task 5: Superforms spike and generated Valibot schemas

**Files:**
- Modify: `web/openapi-ts.config.ts` (plugins `['@hey-api/typescript', 'valibot']`), `web/package.json` (pinned `sveltekit-superforms`, `valibot`)
- Generate: `web/src/lib/contracts/generated/valibot.gen.ts`
- Modify: the account settings form (`src/routes/(private)/profile/account/+page.server.ts`, `+page.svelte`) as the spike

**Interfaces:**
- Produces: request-body schemas named by the generator (e.g. `vAccountUpdate`), imported from `#lib/contracts/generated/valibot.gen.ts`.
- Produces: the form pattern every later form copies — `superValidate(request, valibot(schema))` in the action, `superForm(data.form)` in the page, errors rendered by `src/lib/ui/FormError.svelte` (`{ message?: string; id: string }`, `role="alert"`).
- Decision gate: if Superforms does not work with SvelteKit 3.4 / Svelte 5.57 (install, type check, or the spike's e2e fails for a library reason), record it in the PR and in the spec's Risks, keep `FormGuard`, and Tasks 6 use Valibot + plain form actions + `FormError` only.

- [ ] **Step 1:** Run `npm run contracts:generate`; Expected: `valibot.gen.ts` exists; `npm run check` passes.
- [ ] **Step 2:** Convert the spike form; keep its e2e (`account.e2e.ts`) unchanged.
- [ ] **Step 3:** Run `scripts/verify.sh web e2e` filtered to `account`. Expected: PASS.
- [ ] **Step 4:** Run `npm run budget`. Expected: `/profile` within budget (Superforms client only on that page).
- [ ] **Step 5:** Commit `feat(web): Superforms with schemas generated from the API contract (account form)`.

### Task 6: Forms, one feature per commit

**Files:** per feature, its `+page.server.ts` actions and `+page.svelte` forms: plans, places, gear, records (restore/import), social, review, then Add jump / edit jump (`JumpForm.svelte`, `lib/features/logbook/jump-form.ts`) last.
- Delete when their last user is gone: `src/lib/account-form.ts`, `src/lib/field-errors.ts`, `src/lib/ui/FormGuard.svelte` (if the Task 5 gate passed), `tests/form-guard.e2e.ts`.

**Interfaces:**
- Consumes: the Task 5 pattern and `FormError`.

- [ ] **Step 1 (per feature):** Run that feature's e2e file(s) green before changing.
- [ ] **Step 2:** Convert the forms to the Task 5 pattern; replace every `<p class="form-error" role="alert">` in the feature with `FormError`.
- [ ] **Step 3:** Run `npm run check && npm run test:unit` and the feature's e2e. Expected: PASS without editing assertions (selectors are roles and labels).
- [ ] **Step 4:** Commit `refactor(<feature>): forms on Superforms`.
- [ ] **Step 5 (Add jump, last):** the kept draft (`jump-draft.ts`) restores into Superforms' form store; retry keys stay hidden fields. Run `logging-reliability.e2e.ts`, `slow-signal.e2e.ts`, `currency.e2e.ts`, `logbook.e2e.ts`. Expected: PASS unchanged.
- [ ] **Step 6:** Remove no-JavaScript tests other than Add jump's (`-g "without JavaScript"` across `tests/`), each in a commit naming the test.
- [ ] **Step 7:** Run `scripts/verify.sh`. Expected: PASS; `npm run budget` within limits.

### Task 7: Pages on Tailwind classes; large pages split

**Files:**
- Per feature: route `+page.svelte` `<style>` blocks replaced with classes; repeated combinations (`.meta`, `.title`, `.pair`, `.actions`) become `src/lib/ui/Meta.svelte`, `PageTitle.svelte`, `FieldPair.svelte`, `Actions.svelte` (each with a story).
- Split: `routes/(private)/jumps/+page.svelte` into `lib/features/logbook/{UndoBanner,LogbookFilters,TotalsCard,MatchedPanel,JumpList}.svelte`; `routes/+page.svelte` and `routes/(private)/gear/[id]/+page.svelte` likewise into their feature folders.

- [ ] **Step 1 (per feature):** feature e2e green before.
- [ ] **Step 2:** Replace styles and split; page files keep loads and composition only.
- [ ] **Step 3:** `npm run check && npm run test:unit && npm run storybook:build` and the feature e2e. Expected: PASS.
- [ ] **Step 4:** Commit `refactor(<feature>): Tailwind classes, page split into feature components`.
- [ ] **Step 5:** After all features: `scripts/verify.sh`. Expected: PASS.

### Task 8: Widgets within budget

**Files:**
- `src/lib/features/logbook/LocationPicker.svelte`: Skeleton Combobox on top of the existing GET search form (no-JS path unchanged).
- Logbook pager: Skeleton Pagination `type="link"` with `getPageUrl` — only if `npm run budget` keeps `/jumps` within limit; otherwise keep links and note it in the PR.

- [ ] **Step 1:** Add to `logbook.e2e.ts`: typing two letters in the place search shows matching dropzones as options; choosing one opens Add jump at that place. Run; Expected: FAIL.
- [ ] **Step 2:** Implement the Combobox. Run the test; Expected: PASS. Run `slow-signal.e2e.ts`; Expected: PASS.
- [ ] **Step 3:** Try the pager; run `npm run budget`; keep or revert by the result.
- [ ] **Step 4:** `scripts/verify.sh`. Expected: PASS. Commit `feat(logbook): place search as a combobox`.

### Task 9: Clean-up and the final CSS limit

**Files:**
- Delete: `src/lib/ui/PasswordInput.svelte` and its story (if still present), unused `app.css` rules, unused components.
- Modify: `web/budget.json` (drop `cssMigration`), `web/scripts/budget.ts` (CSS limit = `css`), `web/src/lib/design/README.md`, `Foundations.mdx` (Skeleton theme, class roles, budgets).

- [ ] **Step 1:** Switch the budget to the final CSS limit; run `npm run build && npm run budget`. Expected: FAIL if over 20 KB — delete remaining dead CSS until PASS.
- [ ] **Step 2:** `scripts/verify.sh`. Expected: PASS.
- [ ] **Step 3:** Commit `chore(web): final CSS budget, dead styles and components removed, design docs updated`.
