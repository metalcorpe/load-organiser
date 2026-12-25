# Design tokens

Colours, fonts and sizes for design **H** (graphite, light and dark), chosen by the owner on 2026-11-25
(it replaced E/G of 2026-11-11; the approved mockup is `docs/product/mockups/graphite-look.html`).

- Source: `tokens/shared.json`, `tokens/light.json`, `tokens/dark.json`, in the W3C Design Tokens
  Community Group format (`$value`, `$type`, `$description`).
- Build: `npm run tokens:build` runs Style Dictionary (`sd.light.json`, `sd.dark.json`,
  `sd.skeleton.mjs` in `web/`) and writes `tokens-light.css` (`:root` and
  `:root[data-theme="light"]`), `tokens-dark.css` (`:root` inside
  `@media (prefers-color-scheme: dark)`), `tokens-dark-forced.css` (`:root[data-theme="dark"]`)
  and `skeleton-theme.css`. All are committed. Never edit them or put token values in `app.css`.
- Layout widths (`--frame`, `--narrow`, `--measure`) are in `layout.css`, not tokens.
- Checks (`tokens.spec.ts`, part of `npm run test:unit`):
  - the committed CSS equals a fresh Style Dictionary build;
  - every text and icon colour pair meets WCAG 2.1 contrast (4.5:1 text, 3:1 large numbers and
    icons), computed with colorjs.io.

Rules the tokens carry:

- `brand` (graphite): one pop card or header per screen.
- `accent` (orange): actions (main buttons, links). `highlight`: key numbers on `brand`.
- `nav-bg`, `nav-pill`, `nav-pill-fg`: the tab bar and its current-tab pill (opaque values; the
  bar is see-through only where `backdrop-filter` works).
- `shadow-card`: card elevation. Cards and chips keep a transparent 1px border instead of a
  visible one, so forced colours still draw their edge.
- Form fields use `field` and `field-border`; the border keeps 3:1 against the field, cards and
  page in both themes (WCAG 1.4.11). `border` is for row dividers, table rules and form groups, not card edges.
- Listing types (`boogie`, `camp`, `course`, `event`): a `bg` tint for the date tile and an `fg`
  colour for the tag, always with the type's icon (`TypeIcon`), never colour alone.

## Storybook (local only)

- `npm run storybook` serves it at <http://127.0.0.1:6006>; `npm run storybook:build` writes a static
  copy to `storybook-static/` (git-ignored). `scripts/verify.sh` runs the build so a broken story
  fails the web stage.
- Stories live next to their components (`*.stories.ts`, CSF with `@storybook/sveltekit`); shared
  fixtures in `src/lib/stories/fixtures.ts`. `Design/Foundations` (`Foundations.mdx`) shows every
  token from the JSON files with the rules above.
- The toolbar's theme switch sets `data-theme` on the page; the `[data-theme]` selectors in the
  token files serve it. The app loads them too: it follows the system setting unless someone
  picks Light or Dark with the header's theme button (`ThemeToggle`, guests and members alike;
  `src/lib/theme.ts`), a cookie on that device that `hooks.server.ts` renders into
  `<html data-theme>`.
- Add a story with every new or restyled component.

## Skeleton theme

Skeleton 5 reads its colours from `--color-<name>-<shade>` variables. `sd.skeleton.mjs` builds
them from our tokens into `skeleton-theme.css`, so the tokens stay the only source:

- `primary` from `accent`, `success` from `ok.fg`, `warning` from `warn.fg`, `error` from `bad.fg`.
  Shade 500 is the token; the other shades are mixed towards white or black in OKLCH.
- `surface` 50-950 from `bg`, `surface`, `surface-soft`, `border`, `muted` and `fg`, so that
  `surface-100-900` is the card in both themes.
- `radius-base` and `radius-container` from `radius`.

`app.css` maps the tokens to Tailwind names in `@theme inline` (`text-muted`, `bg-surface`,
`rounded-card`, `wide:`), so a utility follows light, dark, forced colours and print.

