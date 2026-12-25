import { describe, expect, it } from 'vitest';
import { AUDIENCE_HINT, postEventText, postMessage, shareBlock, shareStart } from './posts.ts';

describe('post history lines', () => {
	it('explains why a post left, without inventing detail', () => {
		expect(postEventText('post_published', { audience: 'followers' })).toBe(
			'Published to approved followers'
		);
		expect(postEventText('post_withdrawn', { reason: 'shared_field_changed' })).toBe(
			'Post withdrawn: you changed a value it shared'
		);
		expect(postEventText('post_withdrawn', { reason: 'profile_not_discoverable' })).toContain(
			'stopped being public'
		);
		expect(postEventText('post_removed', { reason: 'Advertising.' })).toBe(
			'Post removed by a reviewer: Advertising.'
		);
		expect(postEventText('corrected', {})).toBeNull();
	});

	it('maps unknown codes to a generic message', () => {
		expect(postMessage('public_needs_discoverable')).toContain('public profile');
		expect(postMessage('something_new')).toBe('Check the details you entered.');
		expect(postMessage(undefined)).toBeUndefined();
	});
});

describe('shareBlock', () => {
	const profile = { hidden: false, publishing_restricted: false };

	it('allows sharing with an open switch and a usable profile', () => {
		expect(shareBlock({ publishing_open: true, profile })).toBeNull();
	});

	it('puts the owner pause first, whatever the profile', () => {
		expect(shareBlock({ publishing_open: false, profile })).toBe('publishing_paused');
		expect(shareBlock({ publishing_open: false, profile: null })).toBe('publishing_paused');
		expect(
			shareBlock({ publishing_open: false, profile: { hidden: true, publishing_restricted: true } })
		).toBe('publishing_paused');
	});

	it('then needs a profile that is neither hidden nor restricted', () => {
		expect(shareBlock({ publishing_open: true, profile: null })).toBe('profile_required');
		expect(shareBlock({ publishing_open: true, profile: { ...profile, hidden: true } })).toBe('profile_hidden');
		expect(
			shareBlock({ publishing_open: true, profile: { ...profile, publishing_restricted: true } })
		).toBe('publishing_restricted');
	});

	it('has a message for every reason', () => {
		for (const code of ['publishing_paused', 'profile_required', 'profile_hidden', 'publishing_restricted']) {
			expect(postMessage(code)).not.toBe(postMessage('invalid_input'));
		}
	});
});

describe('shareStart', () => {
	const jump = {
		jump_type: 'belly',
		listed_venue: { id: 'v' },
		exit_altitude: { value: 4000 },
		freefall_seconds: null
	};
	const remembered = { audience: 'public' as const, shares: ['type', 'venue', 'freefall'], remembered: true };

	it('starts from the remembered audience and the remembered parts this jump has', () => {
		expect(shareStart({ jump, profile: { discoverable: true }, defaults: remembered })).toEqual({
			shares: ['type', 'venue'],
			caption: '',
			link: '',
			audience: 'public'
		});
	});

	it('falls back to followers when the profile is no longer public', () => {
		expect(shareStart({ jump, profile: { discoverable: false }, defaults: remembered }).audience).toBe(
			'followers'
		);
		expect(shareStart({ jump, profile: null, defaults: remembered }).audience).toBe('followers');
	});

	it('shares nothing optional the jump lacks', () => {
		const bare = { jump_type: 'unspecified', listed_venue: null, exit_altitude: null, freefall_seconds: null };
		expect(
			shareStart({
				jump: bare,
				profile: { discoverable: true },
				defaults: { audience: 'followers', shares: ['type'], remembered: false }
			}).shares
		).toEqual([]);
	});
});

describe('audience wording', () => {
	it('says a public jump also appears on the dropzone page', () => {
		expect(AUDIENCE_HINT.public).toContain("dropzone's page");
		expect(AUDIENCE_HINT.followers).toContain('approve');
	});
});
