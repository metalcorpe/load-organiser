import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { removeBaselineForm, undoImportForm } from './record-forms.ts';

describe('records confirmation forms', () => {
	it('need the box ticked', () => {
		expect(v.safeParse(undoImportForm, {}).issues?.[0].message).toBe('confirm_undo');
		expect(v.safeParse(removeBaselineForm, {}).issues?.[0].message).toBe('confirm_remove');
		expect(v.safeParse(undoImportForm, { confirm: true }).success).toBe(true);
		expect(v.safeParse(removeBaselineForm, { confirm: true }).success).toBe(true);
	});
});
