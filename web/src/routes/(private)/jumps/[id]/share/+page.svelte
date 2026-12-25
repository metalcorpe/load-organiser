<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import Notice from '#lib/ui/Notice.svelte';
	import { audienceForm, unpublishForm } from '#lib/features/social/social-forms.ts';
	import { firstFieldError } from '#lib/forms/first-error.ts';
	import TextArea from '#lib/ui/TextArea.svelte';
	import { page } from '$app/state';
	import JumpCard from '#lib/features/logbook/JumpCard.svelte';
	import type { PostOut } from '#lib/contracts/index.ts';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import {
		AUDIENCE_HINT,
		AUDIENCE_LABEL,
		SHARE_PARTS,
		postMessage,
		shareBlock,
		shareStart,
		shareable
	} from '#lib/features/social/posts.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const s = $derived(data.sharing);
	const jump = $derived(s.jump);
	const profile = $derived(s.profile);
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? postMessage(form.error) : undefined;

	// Audience and unpublish: one schema each for the action and the page; without script they
	// are plain posts. superForm reads its initial data once, by design; it tracks updates itself.
	// svelte-ignore state_referenced_locally
	const audience = superForm(data.audienceForm, { validators: valibotClient(audienceForm), resetForm: false, onUpdated: ({ form }) => focusRefused('audience-error', form) });
	const { form: audienceData, errors: audienceErrors, message: audienceMessage, enhance: audienceEnhance } = audience;
	const audienceError = $derived(postMessage($audienceMessage ?? firstFieldError($audienceErrors, ['audience'])));
	// svelte-ignore state_referenced_locally
	const unpublish = superForm(data.unpublishForm, { validators: valibotClient(unpublishForm), onUpdated: ({ form }) => focusRefused('unpublish-error', form) });
	const { form: unpublishData, errors: unpublishErrors, message: unpublishMessage, enhance: unpublishEnhance } = unpublish;
	const unpublishError = $derived(postMessage($unpublishMessage ?? firstFieldError($unpublishErrors, ['confirm'])));
	// The values of an earlier submit (a preview or a refused publish), else the remembered
	// audience and parts of the latest share, limited to what this jump has.
	const chosen = $derived(
		form && 'chosen' in form && form.chosen ? form.chosen : shareStart(s)
	);
	// The version loaded with this page: the preview shows it and Publish sends it.
	const based = $derived(jump.version);
	const available = $derived(shareable(jump));
	const blocked = $derived(shareBlock(s));
	const refused = $derived(errorFor('share'));
	const partsText = (parts: readonly string[]) =>
		SHARE_PARTS.filter((p) => parts.includes(p.value))
			.map((p) => p.label.toLowerCase())
			.join(', ') || 'the date only';
	// The page opens on this preview: exactly what Publish sends.
	const preview: PostOut | null = $derived(
		profile
			? {
					id: '00000000-0000-0000-0000-000000000000',
					author: { handle: profile.handle, display_name: profile.handle },
					jumped_on: jump.jumped_on,
					jump_type: chosen.shares.includes('type') ? jump.jump_type : null,
					venue: chosen.shares.includes('venue') ? jump.listed_venue : null,
					exit_altitude: chosen.shares.includes('altitude') ? jump.exit_altitude : null,
					freefall_seconds: chosen.shares.includes('freefall') ? jump.freefall_seconds : null,
					caption: chosen.caption.trim() || null,
					link: chosen.link || null,
					published_at: new Date().toISOString(),
					audience: chosen.audience === 'public' ? 'public' : 'followers',
					is_owner: true
				}
			: null
	);
</script>

<svelte:head>
	<title>Share jump on {formatDay(jump.jumped_on)} · Logbook · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/jumps/{jump.id}">Jump on {formatDay(jump.jumped_on)}</a></p>
<h1>Share this jump</h1>
<p class="lede">
	Your logbook stays private. A post shares only the values you choose below, copied from the jump
	as it is now. It does not add a jump or change your totals.
</p>

