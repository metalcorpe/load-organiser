<script lang="ts">
	import Compass from '@lucide/svelte/icons/compass';
	import Book from '@lucide/svelte/icons/book';
	import Users from '@lucide/svelte/icons/users';
	import User from '@lucide/svelte/icons/user';
	import type { NavIcon } from '#lib/navigation.ts';

	// One Lucide icon per tab, each imported on its own (never the barrel). Decorative: the tab's
	// label names it.
	let { name, size = 24 }: { name: NavIcon; size?: number } = $props();
	const Icon = $derived(
		name === 'explore' ? Compass : name === 'logbook' ? Book : name === 'friends' ? Users : User
	);
</script>

<Icon {size} strokeWidth={1.8} aria-hidden="true" focusable="false" style="flex: none" />
