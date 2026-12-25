<svelte:head>
	<title>Privacy and the beta · Load Organiser</title>
	<meta
		name="description"
		content="What Load Organiser keeps private, what you can share, how deletion and recovery work, and the beta's known limits."
	/>
</svelte:head>

<h1>Privacy and the beta</h1>
<p class="lede">
	What stays private, what you can share, what deleting your account removes, and what does not
	work yet. This page describes the current beta and changes with it.
</p>

<nav aria-label="On this page">
	<ul class="pl-[1.2rem]">
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#private">Private by default</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#sharing">What you can share</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#reviewers">Reports and moderation</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#account">Your account and sign-in</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#map">The dropzone map</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#data">Export and restore</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#deletion">Deleting your account</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#recovery">Backups and recovery</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#limits">Known limits</a></li>
		<li class="my-[0.35rem]"><a class="inline-block min-h-[44px] leading-[44px]" href="#feedback">Feedback</a></li>
	</ul>
</nav>

<section class="mt-7" aria-labelledby="private">
	<h2 id="private">Private by default</h2>
	<p>
		Your jumps and their notes, gear and serial numbers, service entries, private places, prior jump
		count, saved listings and visit plans are visible only to you. Following someone, or being
		followed, gives nobody access to them. The people running the service do not get routine access to them either.
	</p>
	<p>
		Nothing private is published automatically. Logging a jump never shares it, and a visit plan never
		appears in a feed, on a profile or on a dropzone page.
	</p>
</section>

<section class="mt-7" aria-labelledby="sharing">
	<h2 id="sharing">What you can share</h2>
	<ul>
		<li class="my-[0.35rem]">
			<strong>A public profile</strong> is optional and separate from your account: a handle, display
			name and, if you add them, a short bio, disciplines and a home dropzone. Your email, the name you
			registered with, your logbook and totals are never copied into it. You choose who can open it:
			only followers you approved; also signed-in people you send your invite link to (the setting for
			a new profile), who can then ask to follow; or anyone, in search and on the public web.
		</li>
		<li class="my-[0.35rem]">
			<strong>Follows</strong> always need your approval.
		</li>
		<li class="my-[0.35rem]">
			<strong>Shared jumps</strong> are published one at a time from a preview. Only the activity date
			is always included; jump type, listed dropzone, exit altitude and freefall time are your choice,
			with an optional caption and link. Notes, equipment, serial numbers, jump numbers and private
			places are never shared.
		</li>
		<li class="my-[0.35rem]">
			<strong>Audience:</strong> approved followers, including people you approve later, or public.
			Public posts can be read by anyone, including people who are not signed in; blocking someone
			cannot hide public content from them if they sign out.
		</li>
		<li class="my-[0.35rem]">
			<strong>Taking it back:</strong> unpublishing, narrowing the audience, removing a follower,
			blocking or deleting your account stops the service from showing the post on the next page
			load. Nobody can recall screenshots or copies already made.
		</li>
	</ul>
</section>

<section class="mt-7" aria-labelledby="reviewers">
	<h2 id="reviewers">Reports and moderation</h2>
	<p>
		The people running the beta check reported profiles and posts, and suggestions about listings.
		When you report a profile or post, they see your handle and display name so that misuse of
		reporting can be judged; the person you reported never sees who reported them. Suggestions,
		corrections and feedback reach them without your name or email.
	</p>
	<p>
		They can hide a profile, stop it from publishing or remove a post, and must give a reason that
		the owner sees.
	</p>
</section>