## Tailwind: `source(none)` and `@source`

Tailwind does not scan the whole project (`source(none)` on the utilities import in `app.css`).
The app has its own `.card`, `.badge`, `.chip` and table rules that share names with Skeleton's,
and many words in code (`hidden`, `filter`, `container`) are also utility names. Scanning
everything would restyle those rules and ship unused CSS.

- A folder that uses utility classes is listed with `@source "./path"` in `app.css`. Add a line
  when you add utility classes in a folder that is not listed; otherwise the classes do nothing.
- A class built at runtime (not written out in a file) goes in `@source inline("...")`.
- `@source not inline("...")` lists names that must never be generated: Skeleton classes the app
  overrides, and plain words the scanned files use. A name in that list cannot be used with
  `@apply`; take it off the list first.

## Unused custom properties

The build drops custom properties that `app.css` declares and never reads itself
(`postcss-prune-var` in `vite.config.ts`). That includes everything `app.css` imports: Tailwind's
theme, Skeleton and `skeleton-theme.css`, so most Skeleton shades go. Files compiled on their
own are not pruned: component `<style>` blocks, the token files, `layout.css`, and stylesheets
imported from elsewhere (Leaflet). So a variable that only a component, an inline `style` or a
script reads must be declared outside `app.css`, for example in `layout.css` or the tokens
(`--narrow` moved to `layout.css` for this reason). `npm run budget` fails and names any
`var(--x)` in `src` or the built CSS that the built CSS does not define.

## Forms

- Superforms (`sveltekit-superforms`) with a Valibot schema. Every form works without JavaScript:
  it is a plain post, and Superforms enhances it.
- Field rules come from the generated API contract: `contractRule(schema, 'field')`
  (`src/lib/forms/contract-rule.ts`) returns the contract's rule without its optional wrapper.
- A field component takes its value as a `$bindable()` prop, so the page binds it to the form
  store (`bind:value={$form.notes}`), or the field starts from `initial` and keeps its own text
  (`TextArea`).
- The form's message goes in `FormError` (`role="alert"`), one slot per form, for schema errors
  and server errors alike.
- Choices made before hydration: Svelte keeps typed text, but would reset selects, checkboxes and
  radios bound to a store. The root layout calls `rememberChoices()`
  (`src/lib/forms/early-choices.ts`) to put them back.

## Weight budgets

`budget.json` sets the limits, gzip level 9: first-load JavaScript per listed route, and `css`
(20480 B) for all stylesheets joined and compressed together, Leaflet's included.

- Run `npm run build && npm run budget` in `web/`. It prints a table and exits 1 when a limit is
  exceeded. `scripts/verify.sh` runs it in the web stage.
- Do not raise a limit to make a change fit. Find the bytes: unused classes (check the `@source`
  lists), duplicated rules, arbitrary values that a scale step would cover.

Headroom, measured 2026-12-25: CSS 19,935 of 20,480 B gzip; `/` JS 63,473 of 63,689. Re-measure
with `npm run build && npm run budget`.

Where bytes can still come from:

- Snap arbitrary values that are off the scale to a token or a scale step: `min-h-[44px]` to
  `min-h-11`, `shadow-[var(--shadow-card)]` to a shadow-card token, `my-[0.35rem]` to a step.
- Stop `.field` from `@apply`-ing Skeleton's `input`, `select` and `textarea`.
- Leaflet's CSS (about 6.5 KB) counts in the CSS total.

Two traps with `@source` in `src/app.css`:

- Every new folder of `.svelte` files that uses utilities needs its own `@source` line, or its
  classes are silently dropped.
- A name in the `@source not inline` list (for example `hidden`) produces no class, even when the
  markup uses it.

## Utilities and scoped styles

Utilities live in the `utilities` layer; a component's `<style>` block is unlayered, so a scoped
rule beats a utility on the same property whatever the order. Do not put utilities on an element
that a scoped rule styles (by its class or its tag): the scoped rule wins. Style it in one place,
either in the scoped block or with utilities. Component styles are not wrapped in layers.
