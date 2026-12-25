<script lang="ts">
	import { page } from '$app/state';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { REPORT_ORDER, blockForm, reportForm } from '#lib/features/social/social-forms.ts';
	import { firstFieldError } from '#lib/forms/first-error.ts';
	import JumpCard from '#lib/features/logbook/JumpCard.svelte';
	import { countryName } from '#lib/countries.ts';
	import { REPORT_REASONS, disciplineLabel, socialMessage } from '#lib/features/social/social.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const p = $derived(data.person);
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? socialMessage(form.error) : undefined;
	// Block and report: one schema each for the action and the page; without script they are
	// plain posts. superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const block = superForm(data.blockForm, { validators: valibotClient(blockForm), onUpdated: ({ form }) => focusRefused('block-error', form) });
	const { form: blockData, errors: blockErrors, message: blockMessage, enhance: blockEnhance } = block;
	const blockError = $derived(socialMessage($blockMessage ?? firstFieldError($blockErrors, ['confirm'])));
	// svelte-ignore state_referenced_locally
	const report = superForm(data.reportForm, { validators: valibotClient(reportForm), onUpdated: ({ form }) => focusRefused('report-error', form) });
	const { form: reportData, errors: reportErrors, message: reportMessage, enhance: reportEnhance } = report;
	const reportError = $derived(
		socialMessage($reportMessage && $reportMessage !== 'reported' ? $reportMessage : firstFieldError($reportErrors, REPORT_ORDER))
	);
	// Back to this address after signing in or joining, invite code included.
	const here = $derived(encodeURIComponent(page.url.pathname + page.url.search));
	const signIn = $derived(`/sign-in?returnTo=${here}`);
	// Forms post to an address that keeps the invite code, so the page answers again after.
	const action = (name: string) =>
		data.invite ? `?invite=${encodeURIComponent(data.invite)}&/${name}` : `?/${name}`;
</script>

<svelte:head>
	<title>{p ? `${p.display_name} (@${p.handle})` : 'Profile'} · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if !p}
	<!-- An invite link opened signed out. Nothing here says whether the profile exists. -->
	<h1>Sign in to see this profile</h1>
	<div class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] join">
		<p>
			If someone sent you this link, their profile opens for signed-in members, who can ask to
			follow them. Your logbook stays private unless you share a jump.
		</p>
		<p class="actions">
			<a class="btn preset-filled-primary-500" href={signIn} data-sveltekit-reload>Sign in</a>
			<a class="btn preset-tonal" href={signIn} data-sveltekit-reload>Join</a>
		</p>
	</div>
{:else}
<h1>{p.display_name}</h1>
<p class="lede wrap-anywhere">@{p.handle}</p>