<section class="mt-7" aria-labelledby="account">
	<h2 id="account">Your account and sign-in</h2>
	<ul>
		<li class="my-[0.35rem]">
			There are no passwords. You sign in with Google or with a one-time code sent to your email
			address. Sign-in runs on Neon Auth, the sign-in service of our database provider, Neon: it
			holds your email address (and, with Google, your Google account's name and address) and sends
			the code emails. It never sees your records.
		</li>
		<li class="my-[0.35rem]">
			Your email address is used to sign in and for those codes, which also confirm sign out
			everywhere, deleting your account and restoring records.
		</li>
		<li class="my-[0.35rem]">
			Signing in sets one cookie that your browser cannot read from page scripts. A sign-in ends after
			30 days without use, and at most 90 days after you signed in.
		</li>
		<li class="my-[0.35rem]">
			You can sign out everywhere from <a href="/profile/account">Account and security</a>; that ends
			every sign-in to your account, on every device.
		</li>
		<li class="my-[0.35rem]">
			A jump you start entering and do not save stays in this browser, so you can finish it after a
			reload or a lost connection. It is kept as plain text in the browser's own storage on this device,
			notes included, until it is saved, you discard it, 14 days pass or you sign out here. A sign-in
			that ends by itself, or signing out everywhere from another device, leaves it in place.
		</li>
		<li class="my-[0.35rem]">No advertising or analytics scripts run on these pages.</li>
	</ul>
</section>

<section class="mt-7" aria-labelledby="map">
	<h2 id="map">The dropzone map</h2>
	<p>
		The map loads only when you choose "Show map". Your browser then fetches map images from the
		OpenStreetMap tile servers, which receive your IP address, browser details, this site's address
		(not the page) and which area of the map you look at, which follows your search. The choice
		lasts until you close the browser tab. The list shows the same dropzones without any of this.
	</p>
</section>

<section class="mt-7" aria-labelledby="data">
	<h2 id="data">Export and restore</h2>
	<p>
		From <a href="/profile/data">Your data</a> you can download your records as one JSON file at any
		time: jumps and their history, gear, prior jump count, licence, private places, saved listings and plans.
		It contains your private notes and serial numbers, so keep it safe. It does not include your
		email address, profile, posts or anyone else's records.
	</p>
	<p>
		A restore brings an export back into empty records only. It never overwrites or merges, and does
		not republish posts. A saved listing that is no longer public is left out, and a dropzone that is
		no longer listed comes back as one of your private places.
	</p>
</section>

<section class="mt-7" aria-labelledby="deletion">
	<h2 id="deletion">Deleting your account</h2>
	<p>
		From <a href="/profile/account">Account and security</a>, with a code we email you. Deletion is immediate and cannot
		be undone, so export first if you want a copy. It removes your account, sessions, public profile,
		follows both ways, blocks, posts, logbook, gear, places, history, saved listings, plans, and
		reports made by or about you.
	</p>
	<p>
		Kept without any link to you: suggestions, problem reports and feedback you sent, including what
		you wrote. They are to be deleted after 30 days, whether or not anyone has read them, but that
		scheduled deletion, like the backups, is not running yet. Copies stay in backups until those
		expire, and after a restore from a backup the 30 days start again.
	</p>
	<p>
		Also kept: records of decisions about public listings, and, if you reviewed reports, your
		decisions on them, without your name. Your email address can be used to register again; the new
		account starts empty.
	</p>
</section>

<section class="mt-7" aria-labelledby="recovery">
	<h2 id="recovery">Backups and recovery</h2>
	<p>
		The plan for the beta is one encrypted database backup a day, keeping at most seven. These are
		operating targets, not a guarantee, and backups are not running yet. Do not keep the only copy of
		important records here: export them.
	</p>
	<p>If the service ever has to be restored from a backup:</p>
	<ul>
		<li class="my-[0.35rem]">
			Deleted records, unpublished posts, blocks, removed follows, visibility changes, hidden or
			restricted profiles and removed posts are applied again before the service reopens, so they do
			not come back. The most recent of these changes can still come back.
		</li>
		<li class="my-[0.35rem]">Everyone has to sign in again.</li>
		<li class="my-[0.35rem]">Other edits and records created after the backup may be lost.</li>
	</ul>
	<details>
		<summary>How deletions are kept after a restore</summary>
		<p>
			The changes above are recorded in a copy kept apart from the backups. Changes made after the
			last such copy can still come back, and how often copies are made is not settled. A deletion
			that would break a restored record, such as a private place a restored jump still uses, is
			listed for a person to resolve.
		</p>
		<p>
			For this, the service keeps the identifiers of deleted records and the settings that changed,
			never notes, names or other content, until the backups that need them have expired.
		</p>
	</details>
</section>

<section class="mt-7" aria-labelledby="limits">
	<h2 id="limits">Known limits</h2>
	<ul>
		<li class="my-[0.35rem]">
			Listings cover a limited set of dropzones and events. Registration is handled by the organizer:
			saving a listing or planning a visit does not book a place.
		</li>
		<li class="my-[0.35rem]">
			No notifications, comments or reactions. No app to install and no offline use: this is a website
			for phones and computers.
		</li>
		<li class="my-[0.35rem]">
			Text limits: jump notes 2,000 characters, gear notes 1,000, bio and captions 280. Storage and
			rate limits are set for a small beta and may change.
		</li>
	</ul>
</section>

<section class="mt-7" aria-labelledby="feedback">
	<h2 id="feedback">Feedback</h2>
	<p>
		Signed in, you can
		<a href="/submit?kind=feedback">send feedback about the beta</a>, suggest a listing or correct one,
		and follow what happened to it on the same page. To report a profile or post, use "Report" on
		its page.
	</p>
</section>
