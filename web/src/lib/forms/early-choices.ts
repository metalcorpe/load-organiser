/**
 * Choices made in a form's selects, checkboxes and radios before the app loads (a slow phone)
 * survive hydration.
 *
 * Svelte keeps text typed before hydration, but a select bound to a store
 * (`bind:value={$form.x}`), or a box whose `checked` follows one, is set back to the store's
 * value as the page becomes interactive, so the choice would be lost and the old value saved.
 * The root layout calls `rememberChoices()` while its script first runs (before any page
 * hydrates) and the returned function once everything has mounted: each such field still in
 * the page whose value or tick changed since the server rendered it gets it back, with a
 * `change` event so its binding (and any form store) follows.
 *
 * A value the browser restores after a reload, as Firefox does, is also re-applied to the store.
 * Display and store stay consistent; this is accepted.
 */
export function rememberChoices(): () => void {
	if (typeof document === 'undefined') return () => {};
	const early = new Map<HTMLSelectElement, string>();
	for (const select of document.querySelectorAll('form select')) {
		if (!(select instanceof HTMLSelectElement) || select.multiple) continue;
		const rendered = Array.from(select.options).find((o) => o.defaultSelected) ?? select.options[0];
		if (rendered && select.value !== rendered.value) early.set(select, select.value);
	}
	const boxes = new Map<HTMLInputElement, boolean>();
	for (const box of document.querySelectorAll('form input[type="checkbox"], form input[type="radio"]')) {
		if (box instanceof HTMLInputElement && box.checked !== box.defaultChecked) boxes.set(box, box.checked);
	}
	return () => {
		for (const [select, value] of early) {
			if (!select.isConnected || select.value === value) continue;
			select.value = value;
			select.dispatchEvent(new Event('change', { bubbles: true }));
		}
		for (const [box, checked] of boxes) {
			if (!box.isConnected || box.checked === checked) continue;
			box.checked = checked;
			box.dispatchEvent(new Event('change', { bubbles: true }));
		}
		early.clear();
		boxes.clear();
	};
}
