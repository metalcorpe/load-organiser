<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import DestinationList, { type DestinationGroup } from '#lib/features/explore/DestinationList.svelte';
	import { LICENCE_LABEL, isLicence } from '#lib/currency.ts';
	import { visibilitySummary } from '#lib/features/social/social.ts';
	import { formatWeight } from '#lib/features/gear/wing-loading.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const account = $derived(data.account);
	// The account's name, else the public profile's; without either, the email alone, once.
	const named = $derived(account.displayName ?? (data.profile ? data.profile.displayName : null));
	const name = $derived(named ?? account.email);
	const initials = $derived(
		name
			.split(/[\s@._-]+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0]!.toUpperCase())
			.join('')
	);

	const n = (count: number, one: string, many: string) =>
		`${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;
	const plansSummary = $derived(
		data.plans === null || data.saved === null
			? 'Visit plans and events you saved'
			: `${n(data.plans, 'plan', 'plans')} · ${n(data.saved, 'saved event', 'saved events')}`
	);
	// "None" alone reads as nothing loaded; on its own row it says what it is.
	const licenceSummary = $derived(
		data.licence === null
			? 'Could not be loaded'
			: data.licence === 'none' || !isLicence(data.licence)
				? 'No licence'
				: LICENCE_LABEL[data.licence]
	);
	const weight = $derived(data.exitWeight?.exit_weight ?? null);
	const weightSummary = $derived(
		data.exitWeight === null ? 'Could not be loaded' : weight ? formatWeight(weight.grams, weight.unit) : 'Not set'
	);
	const profileSummary = $derived(
		data.profile === undefined
			? 'How others find you'
			: data.profile === null
				? 'Not set up: needed to follow people'
				: `@${data.profile.handle} · ${visibilitySummary(data.profile.visibility)}`
	);

	const groups = $derived<DestinationGroup[]>([
		{
			id: 'plans',
			heading: 'Plans and gear',
			items: [
				{ href: '/plans', label: 'Plans and saved events', summary: plansSummary },
				{ href: '/gear', label: 'Gear', summary: 'Containers, canopies, AADs and service dates' }
			]
		},
		{
			id: 'preferences',
			heading: 'Profile and jump preferences',
			items: [
				// The old anchors of these settings on this page (#licence-heading, #weight-heading)
				// land on these rows, and with scripts on go on to the form (below).
				{
					href: '/profile/preferences#licence-heading',
					id: 'licence-heading',
					label: 'Licence',
					summary: licenceSummary,
					verb: 'Edit'
				},
				{
					href: '/profile/preferences#weight-heading',
					id: 'weight-heading',
					label: 'Exit weight',
					summary: weightSummary,
					verb: 'Edit'
				},
				{ href: '/profile/public', label: 'Public profile', summary: profileSummary, verb: 'Edit' }
			]
		},
		{
			id: 'account',
			heading: 'Account',
			items: [
				{
					href: '/profile/account',
					label: 'Account and security',
					summary: 'How you sign in, signing out everywhere, deleting your account'
				}
			]
		},
		{
			id: 'data',
			heading: 'Your data',
			items: [
				{ href: '/records/import', label: 'Import a logbook', summary: 'From a spreadsheet (CSV)' },
				{
					href: '/profile/data',
					label: 'Export, spreadsheet and print',
					summary: 'A file to restore, a CSV and a printable logbook'
				}
			]
		},
		{
			id: 'more',
			heading: 'More',
			quiet: true,
			items: [
				{ href: '/places', label: 'Private places' },
				{ href: '/submit', label: 'Suggestions and reports' },
				{ href: '/submit?kind=feedback', label: 'Send feedback' },
				{ href: '/privacy', label: 'Privacy and the beta' }
			]
		},
		// Reviewers only, last and apart from everyone's own things and settings.
		...(data.viewer?.reviewer
			? [
					{
						id: 'reviewer',
						heading: 'Reviewer tools',
						items: [
							{
								href: '/review',
								label: 'Open reviewer tools',
								summary: 'Listings, dropzones, organizers, suggestions and reports'
							}
						]
					}
				]
			: [])
	]);

	// Links from before the settings had their own page point at their anchors here: go on to
	// the form itself, on arrival or when only the hash changes (already on Me). Without
	// scripts the anchor is the setting's row, one tap from it.
	$effect(() => {
		const hash = page.url.hash;
		if (hash === '#licence-heading' || hash === '#weight-heading') {
			void goto(`/profile/preferences${hash}`, { replaceState: true });
		}
	});
</script>

<svelte:head>
	<title>Me · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Me</h1>

<section class="mb-6 mt-1 flex flex-wrap items-center gap-x-4 gap-y-3" aria-label="Your account">
	<span class="inline-grid size-12 flex-none place-items-center rounded-full bg-brand font-heading font-semibold text-brand-fg" aria-hidden="true">{initials}</span>
	<div class="min-w-0 flex-[1_1_12rem]">
		<p class="wrap-anywhere m-0 text-[1.1rem] font-bold" data-testid={named ? undefined : 'account-email'}>{name}</p>
		<p class="m-0 flex flex-wrap gap-x-3 text-[0.9rem] text-muted">
			{#if named}<span class="wrap-anywhere" data-testid="account-email">{account.email}</span>{/if}
		</p>
	</div>
	<form method="POST" action="/sign-out" class="m-0">
		<button class="btn preset-tonal" type="submit">Sign out</button>
	</form>
</section>

<nav class="mt-4" aria-label="Your things and settings">
	<DestinationList {groups} />
</nav>
