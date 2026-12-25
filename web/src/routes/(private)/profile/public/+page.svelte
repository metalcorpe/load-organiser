<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import { PROFILE_ORDER, profileForm } from '#lib/features/social/social-forms.ts';
	import { firstFieldError } from '#lib/forms/first-error.ts';
	import TextArea from '#lib/ui/TextArea.svelte';
	import { page } from '$app/state';
	import { countryName } from '#lib/countries.ts';
	import { DISCIPLINES, VISIBILITY, disciplineLabel, socialMessage, visibilityOf } from '#lib/features/social/social.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const own = $derived(data.profile);
	// One schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const profile = superForm(data.profileForm, { validators: valibotClient(profileForm), resetForm: false, onUpdated: ({ form }) => focusRefused('profile-error', form) });
	const { form: values, errors, message, enhance } = profile;
	const error = $derived(socialMessage($message ?? firstFieldError($errors, PROFILE_ORDER)));
	// From someone's profile: saving goes back there (the server checks it is a local path).
	const returnTo = $derived(page.url.searchParams.get('returnTo'));
</script>

<svelte:head>
	<title>Public profile · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/profile">Me</a> · <a href="/people">People</a></p>
<h1>Public profile</h1>
<p class="lede">
	Optional. Others see only what you enter here, never your email, the name on your account, your
	logbook, gear or jump totals.
</p>

{#if page.url.searchParams.get('saved')}<p role="status" class="ok">Saved.</p>{/if}
{#if !data.profileOk}
	<FormError id="form-error-1" message={socialMessage('unavailable')} />
{:else}
	{#if own?.hidden}
		<FormError id="form-error-2" message={`A reviewer has hidden your profile; no one else can see it. Reason: ${own.moderation_reason}`} />
	{:else if own?.publishing_restricted}
		<p class="hint" role="note">A reviewer has restricted publishing for your profile. Reason: {own.moderation_reason}</p>
	{/if}
	{#if own}<p><a href="/people/{own.handle}">View as others see it</a></p>{/if}

	<form method="GET" class="form search" role="search">
		<div class="field">
			<label for="q">Find your home dropzone (optional)</label>
			<input id="q" name="q" type="search" maxlength="80" defaultValue={data.q} />
			{#if returnTo}<input type="hidden" name="returnTo" value={returnTo} />{/if}
		</div>
		<div class="form-actions"><button class="btn preset-tonal" type="submit">Search</button></div>
	</form>

	<form method="POST" action={returnTo ? `?returnTo=${encodeURIComponent(returnTo)}&/save` : '?/save'} class="form" novalidate use:enhance>
		<FormError id="profile-error" message={error} />
		<input type="hidden" name="version" bind:value={$values.version} />
		<div class="field">
			<label for="handle">Handle</label>
			{#if own}
				<input id="handle" value="@{own.handle}" disabled />
				<p class="hint">Your handle is fixed, so links to your profile keep working.</p>
			{:else}
				<input id="handle" name="handle" maxlength="30" autocomplete="off" autocapitalize="none" required bind:value={$values.handle} aria-describedby={error ? 'profile-error' : undefined} />
				<p class="hint">3 to 30 lowercase letters, digits or underscores. It cannot be changed later.</p>
			{/if}
		</div>
		<div class="field">
			<label for="display_name">Display name</label>
			<input id="display_name" name="display_name" maxlength="60" required bind:value={$values.display_name} aria-describedby={error ? 'profile-error' : undefined} />
		</div>
		<div class="field">
			<label for="bio">Bio (optional)</label>
			<TextArea id="bio" name="bio" rows={3} maxlength={280} bind:value={$values.bio} />
		</div>
		<fieldset class="field">
			<legend>Disciplines (optional, up to five)</legend>
			{#each DISCIPLINES as value (value)}
				<label class="choice"><input type="checkbox" name="disciplines" {value} bind:group={$values.disciplines} /> {disciplineLabel(value)}</label>
			{/each}
		</fieldset>
		<fieldset class="field">
			<legend>Home dropzone (optional)</legend>
			<label class="choice"><input type="radio" name="home" value="" bind:group={$values.home} /> None shown</label>
			{#if own?.home_venue}
				<label class="choice">
					<input type="radio" name="home" value={own.home_venue.id} bind:group={$values.home} />
					{own.home_venue.name}, {countryName(own.home_venue.country)}
				</label>
			{/if}
			{#each data.venues ?? [] as venue (venue.id)}
				{#if venue.id !== own?.home_venue?.id}
					<label class="choice">
						<input type="radio" name="home" value={venue.id} bind:group={$values.home} />
						{venue.name}, {countryName(venue.country)}
					</label>
				{/if}
			{/each}
			{#if data.venues && data.venues.length === 0}<p class="hint">No listed dropzone matches.</p>{/if}
		</fieldset>
		<fieldset class="field">
			<legend>Who can see your profile</legend>
			{#each VISIBILITY as option (option.value)}
				<label class="choice">
					<input type="radio" name="visibility" value={option.value} bind:group={$values.visibility} aria-describedby="visibility-{option.value}" />
					{option.label}
				</label>
				<p class="hint level" id="visibility-{option.value}">{option.hint}</p>
			{/each}
			<p class="hint">
				Approved followers always see it. You can change this at any time{own
					? '; your invite link is on the People page'
					: ''}.
			</p>
		</fieldset>
		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit" disabled={!data.emailVerified}>
				{own ? 'Save profile' : 'Create profile'}
			</button>
		</div>
		{#if !data.emailVerified}<p class="hint">Confirm your email address first.</p>{/if}
	</form>
{/if}

<style>
	.level {
		margin: -0.25rem 0 0.5rem 1.65rem;
	}
</style>
