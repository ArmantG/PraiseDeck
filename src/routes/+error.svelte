<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import Icon from '#lib/components/Icon.svelte';
</script>

<svelte:head>
	<title>PraiseDeck — Something went wrong</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-bg p-6 text-ink">
	<section
		class="w-full max-w-lg rounded-lg border border-border bg-surface-raised p-6 shadow-(--shadow-overlay)"
	>
		<div class="flex items-center gap-3">
			<BrandMark size="md" />
			<div>
				<span class="ds-pill tone-danger">
					<Icon name="alert-triangle" size={14} />
					<span>Status {page.status}</span>
				</span>
				<h1 class="mt-1.5 text-headline font-bold text-ink">Could not open this view</h1>
			</div>
		</div>

		<p class="mt-4 rounded-md border border-border bg-surface p-3 text-body text-ink-muted">
			{page.error?.message || 'An unexpected error occurred while loading this screen.'}
		</p>

		<div class="mt-5 flex flex-wrap gap-2">
			<a href={resolve('')} class="ds-btn-primary">
				<Icon name="home" size={16} />
				<span>Return to Home</span>
			</a>
			<a href={resolve('runner')} class="ds-btn-neutral">
				<Icon name="play" size={16} />
				<span>Open Service Runner</span>
			</a>
		</div>
	</section>
</div>
