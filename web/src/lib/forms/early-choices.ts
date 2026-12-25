/**
 * Choices made in a select before the app loads (a slow phone) survive hydration.
 *
 * Svelte keeps text typed before hydration and radios clicked before it, but a select bound to
 * a store (`bind:value={$form.x}`) is set back to the store's value as the page becomes
 * interactive, so the choice would be lost and the old value saved. The root layout calls
 * `rememberChoices()` while its script first runs (before any page hydrates) and the returned
 * function once everything has mounted: each select still in the page whose value was changed
 * since the server rendered it gets that value back, with a `change` event so its binding
 * (and any form store) follows.
 */
export function rememberChoices(): () => void {
	if (typeof document === 'undefined') return () => {};
	const early = new Map<HTMLSelectElement, string>();
	for (const select of document.querySelectorAll('select')) {
		if (select.multiple) continue;
		const rendered = Array.from(select.options).find((o) => o.defaultSelected) ?? select.options[0];
		if (rendered && select.value !== rendered.value) early.set(select, select.value);
	}
	return () => {
		for (const [select, value] of early) {
			if (!select.isConnected || select.value === value) continue;
			select.value = value;
			select.dispatchEvent(new Event('change', { bubbles: true }));
		}
	};
}