<!-- Following sits beside the name, before anything they shared. -->
{#if p.is_self}
	<p role="status">This is your profile as others see it. <a href="/profile/public">Edit</a></p>
{:else if !data.signedIn}
	<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] join" aria-labelledby="join-heading">
		<h2 id="join-heading">Follow {p.display_name}</h2>
		<p>
			Follow to see the jumps they share with followers. Your logbook stays private unless you
			share a jump.
		</p>
		<p class="actions">
			<a class="btn preset-filled-primary-500" href={signIn} data-sveltekit-reload>Join to follow</a>
			<a class="btn preset-tonal" href={signIn} data-sveltekit-reload>Sign in</a>
		</p>
	</section>
{:else if !data.hasProfile}
	<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] join" aria-labelledby="join-heading">
		<h2 id="join-heading">Follow {p.display_name}</h2>
		<p>
			To follow someone you need a public profile: it is what they see before they approve you.
			It shows only what you enter.
		</p>
		<p class="actions">
			<a class="btn preset-filled-primary-500" href="/profile/public?returnTo={here}">Create your profile</a>
		</p>
	</section>
{:else}
	<section class="follow" aria-label="Follow">
		{#if p.follows_you === 'following'}<p class="meta">Follows you.</p>{/if}
		{#if p.follows_you === 'requested'}
			<p class="meta">Asked to follow you. <a href="/people">Review requests</a></p>
		{/if}
		<!-- Follow and unfollow are one-button posts with no fields: plain form actions. -->
		<FormError id="follow-error" message={errorFor('follow')} />
		{#if p.follow_state === 'none'}
			<form method="POST" action={action('follow')} class="form">
				<div class="form-actions">
					<button class="btn preset-filled-primary-500" type="submit" disabled={!data.emailVerified}>Ask to follow</button>
				</div>
				<p class="hint">
					They see your handle and display name and decide. If they approve, you can see what they
					share with followers, including posts they shared before.
				</p>
			</form>
		{:else}
			<form method="POST" action={action('unfollow')} class="form row">
				<p role="status">{p.follow_state === 'requested' ? 'Requested; waiting for approval.' : 'Following.'}</p>
				<button class="btn preset-tonal" type="submit" disabled={!data.emailVerified}>
					{p.follow_state === 'requested' ? 'Cancel request' : 'Unfollow'}
				</button>
			</form>
		{/if}
	</section>
{/if}

{#if p.bio}<p class="bio">{p.bio}</p>{/if}
<dl class="facts">
	{#if p.disciplines.length > 0}
		<dt>Disciplines</dt>
		<dd>{p.disciplines.map(disciplineLabel).join(', ')}</dd>
	{/if}
	{#if p.home_venue}
		<dt>Home dropzone</dt>
		<dd>
			<a href="/dz/{p.home_venue.id}">{p.home_venue.name}</a>, {countryName(p.home_venue.country)}
		</dd>
	{/if}
</dl>
<p class="hint">
	{p.is_self
		? 'Written by you. Your logbook and gear stay private.'
		: `Written by ${p.display_name}. Their logbook and gear stay private.`}
</p>

<section aria-labelledby="posts-heading">
	<h2 id="posts-heading">Shared jumps</h2>
	{#if data.posts === null}
		<p class="hint">Shared jumps are unavailable right now.</p>
	{:else if data.posts.items.length === 0}
		<p class="hint">{data.older ? 'No older shared jumps.' : 'Nothing shared that you can see.'}</p>
	{:else}
		<p class="hint">Newest shared first.</p>
		<ul class="results" aria-label="Shared jumps">
			{#each data.posts.items as post (post.id)}
				<li><JumpCard {post} author={false} /></li>
			{/each}
		</ul>
	{/if}
	{#if data.posts?.next_before}
		<p>
			<a href="/people/{p.handle}?before={data.posts.next_before}{data.invite ? `&invite=${encodeURIComponent(data.invite)}` : ''}"
				>Older shared jumps</a
			>
		</p>
	{/if}
</section>

{#if data.signedIn && data.hasProfile && !p.is_self}
	<section aria-labelledby="safety-heading">
		<h2 id="safety-heading">Block or report</h2>
		<form method="POST" action={action('block')} class="form" novalidate use:blockEnhance>
			<FormError id="block-error" message={blockError} />
			<label class="choice"><input type="checkbox" name="confirm" bind:checked={$blockData.confirm} aria-describedby={blockError ? 'block-error' : undefined} /> Block @{p.handle}</label>
			<p class="hint">
				Removes follows both ways. While signed in, neither of you can see or find the other's
				profile or posts. Anything shared publicly stays visible to people who are not signed in.
				They are not told.
			</p>
			<div class="form-actions">
				<button class="btn preset-filled-error-500" type="submit" disabled={!data.emailVerified}>Block</button>
			</div>
		</form>

		<form method="POST" action={action('report')} class="form" novalidate use:reportEnhance>
			{#if $reportMessage === 'reported'}
				<p role="status" class="ok">
					Report received. A reviewer will look at it. The person is not told who reported them.
				</p>
			{/if}
			<FormError id="report-error" message={reportError} />
			<div class="field">
				<label for="reason">Report this profile</label>
				<select id="reason" name="reason" bind:value={$reportData.reason} aria-describedby={reportError ? 'report-error' : undefined}>
					<option value="">Choose a reason…</option>
					{#each Object.entries(REPORT_REASONS) as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="note">What is wrong (optional)</label>
				<textarea id="note" name="note" rows="2" maxlength="1000" bind:value={$reportData.note}></textarea>
			</div>
			<div class="form-actions">
				<button class="btn preset-tonal" type="submit" disabled={!data.emailVerified}>Send report</button>
			</div>
		</form>
	</section>
{/if}
{/if}

<style>
	.join .actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-bottom: 0;
	}

	.bio {
		white-space: pre-line;
	}

	.follow {
		margin-block-end: 1rem;
	}

	.follow .row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		align-items: center;
	}

	.follow .row p {
		margin: 0;
	}
</style>
