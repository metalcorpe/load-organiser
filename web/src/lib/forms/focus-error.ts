import { tick } from 'svelte';
import { fieldsFor } from '#lib/forms/field-errors.ts';

/** The error key a refused form came back with: the server's message, else the first field error. */
function codeOf(form: { message?: unknown; errors?: object }): string | undefined {
	if (typeof form.message === 'string') return form.message;
	for (const list of Object.values(form.errors ?? {})) {
		if (Array.isArray(list) && typeof list[0] === 'string') return list[0];
	}
	return undefined;
}

/**
 * After a refused post that stayed on the page (enhanced forms; a plain post that comes back
 * as a new page is page-forms.ts's): mark the field the error is about as invalid, tie it to
 * the form's error message for screen readers and focus it; an error about the whole form is focused itself. Call it from
 * superForm's `onUpdated` with the id of the form's `FormError`. Does nothing when the form
 * shows no error (a saved form, a form that only had a status message).
 */
export async function focusRefused(errorId: string, form: { message?: unknown; errors?: object }) {
	await tick();
	const error = document.getElementById(errorId);
	if (!error) return;
	// The message sits in its form, or just before it with the fields it is about pointing at
	// it (the jump form); a message with neither is focused itself.
	const host =
		error.closest('form') ??
		document.querySelector(`form [aria-describedby~="${CSS.escape(errorId)}"]`)?.closest('form') ??
		null;
	if (!host) {
		if (!error.hasAttribute('tabindex')) error.setAttribute('tabindex', '-1');
		error.focus({ preventScroll: true });
		error.scrollIntoView({ block: 'center' });
		return;
	}
	const code = codeOf(form);
	for (const name of fieldsFor(code)) {
		const field = host.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]:not([type="hidden"])`);
		if (!field) continue;
		const described = (field.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
		if (!described.includes(errorId)) field.setAttribute('aria-describedby', [...described, errorId].join(' '));
		field.setAttribute('aria-invalid', 'true');
		// Typing a new value clears the mark; the message stays until the next save.
		field.addEventListener('input', () => field.removeAttribute('aria-invalid'), { once: true });
		for (let d = field.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
		field.focus({ preventScroll: true });
		field.scrollIntoView({ block: 'center' });
		return;
	}
	if (!error.hasAttribute('tabindex')) error.setAttribute('tabindex', '-1');
	error.focus({ preventScroll: true });
	error.scrollIntoView({ block: 'center' });
}

/**
 * After a save that stayed on the page (enhanced forms): bring the confirmation into view and
 * focus it, as a plain post's new page would show it. `statusId` is the id of the form's status
 * paragraph; nothing happens when it is not on the page.
 */
export async function focusSaved(statusId: string) {
	await tick();
	const status = document.getElementById(statusId);
	if (!status) return;
	if (!status.hasAttribute('tabindex')) status.setAttribute('tabindex', '-1');
	status.focus({ preventScroll: true });
	status.scrollIntoView({ block: 'center' });
}
