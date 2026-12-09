<script lang="ts">
	import ToastEvent from '#lib/components/ToastEvent.svelte';

	type ErrorPersistence = 'persistent' | 'transient';
	type MessageType = 'info' | 'success' | 'warning';

	let {
		error = '',
		message = '',
		errorPersistence = 'transient',
		errorKey,
		messageType = 'success'
	}: {
		error?: string;
		message?: string;
		errorPersistence?: ErrorPersistence;
		errorKey?: string;
		messageType?: MessageType;
	} = $props();

	const keyedError = $derived(errorKey ? `${errorKey}:${error}` : error);
</script>

{#if error}
	{#key keyedError}
		<ToastEvent
			kind="error"
			message={error}
			{errorPersistence}
			errorKey={errorKey ? keyedError : undefined}
		/>
	{/key}
{/if}

{#if message}
	{#key `${messageType}:${message}`}
		<ToastEvent kind={messageType} {message} />
	{/key}
{/if}
