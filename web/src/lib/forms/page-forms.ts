import { focusRefused } from '#lib/forms/focus-error.ts';
import { OFFLINE_MESSAGE } from '#lib/offline.ts';

/*
 * What every page's forms get once the app has loaded (the root layout). Forms are plain
 * posts or Superforms-enhanced posts; both work without JavaScript.
 */

/**
 * Offline: the browser would replace the page with its own error and the typed entry could be
 * lost (private pages are no-store, so Back may not restore them). An offline submit is stopped
 * before any form's own handler (capture phase, so an enhanced form does not try to send either)
 * and the form stays as typed, with one notice. A connection that drops while sending is not
 * detectable here. Returns the cleanup.
 */
export function guardOffline(): () => void {
	const onSubmit = (event: SubmitEvent) => {
		const form = event.target;
		if (!(form instanceof HTMLFormElement) || navigator.onLine) return;
		event.preventDefault();
		event.stopPropagation();
		let notice = form.querySelector<HTMLElement>(':scope > [data-offline-notice]');
		if (!notice) {
			notice = document.createElement('p');
			notice.className = 'form-error';
			notice.setAttribute('role', 'alert');
			notice.dataset.offlineNotice = '';
			notice.textContent = OFFLINE_MESSAGE;
			form.insertBefore(notice, form.firstChild);
		}
		notice.scrollIntoView({ block: 'nearest' });
	};
	const onOnline = () => {
		for (const notice of document.querySelectorAll('[data-offline-notice]')) notice.remove();
	};
	document.addEventListener('submit', onSubmit, true);
	window.addEventListener('online', onOnline);
	return () => {
		document.removeEventListener('submit', onSubmit, true);
		window.removeEventListener('online', onOnline);
	};
}

let errorIds = 0;

/**
 * A plain post (not enhanced) that was refused comes back as a new page with the action's
 * result (`actionData`). Focus moves to the problem, so a screen reader announces it and it is
 * in view: the first field the page marked invalid, else the first form error (and the field its
 * code names, focus-error.ts). Without JavaScript nothing moves, as before.
 */
export function focusReturnedError(actionData: unknown): void {
	if (!actionData || typeof actionData !== 'object') return;
	const main = document.querySelector('main') ?? document.body;
	const field = main.querySelector<HTMLElement>('[aria-invalid="true"]');
	if (field) {
		for (let d = field.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
		field.focus({ preventScroll: true });
		field.scrollIntoView({ block: 'center' });
		return;
	}
	const error = main.querySelector<HTMLElement>('.form-error[role="alert"]');
	if (!error) return;
	if (!error.closest('form')) {
		if (!error.hasAttribute('tabindex')) error.setAttribute('tabindex', '-1');
		error.focus({ preventScroll: true });
		error.scrollIntoView({ block: 'center' });
		return;
	}
	if (!error.id) error.id = `returned-error-${++errorIds}`;
	const code = 'error' in actionData ? actionData.error : undefined;
	void focusRefused(error.id, { message: code });
}
