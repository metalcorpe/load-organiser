<script lang="ts">
	import ThemeToggle from '#lib/ui/ThemeToggle.svelte';
	import '@fontsource/figtree/latin-400.css';
	import '@fontsource/figtree/latin-ext-400.css';
	import '@fontsource/figtree/latin-600.css';
	import '@fontsource/figtree/latin-ext-600.css';
	import '@fontsource/outfit/latin-600.css';
	import '@fontsource/outfit/latin-ext-600.css';
	import '@fontsource/outfit/latin-700.css';
	import '@fontsource/outfit/latin-ext-700.css';
	import '#lib/design/tokens-light.css';
	import '#lib/design/tokens-dark.css';
	// A theme chosen in Preferences (data-theme on <html>) outranks the system one.
	import '#lib/design/tokens-dark-forced.css';
	import '#lib/design/layout.css';
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import AppNav from '#lib/ui/AppNav.svelte';
	import NavigationStatus from '#lib/ui/NavigationStatus.svelte';
	import { onMount } from 'svelte';
	import { navigating, page } from '$app/state';
	import { focusReturnedError, guardOffline } from '#lib/forms/page-forms.ts';
	import { rememberChoices } from '#lib/forms/early-choices.ts';
	import { pageLayout, tabSwitch } from '#lib/navigation.ts';
	import TabSkeleton from '#lib/ui/TabSkeleton.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	// Before any page hydrates: selects chosen early get their choice back once mounted.
	const restoreChoices = rememberChoices();
	onMount(() => {
		restoreChoices();
		const unguard = guardOffline();
		focusReturnedError(page.form);
		// The app is interactive: tests wait for this before using a form.
		document.documentElement.dataset.hydrated = 'ready';
		return () => {
			unguard();
			delete document.documentElement.dataset.hydrated;
		};
	});
	// Sign in from the header returns to this page, except from the account pages themselves.
	const onAccountPage = $derived(
		['/sign-in', '/sign-out', '/auth/'].some((p) =>
			page.url.pathname.startsWith(p)
		)
	);
	// A page may name its own return path (an event page keeps a long board search that way).
	const signInHref = $derived(
		onAccountPage
			? '/sign-in'
			: `/sign-in?returnTo=${encodeURIComponent(
					typeof page.data.signInReturn === 'string'
						? page.data.signInReturn
						: page.url.pathname + page.url.search
				)}`
	);
	// The primary pages share the header's frame on large screens; every other page is one
	// narrow, centred column (navigation.ts, pageLayout).
	const layout = $derived(pageLayout(page.url.pathname, Boolean(page.error)));
	// A member switching tabs: main is busy and, after a short grace period, a skeleton stands
	// in for the page being left (instant tab feedback; AppNav moves the pill at once).
	const opening = $derived(
		data.viewer ? tabSwitch(page.url.pathname, navigating.to?.url.pathname) : undefined
	);
	// Two initials from a display name; from an email address only its first letter
	// ("firstuse-1794@…" is not "F1").
	const initials = $derived(
		data.viewer?.displayName
			? data.viewer.displayName
					.split(/\s+/)
					.filter(Boolean)
					.slice(0, 2)
					.map((part) => Array.from(part)[0]?.toUpperCase() ?? '')
					.join('')
			: (Array.from(data.viewer?.email ?? '')[0]?.toUpperCase() ?? '')
	);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<a class="skip-link" href="#main">Skip to content</a>
<NavigationStatus />

