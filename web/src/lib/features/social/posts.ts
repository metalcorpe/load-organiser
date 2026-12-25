/** Labels and messages for published jump summaries (#157). Client-safe. */
import { SOCIAL_MESSAGES } from './social.ts';

export const SHARE_PARTS = [
	{ value: 'type', label: 'Jump type' },
	{ value: 'venue', label: 'Dropzone' },
	{ value: 'altitude', label: 'Exit altitude' },
	{ value: 'freefall', label: 'Freefall time' }
] as const;

export const AUDIENCE_LABEL: Record<string, string> = {
	followers: 'Approved followers',
	public: 'Public'
};

/** What each audience means, beside its choice. */
export const AUDIENCE_HINT: Record<string, string> = {
	followers:
		'Everyone you have approved, and people you approve later. Removing a follower or blocking someone removes their access.',
	public:
		"Anyone, also signed out, while your profile is public. If you share the dropzone, the jump also appears on the dropzone's page. A block stops signed-in access only."
};

type Part = (typeof SHARE_PARTS)[number]['value'];

/** The parts this jump has recorded, so they can be shared. */
export function shareable(jump: {
	jump_type: string;
	listed_venue: unknown;
	exit_altitude: unknown;
	freefall_seconds: unknown;
}): Record<Part, boolean> {
	return {
		type: jump.jump_type !== 'unspecified',
		venue: jump.listed_venue !== null,
		altitude: jump.exit_altitude !== null,
		freefall: jump.freefall_seconds !== null
	};
}

/**
 * What a new share starts with: the remembered audience and parts (from the latest post),
 * limited to what this jump has and to followers unless the profile is public.
 */
export function shareStart(sharing: {
	jump: Parameters<typeof shareable>[0];
	profile: { discoverable: boolean } | null;
	defaults: { audience: string; shares: string[]; remembered?: boolean };
}): { shares: string[]; caption: string; link: string; audience: 'public' | 'followers' } {
	const has = shareable(sharing.jump);
	return {
		shares: SHARE_PARTS.map((p) => p.value).filter(
			(part) => has[part] && sharing.defaults.shares.includes(part)
		),
		caption: '',
		link: '',
		audience:
			sharing.defaults.audience === 'public' && sharing.profile?.discoverable ? 'public' : 'followers'
	};
}

const POST_MESSAGES: Record<string, string> = {
	...SOCIAL_MESSAGES,
	edit_conflict:
		'The jump or this post changed since you opened the page (perhaps in another tab). Nothing was published or changed. Review it again.',
	already_published: 'This jump is already published. Change or unpublish the existing post.',
	public_needs_discoverable:
		'A public post needs a public profile. Choose "Anyone can find me" on your public profile, or share with approved followers.',
	publishing_restricted: 'A reviewer has restricted publishing on your profile.',
	publishing_paused:
		'Sharing new jumps is paused for now. Your logbook works as usual, and you can still narrow or unpublish existing posts.',
	profile_hidden: 'Your profile is hidden by a reviewer, so you cannot publish.',
	profile_required: 'Create your public profile first; posts appear under its handle.',
	type_not_recorded: 'This jump has no type recorded, so there is none to share.',
	altitude_not_recorded: 'This jump has no exit altitude recorded.',
	freefall_not_recorded: 'This jump has no freefall time recorded.',
	venue_not_listed:
		'Only a listed dropzone can be shared. A private place, or a dropzone no longer listed, is never shared.',
	caption_too_long: 'Use at most 280 characters for the caption.',
	link_invalid: 'Enter a full http(s) link, or leave it empty.',
	audience_invalid: 'Choose who can see it.',
	share_invalid: 'Choose from the listed parts.',
	confirm_unpublish: 'Tick the box to confirm unpublishing.',
	not_found: 'This post is not available.'
};

export function postMessage(code: string | undefined): string | undefined {
	return code ? (POST_MESSAGES[code] ?? POST_MESSAGES.invalid_input) : undefined;
}

/** History lines for post events on the owner's jump page. */
export function postEventText(kind: string, detail: Record<string, unknown>): string | null {
	switch (kind) {
		case 'post_published':
			return `Published to ${(AUDIENCE_LABEL[String(detail.audience)] ?? 'an audience').toLowerCase()}`;
		case 'post_audience':
			return `Post audience changed to ${(AUDIENCE_LABEL[String(detail.to)] ?? '').toLowerCase()}`;
		case 'post_unpublished':
			return 'Post unpublished';
		case 'post_withdrawn':
			return detail.reason === 'profile_not_discoverable'
				? 'Public post withdrawn: your profile stopped being public'
				: 'Post withdrawn: you changed a value it shared';
		case 'post_removed':
			return `Post removed by a reviewer${detail.reason ? `: ${String(detail.reason)}` : ''}`;
		default:
			return null;
	}
}

export type ShareBlock =
	| 'publishing_paused'
	| 'profile_required'
	| 'profile_hidden'
	| 'publishing_restricted';

/**
 * Why a new post cannot be made from the share page, or null when it can. The owner's
 * pause comes first: it applies to everyone, whatever their profile.
 */
export function shareBlock(sharing: {
	publishing_open: boolean;
	profile: { hidden: boolean; publishing_restricted: boolean } | null;
}): ShareBlock | null {
	if (!sharing.publishing_open) return 'publishing_paused';
	if (!sharing.profile) return 'profile_required';
	if (sharing.profile.hidden) return 'profile_hidden';
	if (sharing.profile.publishing_restricted) return 'publishing_restricted';
	return null;
}
