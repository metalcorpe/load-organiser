import { describe, expect, it } from 'vitest';
import { VISIBILITY, inviteUrl, socialMessage, visibilityOf, visibilitySummary } from './social.ts';

describe('profile visibility', () => {
	it('offers the three levels, the link level in the middle', () => {
		expect(VISIBILITY.map((v) => v.value)).toEqual(['public', 'link', 'private']);
		expect(VISIBILITY.find((v) => v.value === 'link')?.label).toBe(
			'People with my link can ask to follow'
		);
	});

	it('reads the level of a profile, defaulting to the link level for a new one', () => {
		expect(visibilityOf(null)).toBe('link');
		expect(visibilityOf({ visibility: 'private' })).toBe('private');
		expect(visibilityOf({ visibility: 'nonsense' })).toBe('link');
	});

	it('summarises each level in a few words', () => {
		expect(visibilitySummary('public')).toBe('anyone can find you');
		expect(visibilitySummary('link')).toBe('people with your link can ask to follow');
		expect(visibilitySummary('private')).toBe('only approved followers see it');
	});

	it('builds the invite link with its code', () => {
		expect(inviteUrl('https://x.example', 'sam_flyer', 'abc-DEF_123')).toBe(
			'https://x.example/people/sam_flyer?invite=abc-DEF_123'
		);
		expect(inviteUrl('https://x.example', 'sam_flyer', null)).toBe('https://x.example/people/sam_flyer');
	});

	it('explains an unknown level', () => {
		expect(socialMessage('visibility_invalid')).toContain('Choose who can see');
	});
});
