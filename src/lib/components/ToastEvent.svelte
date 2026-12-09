<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		dismissKeyedToast,
		showInfoToast,
		showPersistentError,
		showSuccessToast,
		showTransientError,
		showWarningToast
	} from '#lib/toast.ts';

	type ToastKind = 'error' | 'info' | 'success' | 'warning';
	type ErrorPersistence = 'persistent' | 'transient';

	let {
		kind,
		message,
		errorPersistence = 'transient',
		errorKey
	}: {
		kind: ToastKind;
		message: string;
		errorPersistence?: ErrorPersistence;
		errorKey?: string;
	} = $props();

	onMount(() => {
		if (kind === 'error') {
			if (errorPersistence === 'persistent') {
				showPersistentError(message, errorKey);
			} else {
				showTransientError(message);
			}
		} else if (kind === 'warning') {
			showWarningToast(message);
		} else if (kind === 'info') {
			showInfoToast(message);
		} else {
			showSuccessToast(message);
		}
	});

	onDestroy(() => {
		if (kind === 'error' && errorPersistence === 'persistent' && errorKey) {
			dismissKeyedToast(errorKey);
		}
	});
</script>
