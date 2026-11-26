<script lang="ts">
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<!-- Provider sign-ins always have a confirmed email (design 4), so no banner asks for one. -->
{@render children()}
