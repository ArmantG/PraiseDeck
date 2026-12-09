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
	<section class="ds-card p-5" aria-labelledby="first-run-title">
		<div class="flex items-start justify-between gap-3">
			<div>
				<h3 id="first-run-title" class="text-title font-bold text-ink">Welcome to PraiseDeck</h3>
				<p class="mt-0.5 text-body text-ink-muted">
					The King James Bible is already installed. Four steps to be ready for Sunday:
				</p>
			</div>
			<Button size="sm" variant="neutral" onclick={dismiss}>Dismiss</Button>
		</div>
		<ol class="mt-4 grid list-none gap-3 p-0 text-body text-ink sm:grid-cols-2">
			<li class="flex items-start gap-2.5">
				<span
					class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-soft text-label font-bold text-primary"
					aria-hidden="true"
				>
					1
				</span>
				<span>
					<a class="font-semibold text-primary hover:underline" href={resolve('songs/import')}>
						Import songs
					</a> (SongSelect, OpenLyrics, ChordPro, or 30 starter hymns) or add your own.
				</span>
			</li>
			<li class="flex items-start gap-2.5">
				<span
					class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-soft text-label font-bold text-primary"
					aria-hidden="true"
				>
					2
				</span>
				<span>
					{hasServices ? 'Open a service below' : 'Create a service below'} (a template or the demo service
					is the quickest start).
				</span>
			</li>
			<li class="flex items-start gap-2.5">
				<span
					class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-soft text-label font-bold text-primary"
					aria-hidden="true"
				>
					3
				</span>
				<span>
					In the runner, press <strong>Rehearse</strong> to practise without touching the projector.
				</span>
			</li>
			<li class="flex items-start gap-2.5">
				<span
					class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-soft text-label font-bold text-primary"
					aria-hidden="true"
				>
					4
				</span>
				<span>
					Open <a class="font-semibold text-primary hover:underline" href={resolve('readiness')}>
						Readiness
					</a> to pick the projector display and run pre-service checks.
				</span>
			</li>
		</ol>
	</section>
{/if}
