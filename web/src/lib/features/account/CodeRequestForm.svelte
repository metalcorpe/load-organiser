<!--
	The form behind FreshConfirmation's "Email me a code" button. It sits outside the form
	that confirms, and the button points at it with `form=`, so Enter in the code field submits
	the confirmation (that form's own first button) instead of asking for another code. Place it
	just before the confirming form.
-->
<script lang="ts">
	let { id, form }: { id: string; form: string } = $props();
</script>

<form id="{id}-send" method="POST" action="?/sendCode">
	<input type="hidden" name="for" value={form} />
</form>
