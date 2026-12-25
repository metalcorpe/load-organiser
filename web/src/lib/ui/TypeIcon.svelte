<script lang="ts">
	import Plane from '@lucide/svelte/icons/plane';
	import Tent from '@lucide/svelte/icons/tent';
	import GraduationCap from '@lucide/svelte/icons/graduation-cap';
	import Flag from '@lucide/svelte/icons/flag';

	/** The listing type's icon, so the type never depends on its colour alone. Decorative. */
	let { category, size = 15 }: { category: string; size?: number } = $props();
	const Icon = $derived(
		category === 'boogie' ? Plane : category === 'camp' ? Tent : category === 'course' ? GraduationCap : Flag
	);
</script>

<Icon {size} aria-hidden="true" focusable="false" />
