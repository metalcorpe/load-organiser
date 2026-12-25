<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import DecideReport from './DecideReport.svelte';
	import ModerateProfile from './ModerateProfile.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { DECISIONS, REPORT_REASONS, disciplineLabel, socialMessage } from '#lib/features/social/social.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const day = (instant: string) => formatDay(instant.slice(0, 10));
	const text = (value: unknown) =>
		(typeof value === 'string' && value) || (typeof value === 'number' && String(value)) || '–';
	const reported = (snapshot: Record<string, unknown>) =>
		(snapshot.post && typeof snapshot.post === 'object' ? snapshot.post : {}) as Record<string, unknown>;
	const decisions = (isPost: boolean) =>
		Object.entries(DECISIONS).filter(([value]) => isPost || value !== 'remove_post');
</script>

<svelte:head>
	<title>Reports · Reviewer tools · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/review">Reviewer tools</a></p>
<h1>Reports</h1>
<p class="lede">
	Reports about profiles and shared jumps, separate from listing corrections. You see what was
	reported and the report, never anyone's logbook or gear. The reported person is not told who
	reported them.
</p>
<nav class="tabs" aria-label="Reports">
	<a href="/review/social" aria-current={data.status === 'open' && !data.paged ? 'page' : undefined}
		>Open{data.reports.ok ? ` (${data.reports.open})` : ''}</a
	>
	<a href="/review/social?status=closed" aria-current={data.status === 'closed' && !data.paged ? 'page' : undefined}
		>Decided</a
	>
</nav>
{#if data.reports.ok && data.reports.items.length > 0}
	<p class="hint">
		{data.status === 'open'
			? 'Oldest first: the report waiting longest is at the top.'
			: 'Newest first.'}
	</p>
{/if}

{#if !data.reports.ok}
	<FormError id="form-error-1" message={socialMessage(data.reports.reason)} />
{:else if data.reports.items.length === 0}
	<p class="hint">
		{data.paged
			? 'No more reports.'
			: data.status === 'open'
				? 'No open reports.'
				: 'No decided reports yet.'}
	</p>
{:else}
	<ul class="results rows" aria-label="Reports">
		{#each data.reports.items as report (report.id)}
			<li>
				<span class="title wrap-anywhere"
					>{report.post_id ? 'Shared jump by ' : ''}@{report.target.handle} · {report.target.display_name}</span
				>
				<span class="meta">
					{REPORT_REASONS[report.reason] ?? report.reason} · reported {day(report.created_at)}
					by {report.reporter ? `@${report.reporter.handle}` : 'an account without a profile'}
				</span>
				{#if report.note}<span class="meta">“{report.note}”</span>{/if}
				{#if report.post_id}
					{@const post = reported(report.snapshot)}
					<span class="meta">
						As reported: jumped {text(post.jumped_on)}; type: {text(post.jump_type)}; dropzone:
						{text(post.venue)}; exit altitude: {text(post.exit_altitude)}
						{post.altitude_unit ? text(post.altitude_unit) : ''}; freefall: {text(post.freefall_seconds)};
						audience: {text(post.audience)}
					</span>
					<span class="meta">Caption: {text(post.caption)}; link: {text(post.link)}</span>
					<span class="meta">
						Now: post {report.post_live ? 'published' : 'no longer published'}; profile
						{report.target_hidden ? 'hidden' : 'visible'}{report.target_publishing_restricted ? ', publishing restricted' : ''}
					</span>
				{:else}
					<span class="meta">
						As reported: {text(report.snapshot.display_name)}; bio: {text(report.snapshot.bio)}; disciplines:
						{Array.isArray(report.snapshot.disciplines) && report.snapshot.disciplines.length
							? report.snapshot.disciplines.map((d) => disciplineLabel(String(d))).join(', ')
							: '–'}
					</span>
					<span class="meta">
						Now: {report.target_hidden ? 'hidden' : 'visible'}{report.target_publishing_restricted ? ', publishing restricted' : ''}
					</span>
				{/if}

				{#if report.status === 'open'}
					<DecideReport reportId={report.id} decisions={decisions(report.post_id !== null && report.post_id !== undefined)} />
				{:else}
					<span class="meta">
						Decided {report.decided_at ? day(report.decided_at) : ''}: {DECISIONS[report.decision ?? ''] ?? report.decision}{report.decision_reason
							? ` (${report.decision_reason})`
							: ''}
					</span>
					{#if report.target_hidden || report.target_publishing_restricted}
						<ModerateProfile
							reportId={report.id}
							handle={report.target.handle}
							hidden={report.target_hidden}
							restricted={report.target_publishing_restricted}
						/>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
	{#if data.reports.next}
		<p class="more">
			<a href="/review/social?{data.status === 'closed' ? 'status=closed&' : ''}cursor={data.reports.next}"
				>{data.status === 'open' ? 'Next reports (newer)' : 'Next reports (older)'}</a
			>
		</p>
	{/if}
{/if}
{#if data.paged}
	<p><a href="/review/social{data.status === 'closed' ? '?status=closed' : ''}">Back to the first page</a></p>
{/if}

<style>
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.25rem;
		margin: 0.75rem 0 1rem;
	}

	.tabs a,
	.more a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
	}

	.tabs a[aria-current='page'] {
		color: var(--fg);
		text-decoration: none;
	}
</style>

