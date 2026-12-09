<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';

	const KEY = 'praisedeck:first-run-dismissed';
	let { hasServices }: { hasServices: boolean } = $props();
	let dismissed = $state(true);

	onMount(() => {
		try {
			dismissed = localStorage.getItem(KEY) === '1';
		} catch {
			dismissed = false;
		}
	});

	function dismiss() {
		dismissed = true;
		try {
			localStorage.setItem(KEY, '1');
		} catch {
			// Ignore storage failures; the guide just returns next launch.
		}
	}
</script>

{#if !dismissed}
	<section
		class="mx-4 mt-3 rounded-lg border border-border bg-surface-raised p-4"
		aria-labelledby="first-run-title"
	>
		<div class="flex items-start justify-between gap-3">
			<div>
				<h3 id="first-run-title" class="text-title font-bold text-ink">Welcome to PraiseDeck</h3>
				<p class="mt-0.5 text-body text-ink-muted">
					The King James Bible is already installed. Four steps to be ready for Sunday:
				</p>
			</div>
			<Button variant="neutral" onclick={dismiss}>Dismiss</Button>
		</div>
		<ol class="mt-3 grid list-decimal gap-1.5 pl-5 text-body text-ink">
			<li>
				<a class="underline" href={resolve('songs/import')}>Import your songs</a> or add them one by one.
			</li>
			<li>
				{hasServices ? 'Open a service below' : 'Create a service below'} (a template or the demo service
				is the quickest start).
			</li>
			<li>
				In the runner, press <strong>Rehearse</strong> to practise without touching the projector.
			</li>
			<li>
				Open <a class="underline" href={resolve('readiness')}>Readiness</a> to pick the projector display
				and run the pre-service checks.
			</li>
		</ol>
	</section>
{/if}
