<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { outputStore } from '#lib/output/state.svelte.ts';

	type NavItem = {
		href:
			| ''
			| 'runner'
			| 'readiness'
			| 'songs'
			| 'bible'
			| 'media'
			| 'slides'
			| 'output/setup'
			| 'diagnostics';
		label: string;
		icon: IconName;
	};

	const navGroups: { heading: string; items: readonly NavItem[] }[] = [
		{
			heading: 'Service',
			items: [
				{ href: '', label: 'Home', icon: 'home' },
				{ href: 'runner', label: 'Service Runner', icon: 'play' },
				{ href: 'readiness', label: 'Readiness', icon: 'shield-check' }
			]
		},
		{
			heading: 'Libraries',
			items: [
				{ href: 'songs', label: 'Songs', icon: 'music' },
				{ href: 'bible', label: 'Bible', icon: 'book-open' },
				{ href: 'media', label: 'Media', icon: 'film' },
				{ href: 'slides', label: 'Slides', icon: 'layers' }
			]
		},
		{
			heading: 'Console',
			items: [
				{ href: 'output/setup', label: 'Output Setup', icon: 'monitor' },
				{ href: 'diagnostics', label: 'Diagnostics', icon: 'wrench' }
			]
		}
	];

	const isActive = (href: string) => {
		if (href === '') return page.url.pathname === '/';
		return page.url.pathname.startsWith(`/${href}`);
	};

	const isLiveActive = $derived(
		outputStore.state.liveWindowOpen && outputStore.state.mode === 'live'
	);
	const isDisplayDisconnected = $derived(outputStore.state.displayDisconnected);
</script>

<nav aria-label="Main" class="flex shrink-0 flex-col gap-4 p-3">
	{#each navGroups as group (group.heading)}
		<div class="flex flex-col gap-1">
			<p class="operator-nav-section-label px-2.5 pb-1">{group.heading}</p>
			{#each group.items as item (item.href)}
				<a
					href={resolve(item.href)}
					aria-current={isActive(item.href) ? 'page' : undefined}
					class="operator-nav-link flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-body font-semibold transition-colors"
				>
					<span class="operator-nav-icon grid h-7 w-7 shrink-0 place-items-center rounded-sm">
						<Icon name={item.icon} size={16} />
					</span>
					<span class="min-w-0 flex-1 truncate">{item.label}</span>
					{#if item.href === 'runner' && isLiveActive}
						<span class="ds-live-dot is-pulsing" aria-hidden="true"></span>
					{:else if item.href === 'output/setup' && isDisplayDisconnected}
						<span class="h-2 w-2 shrink-0 rounded-full bg-danger" aria-hidden="true"></span>
					{/if}
				</a>
			{/each}
		</div>
	{/each}
</nav>