{#if page.url.searchParams.get('published')}<p role="status" class="ok">Published.</p>{/if}
{#if page.url.searchParams.get('changed')}<p role="status" class="ok">Audience changed.</p>{/if}
{#if page.url.searchParams.get('unpublished')}
	<p role="status" class="ok">Unpublished. The jump stays in your logbook.</p>
{/if}

{#if s.post}
	<h2>Published</h2>
	<JumpCard post={s.post} author={false} />
	<p class="hint">
		If you edit the date{s.post.jump_type ? ', type' : ''}{s.post.venue ? ', dropzone' : ''}{s.post
			.exit_altitude
			? ', exit altitude'
			: ''}{s.post.freefall_seconds !== null ? ', freefall time' : ''} of this jump, the post is withdrawn
		first; you can publish again from a new preview. Other edits leave it as it is.
	</p>

	<h3>Who can see it</h3>
	<form method="POST" action="?/audience" class="form" novalidate use:audienceEnhance>
		<FormError id="audience-error" message={audienceError} />
		<input type="hidden" name="post" value={s.post.id} />
		<input type="hidden" name="version" value={s.post.version} />
		<fieldset>
			<legend>Audience</legend>
			{#each Object.entries(AUDIENCE_LABEL) as [value, label] (value)}
				<label class="choice">
					<input type="radio" name="audience" {value} bind:group={$audienceData.audience} aria-describedby={audienceError ? `audience-error audience-${value}` : `audience-${value}`} />
					{label}
				</label>
				<p class="hint level" id="audience-{value}">{AUDIENCE_HINT[value]}</p>
			{/each}
		</fieldset>
		<div class="form-actions">
			<button class="btn preset-tonal" type="submit" disabled={!data.emailVerified}>
				Change audience
			</button>
		</div>
	</form>

	<h3>Unpublish</h3>
	<form method="POST" action="?/unpublish" class="form" novalidate use:unpublishEnhance>
		<FormError id="unpublish-error" message={unpublishError} />
		<input type="hidden" name="post" value={s.post.id} />
		<input type="hidden" name="version" value={s.post.version} />
		<label class="choice"><input type="checkbox" name="confirm" bind:checked={$unpublishData.confirm} aria-describedby={unpublishError ? 'unpublish-error' : undefined} /> Unpublish this post</label>
		<p class="hint">
			It disappears from your profile and its link for everyone. The jump stays in your logbook.
			Copies or screenshots others already made cannot be recalled.
		</p>
		<div class="form-actions">
			<button class="btn preset-tonal" type="submit" disabled={!data.emailVerified}>Unpublish</button>
		</div>
	</form>
{:else if blocked}
	<!-- A condition with a next step, not a failed action: a notice, not an error. -->
	<Notice
		title={blocked === 'profile_required'
			? 'Create a public profile first'
			: blocked === 'publishing_paused'
				? 'Sharing is paused'
				: 'You cannot publish right now'}
		tone={blocked === 'profile_required' ? 'info' : 'warn'}
	>
		<p>
			{blocked === 'profile_required'
				? "Posts appear under your profile's handle. Your logbook stays private."
				: postMessage(blocked)}
		</p>
		{#if blocked === 'profile_required'}
			<!-- After saving the profile, back to this share. -->
			<a class="btn preset-filled-primary-500" href="/profile/public?returnTo={encodeURIComponent(`/jumps/${jump.id}/share`)}"
				>Create your public profile</a
			>
		{/if}
	</Notice>
{:else}
	{#if !data.emailVerified}
		<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to publish.</p>
	{/if}
	{#if refused}<FormError id="form-error-3" message={refused} />{/if}

	{#if preview}
		<h2>Preview</h2>
		<p class="hint">
			This is everything that will be shared, under @{profile?.handle}{s.defaults.remembered &&
			!form
				? `. It starts from your last share: ${AUDIENCE_LABEL[chosen.audience].toLowerCase()}, with ${partsText(chosen.shares)}`
				: ''}.
		</p>
		<JumpCard post={preview} link={false} author={false} preview />
		<p class="hint">{AUDIENCE_LABEL[chosen.audience]}: {AUDIENCE_HINT[chosen.audience]}</p>
		<!-- Publishes exactly what is previewed, from the jump version previewed. -->
		<form method="POST" action="?/publish" class="form">
			<input type="hidden" name="version" value={based} />
			{#each chosen.shares as part (part)}<input type="hidden" name="shares" value={part} />{/each}
			<input type="hidden" name="caption" value={chosen.caption} />
			<input type="hidden" name="link" value={chosen.link} />
			<input type="hidden" name="audience" value={chosen.audience} />
			<div class="form-actions">
				<button class="btn preset-filled-primary-500" type="submit" disabled={!data.emailVerified}>Publish</button>
			</div>
		</form>
	{/if}

	<details class="change" open={Boolean(refused)}>
		<summary>Change what is shared</summary>
		<form method="POST" action="?/preview" class="form">
			<input type="hidden" name="version" value={based} />
			<fieldset>
				<legend>What to share</legend>
				<p class="hint">
					The jump date ({formatDay(jump.jumped_on)}) is always shared. Never shared: notes, your
					links, equipment, serials, jump number, exit time, deployment altitude or a private place.
				</p>
				{#each SHARE_PARTS as part (part.value)}
					<label class="choice">
						<input
							type="checkbox"
							name="shares"
							value={part.value}
							checked={available[part.value] && chosen.shares.includes(part.value)}
							disabled={!available[part.value]}
						/>
						{part.label}{available[part.value]
							? ''
							: part.value === 'venue'
								? ' (only a listed dropzone can be shared)'
								: ' (not recorded)'}
					</label>
				{/each}
			</fieldset>
			<div class="field">
				<label for="caption">Caption (optional, up to 280 characters)</label>
				<TextArea id="caption" name="caption" maxlength={280} rows={3} initial={chosen.caption} />
			</div>
			<div class="field">
				<label for="link">Link (optional, e.g. a video you host elsewhere)</label>
				<input id="link" name="link" type="url" maxlength="2048" value={chosen.link} />
			</div>
			<fieldset>
				<legend>Who can see it</legend>
				<label class="choice">
					<input type="radio" name="audience" value="followers" checked={chosen.audience !== 'public'} aria-describedby="share-followers" />
					{AUDIENCE_LABEL.followers}
				</label>
				<p class="hint level" id="share-followers">{AUDIENCE_HINT.followers}</p>
				<label class="choice">
					<input
						type="radio"
						name="audience"
						value="public"
						checked={chosen.audience === 'public'}
						disabled={!profile?.discoverable}
						aria-describedby="share-public"
					/>
					{AUDIENCE_LABEL.public}{profile?.discoverable ? '' : ' (needs a public profile)'}
				</label>
				<p class="hint level" id="share-public">{AUDIENCE_HINT.public}</p>
			</fieldset>
			<div class="form-actions">
				<button class="btn preset-tonal" type="submit">Update preview</button>
			</div>
		</form>
	</details>
{/if}

<style>
	.level {
		margin: -0.25rem 0 0.5rem 1.65rem;
	}

	.change {
		margin-block-start: 1.5rem;
	}
</style>
