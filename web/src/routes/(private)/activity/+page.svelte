<script lang="ts">
	import JumpCard from '#lib/features/logbook/JumpCard.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import Meta from '#lib/ui/Meta.svelte';
	import PageHead from '#lib/ui/PageHead.svelte';

	let { data }: PageProps = $props();
	// The tab is Friends, but following is one way: the copy says "people you follow" and never
	// calls anyone a friend.
	const SHOWN = 8;
	const following = $derived(data.following ?? []);
	const requested = $derived(data.requested ?? []);
	const followsNoOne = $derived(data.following !== null && data.following.length === 0);
	// Setting up, step by step: a profile first (needed to ask anyone), then people to follow.
	const setup = $derived(
		!data.hasProfile ? 'profile' : followsNoOne && requested.length === 0 ? 'find' : null
	);
	const CHANGE_LINK = 'inline-flex min-h-[44px] items-center font-semibold wrap-anywhere';
	const FOLLOW_ROW = 'flex min-h-[44px] flex-wrap items-center gap-x-2';
	const profileFromHere = `/profile/public?returnTo=${encodeURIComponent('/people')}`;
</script>

<svelte:head>
	<title>Friends · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- In reach on every state, above the feed; requests come with a profile. -->
<PageHead title="Friends" linksLabel="People">
	<a href="/people">Find people</a>
	{#if data.hasProfile}<a href="/people#requests-heading">Requests, followers and blocking</a>{/if}
</PageHead>
<p class="lede">
	Jumps the people you follow share with you. You share a jump only when you choose to.
</p>

<!-- Large screens: the shared jumps in the main column, the people you follow beside them. -->
<div class="columns">
	<div class="col-main">
		<!-- On every screen, before the feed: someone is waiting for an answer, or an event you
		     planned changed (#4.5). As things stand now: no chat, nothing to mark as read. -->
		{#if data.requests > 0 || data.planChanges.length > 0}
			<section class="mb-3" aria-labelledby="changes-heading">
				<h2 id="changes-heading" class="mb-1 mt-0 text-[1rem]">Changes and requests</h2>
				<ul class="m-0 list-none p-0">
					{#if data.requests > 0}
						<li class="flex flex-wrap items-baseline gap-x-2">
							<a class={CHANGE_LINK} href="/people#requests-heading"
								>{data.requests}
								{data.requests === 1 ? 'follow request' : 'follow requests'} waiting</a
							>
						</li>
					{/if}
					{#each data.planChanges as change (change.planId)}
						<li class="flex flex-wrap items-baseline gap-x-2">
							<a class={CHANGE_LINK} href="/plans#plan-{change.planId}">Your plan: {change.title}</a>
							<Meta small class="mb-1 basis-full">{change.text}</Meta>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#if data.feed === null}
			<Notice title="Shared jumps could not be loaded" tone="bad">
				<p role="alert">The service is unavailable right now. Try again later.</p>
				<p>
					<a class="btn preset-tonal" href={page.url.pathname + page.url.search} data-sveltekit-reload
						>Try again</a
					>
				</p>
			</Notice>
		{:else if data.feed.items.length > 0}
			<section aria-labelledby="feed-heading">
				<h2 id="feed-heading" class="mb-1 mt-0 text-[1.15rem]">Shared jumps</h2>
				<ul class="results" aria-label="Shared jumps">
					{#each data.feed.items as post (post.id)}
						<li><JumpCard {post} /></li>
					{/each}
				</ul>
				{#if data.feed.next_before}
					<p><a href="/activity?before={data.feed.next_before}">Older shared jumps</a></p>
				{/if}
			</section>
		{:else if data.older}
			<section class="empty-state quiet" aria-labelledby="empty-heading">
				<h2 id="empty-heading">No older shared jumps</h2>
				<p>You have reached the oldest jump shared with you.</p>
				<p class="actions"><a class="btn preset-tonal" href="/activity">Back to the newest</a></p>
			</section>
		{:else if setup === 'profile'}
			<section class="empty-state" aria-labelledby="empty-heading">
				<h2 id="empty-heading">Start with a public profile</h2>
				<p>
					To ask to follow someone you need a public profile: it is what they see before they
					approve you. It shows only the name and details you enter.
				</p>
				<p class="actions">
					<a class="btn preset-filled-primary-500" href={profileFromHere}>Create your public profile</a>
					<a class="btn preset-tonal" href="/people">Look for people first</a>
				</p>
				<p class="hint">After saving it you go on to finding people.</p>
			</section>
		{:else if setup === 'find'}
			<section class="empty-state" aria-labelledby="empty-heading">
				<h2 id="empty-heading">Find people you jump with</h2>
				<p>
					Ask to follow them; each person approves you first. You then see the jumps they share
					with followers.
				</p>
				<p class="actions"><a class="btn preset-filled-primary-500" href="/people">Find people</a></p>
			</section>
		{:else if followsNoOne && requested.length > 0}
			<section class="empty-state" aria-labelledby="empty-heading">
				<h2 id="empty-heading">Waiting for approval</h2>
				<p>
					You asked to follow {requested.length === 1 ? 'someone' : `${requested.length} people`}.
					You follow them once they approve; the jumps they share with you then appear here.
				</p>
				<p class="actions"><a class="btn preset-tonal" href="/people">Find more people</a></p>
			</section>
		{:else}
			<!-- Following someone, or unknown (the list failed): nothing to set up, only to wait. -->
			<section class="empty-state quiet" aria-labelledby="empty-heading">
				<h2 id="empty-heading">No shared jumps yet</h2>
				<p>
					{data.following === null
						? 'Jumps shared by people you follow appear here, each with its own date.'
						: 'The people you follow have not shared a jump with you yet. When they do, it appears here.'}
				</p>
			</section>
		{/if}
	</div>

	<!-- On a phone this comes after the feed. Following no one, a phone shows only the link to
	     followers and blocking: the empty state above already says it. -->
	<section
		class="col-side panel mb-4 mt-6 px-[0.9rem] py-3 text-[0.95rem] wide:mt-0 {followsNoOne ? 'max-wide:border-0 max-wide:bg-transparent max-wide:p-0 max-wide:shadow-none' : ''}"
		aria-labelledby="following-heading"
	>
		<h2 id="following-heading" class="mb-[0.35rem] mt-0 text-[1rem]" class:wide-only={followsNoOne}>People you follow</h2>
		{#if data.following === null}
			<p class="hint mt-[0.4rem]">The people you follow could not be loaded right now. Reload to try again.</p>
		{:else if following.length === 0}
			<p class="hint wide-only mt-[0.4rem]">No one yet. The jumps they share will show here once they approve you.</p>
		{:else}
			<ul class="m-0 grid list-none p-0" aria-labelledby="following-heading">
				{#each following.slice(0, SHOWN) as person (person.handle)}
					<li class={FOLLOW_ROW}>
						<a class="font-semibold" href="/people/{person.handle}">{person.display_name}</a>
						<Meta small class="wrap-anywhere">@{person.handle}</Meta>
					</li>
				{/each}
			</ul>
			{#if following.length > SHOWN}
				<p class="hint mt-[0.4rem]">and {following.length - SHOWN} more</p>
			{/if}
		{/if}
		{#if requested.length > 0}
			<h3 class="mb-[0.35rem] mt-3 text-[0.95rem]" id="requested-heading">Waiting for approval</h3>
			<ul class="m-0 grid list-none p-0" aria-labelledby="requested-heading">
				{#each requested.slice(0, SHOWN) as person (person.handle)}
					<li class={FOLLOW_ROW}>
						<a class="font-semibold" href="/people/{person.handle}">{person.display_name}</a>
						<Meta small class="wrap-anywhere">@{person.handle} · asked</Meta>
					</li>
				{/each}
			</ul>
			{#if requested.length > SHOWN}<p class="hint mt-[0.4rem]">and {requested.length - SHOWN} more</p>{/if}
		{/if}
	</section>
</div>
