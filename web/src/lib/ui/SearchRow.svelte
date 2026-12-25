<script lang="ts">
	let {
		id,
		name = 'q',
		label,
		placeholder,
		maxlength,
		defaultValue = ''
	}: {
		id: string;
		name?: string;
		label: string;
		placeholder: string;
		maxlength: number;
		/** The text in the box on load (also what was typed before the page became interactive). */
		defaultValue?: string;
	} = $props();
</script>

<!-- A visible name: the placeholder is cut short on a small phone. -->
<label class="search-label" for={id}>{label}</label>
<div class="flex gap-2">
	<input
		{id}
		{name}
		type="search"
		{maxlength}
		{placeholder}
		{defaultValue}
		autocomplete="off"
		class="min-h-[44px] min-w-0 flex-1 rounded-[9px] border border-field-line bg-field px-3 py-2 text-fg [font:inherit]"
	/>
	<button class="btn preset-tonal" type="submit">Search</button>
</div>