{#if data.demoData}
	<p class="demo-note">
		Local demo copy: events and dropzones here are unreviewed sample data.
	</p>
{/if}

<header class:guest={!data.viewer}>
	<a class="brand" href="/">Load Organiser</a>
	<span class="badge">Preview</span>
	<span class="account">
		<ThemeToggle theme={data.theme} />
		{#if data.viewer}
			<a class="me" href="/profile">
				<span class="avatar" aria-hidden="true">{initials}</span>
				<span class="visually-hidden">My account:</span>
				<span class="who" data-testid="current-account">{data.viewer.displayName ?? data.viewer.email}</span>
			</a>
		{:else}
			<!-- A full load: sign-in leaves for the provider (design 3.1). The first sign-in joins. -->
			<a href={signInHref} data-sveltekit-reload>Sign in</a>
			<a class="btn preset-tonal join" href={signInHref} data-sveltekit-reload>Join</a>
		{/if}
	</span>
</header>

<!-- The tab bar is the members' app; guests browse the public area (Explore) without it. -->
{#if data.viewer}<AppNav />{/if}

<main id="main" tabindex="-1" class={layout} class:opening={opening !== undefined} aria-busy={opening ? 'true' : undefined}>
	{#if opening}<div class="skeleton-slot"><TabSkeleton label={opening.label} /></div>{/if}
	<!-- A different account (or none) remounts the page: no component state carries over. -->
	{#key data.viewer?.accountId ?? 'anonymous'}
		{@render children()}
	{/key}
</main>

<footer class={layout} class:with-nav={Boolean(data.viewer)}>
	<a href="/privacy">Privacy and the beta</a>
	<a href="/status">Service status</a>
	<a href="/support">Support the beta</a>
</footer>

<style>
	.skip-link {
		position: absolute;
		left: 0.5rem;
		top: -3rem;
		z-index: 30;
		padding: 0.5rem 1rem;
		background: var(--surface);
		border-radius: 8px;
	}

	.skip-link:focus {
		top: 0.5rem;
	}

	.demo-note {
		margin: 0;
		padding: 0.4rem 1rem;
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--shadow-card);
		color: var(--muted);
		font-size: 0.9rem;
		text-align: center;
	}

	/* The layout rule (navigation.ts, pageLayout; widths in lib/design/layout.css). The header spans the
	   frame on every page. The primary pages fill the same frame, so their headings start at
	   the header's edge; every other page is one narrow column, centred. With very large text,
	   what does not fit beside the name of the app moves to a second row, not off the screen. */
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		max-width: var(--frame);
		margin: 0 auto;
		padding: 0.75rem 1rem;
	}

	/* A guest's Sign in and Join always show in full, so they move as a pair. A member's avatar
	   and name take the rest of the row, the name shortening to fit; they move to a row of their
	   own only when the avatar and the gap after it (2.75rem) no longer fit beside the name of
	   the app: very large text on a small phone. */
	header:not(.guest) .account {
		flex: 1 1 0;
		justify-content: flex-end;
		min-width: 2.75rem;
	}

	.brand {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		white-space: nowrap;
		color: var(--fg);
		font-weight: 750;
		text-decoration: none;
	}

	.account {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		/* With enlarged text on a narrow phone, Join wraps under the theme button and Sign in
		   rather than running past the screen edge. */
		gap: 0 0.75rem;
		margin-left: auto;
		min-width: 0;
	}

	/* An outlined button: the page's own main action keeps the filled orange. */
	.account .join {
		min-height: 44px;
		padding: 0.35rem 1rem;
	}

	.me {
		min-width: 0;
		gap: 0.5rem;
		color: var(--fg);
		text-decoration: none;
	}

	.avatar {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 999px;
		background: var(--brand);
		color: var(--brand-fg);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 0.85rem;
	}

	.who {
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--muted);
		font-size: 0.9rem;
	}

	.account a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		white-space: nowrap;
	}

	/* Only a member's name may be shortened; Sign in and Join always show in full. */
	.me {
		min-width: 0;
		max-width: 14rem;
	}

	/* The smallest phones need the room for Sign in and Join. */
	@media (max-width: 22.5rem) {
		.badge {
			display: none;
		}
	}

	.badge {
		flex: none;
		white-space: nowrap;
		border-radius: 5px;
		background: var(--accent-soft);
		color: var(--fg);
		padding: 2px 7px;
		font-size: 0.75rem;
		font-weight: 700;
	}

	/* Same box and padding as the header, so a frame page's content edge is the header's. */
	main {
		max-width: var(--narrow);
		margin: 0 auto;
		padding: 0.5rem 1rem 1rem;
	}

	main.frame,
	footer.frame {
		max-width: var(--frame);
	}

	main:focus {
		outline: none;
	}

	/* Quiet links: muted and smaller than the page's own, still underlined. */
	footer {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
		max-width: var(--narrow);
		margin: 1rem auto 0;
		padding: 0.25rem 1rem 2rem;
		/* A rule along the content edge, not the padding. */
		background: linear-gradient(var(--border), var(--border)) 1rem 0 / calc(100% - 2rem) 1px no-repeat;
		font-size: 0.9rem;
	}

	footer a {
		color: var(--muted);
	}

	footer a:hover {
		color: var(--fg);
	}

	/* Room for the members' fixed tab bar on phones. */
	footer.with-nav {
		padding-bottom: calc(var(--nav-clearance) + 1.5rem);
	}

	footer a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}

	@media (min-width: 48rem) {
		footer.with-nav {
			padding-bottom: 2rem;
		}
	}

	/* Instant tab feedback: the skeleton lies over the page being left, both invisible for the
	   first 150ms so a quick switch shows only the moving pill. The old page keeps its space
	   (visibility, not display), so nothing jumps when the new one arrives. */
	main {
		position: relative;
	}

	/* Room for the skeleton when the page being left is short. */
	main.opening {
		min-height: 26rem;
	}

	.skeleton-slot {
		position: absolute;
		inset: 0 0 auto;
		padding: inherit;
		opacity: 0;
		animation: tab-show 0s 150ms forwards;
	}

	main.opening > :global(:not(.skeleton-slot)) {
		animation: tab-hide 0s 150ms forwards;
	}

	@keyframes tab-show {
		to {
			opacity: 1;
		}
	}

	@keyframes tab-hide {
		to {
			visibility: hidden;
		}
	}
</style>
