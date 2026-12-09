<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import { Toasts } from 'svoast';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import { isElectron, tryElectron } from '#lib/electron.ts';
	import { outputStore } from '#lib/output/state.svelte.ts';
	import { serviceStore } from '#lib/stores/service.svelte.ts';
	import type { UpdateInfo } from '#lib/types.ts';
	import './operator.css';

	type OperatorTheme = 'dark' | 'light';
	const themeKey = 'praisedeck:operator-theme';

	let { children } = $props();
	let operatorTheme = $state<OperatorTheme>(readOperatorTheme());
	let desktopChecked = $state(false);
	let desktopReady = $state(false);
	let shellError = $state('');
	let shellNotice = $state('');
	let update = $state<UpdateInfo | null>(null);
	const dismissedKey = 'praisedeck:dismissed-update';

	const liveTitle = $derived(
		outputStore.state.currentSlide?.title ?? outputStore.state.currentSlide?.sectionLabel ?? ''
	);
	const outputDisplayLabel = $derived(
		outputStore.state.actualDisplayLabel ??
			outputStore.state.targetDisplayLabel ??
			'No display selected'
	);
	const hasDisplayMismatch = $derived(
		outputStore.state.liveWindowOpen &&
			outputStore.state.targetDisplayId !== null &&
			outputStore.state.actualDisplayId !== null &&
			outputStore.state.targetDisplayId !== outputStore.state.actualDisplayId
	);

	function readOperatorTheme(): OperatorTheme {
		if (!browser) return 'dark';
		try {
			const stored = localStorage.getItem(themeKey);
			return stored === 'light' || stored === 'classic' ? 'light' : 'dark';
		} catch {
			return 'dark';
		}
	}

	function syncDocumentTheme(theme: OperatorTheme) {
		if (!browser) return;
		document.documentElement.dataset.shellTheme = theme;
	}

	function changeOperatorTheme(event: Event & { currentTarget: HTMLSelectElement }) {
		operatorTheme = event.currentTarget.value === 'light' ? 'light' : 'dark';
		syncDocumentTheme(operatorTheme);
		try {
			localStorage.setItem(themeKey, operatorTheme);
		} catch {
			// The selection still applies for this session if storage is unavailable.
		}
	}

	onMount(() => {
		syncDocumentTheme(operatorTheme);
		desktopReady = isElectron();
		desktopChecked = true;
		void outputStore.init();
		void serviceStore.restoreLastSession();
		void installBundledBible();
		void announcePreviousCrash();
		const timer = setTimeout(() => void checkForUpdate(), 15_000);
		return () => clearTimeout(timer);
	});

	/** First launch: add the bundled King James Version in the background (once). */
	async function installBundledBible() {
		try {
			const result = await tryElectron()?.db.bibles.installBundled();
			if (result) {
				shellNotice = 'King James Version added to your Bible library.';
				window.dispatchEvent(new CustomEvent('praisedeck:bibles-updated'));
			}
		} catch {
			// The Bible page still lets the operator import any Bible XML manually.
		}
	}

	/** Local-only crash handling: nothing is sent anywhere; the operator copies a report themselves. */
	async function announcePreviousCrash() {
		try {
			if (await tryElectron()?.crash.consumeMarker()) {
				shellError =
					'PraiseDeck closed unexpectedly last time. Open Diagnostics and use Copy report to send it to the developer.';
			}
		} catch {
			// Best-effort only.
		}
	}

	async function checkForUpdate() {
		try {
			const found = await tryElectron()?.updates.check();
			if (found && localStorage.getItem(dismissedKey) !== found.latest) update = found;
		} catch {
			// Update notices are best-effort; stay quiet when offline.
		}
	}

	function dismissUpdate() {
		if (update) {
			try {
				localStorage.setItem(dismissedKey, update.latest);
			} catch {
				// Ignore storage failures.
			}
		}
		update = null;
	}

	async function openDownload() {
		if (!update) return;
		try {
			await tryElectron()?.updates.openDownload(update.url);
		} catch {
			shellError = 'Could not open the download page.';
		}
	}

	async function openSponsor() {
		try {
			const api = tryElectron();
			if (!api) {
				shellError = 'Open GitHub Sponsors from the desktop app.';
				return;
			}
			await api.updates.openProjectLink('sponsor');
		} catch {
			shellError = 'Could not open the GitHub Sponsors page.';
		}
	}

	async function runOutputCommand(action: () => Promise<void>, fallback: string) {
		shellError = '';
		try {
			await action();
		} catch (err) {
			shellError = err instanceof Error ? err.message : fallback;
		}
	}

	async function handleTestOutput() {
		await runOutputCommand(
			() => serviceStore.setOutputMode('test-pattern'),
			'Could not display the test pattern.'
		);
	}

	async function handleFullscreen() {
		const api = tryElectron();
		if (!api) return;
		await runOutputCommand(async () => {
			await api.displays.setFullscreen(!outputStore.state.isFullscreen);
			await outputStore.refreshState();
		}, 'Could not toggle output fullscreen.');
	}
</script>

<svelte:head><title>PraiseDeck</title></svelte:head>

<a href="#main-content" class="ds-skip-link">Skip to main content</a>

<div
	data-operator-theme={operatorTheme}
	class="fixed inset-0 flex flex-col overflow-clip bg-bg text-ink"
>
	<ToastRelay
		error={desktopChecked && !desktopReady
			? 'Desktop features are offline in this browser preview. Launch PraiseDeck or run pnpm dev:electron to use songs, services, media, Bible import, and output windows.'
			: ''}
		errorPersistence="persistent"
		errorKey="desktop-offline"
	/>
	<ToastRelay error={shellError} message={shellNotice} />

	{#if update}
		<div
			role="status"
			class="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-primary-soft px-4 py-2 text-label text-ink"
		>
			<span class="min-w-0 flex-1">
				PraiseDeck {update.latest} is available (you have {update.current}). Download it, then
				replace the installed app after your service.
			</span>
			<Button size="sm" variant="primary" onclick={openDownload}>Download</Button>
			<Button size="sm" variant="neutral" onclick={dismissUpdate}>Dismiss</Button>
		</div>
	{/if}

	<!-- Top operator console bar -->
	<header
		class="operator-toolbar flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-raised px-4 py-2.5 shadow-(--surface-highlight)"
	>
		<div class="flex min-w-0 items-center gap-3">
			<a href={resolve('')} class="flex min-w-0 items-center gap-2.5 no-underline">
				<BrandMark size="sm" class="operator-mark" />
				<h1 class="text-headline font-bold tracking-tight text-ink">PraiseDeck</h1>
			</a>
			<span class="h-5 w-px bg-border" aria-hidden="true"></span>
			{#if outputStore.state.liveWindowOpen}
				<StatusBadge mode={outputStore.state.mode} label={liveTitle || undefined} />
			{:else}
				<span class="ds-output-status is-error">
					<b>No output</b>
					<span>Window closed</span>
				</span>
			{/if}
			{#if outputStore.state.displayDisconnected}
				<a href={resolve('output/setup')} class="ds-pill tone-danger no-underline">
					<Icon name="alert-triangle" size={13} />
					<span>Display disconnected</span>
				</a>
			{:else if hasDisplayMismatch}
				<a href={resolve('output/setup')} class="ds-pill tone-ready no-underline">
					<Icon name="monitor" size={13} />
					<span>Output on {outputStore.state.actualDisplayLabel}</span>
				</a>
			{/if}
		</div>

		<div class="operator-output-actions flex flex-wrap items-center justify-end gap-2">
			{#if outputStore.state.liveWindowOpen}
				<span class="operator-display-label ds-pill">
					<Icon name="monitor" size={13} />
					<span>{outputDisplayLabel}</span>
				</span>
				<Button
					variant="neutral"
					onclick={() =>
						runOutputCommand(() => outputStore.focusWindow(), 'Could not focus output window.')}
				>
					<Icon name="eye" size={15} />
					<span>Focus output</span>
				</Button>
				<Button
					variant="neutral"
					onclick={() =>
						runOutputCommand(
							() => serviceStore.closeOutputWindow(),
							'Could not close output window.'
						)}
				>
					<Icon name="x" size={15} />
					<span>Close output</span>
				</Button>
				<Button variant="neutral" onclick={handleFullscreen}>
					<Icon name={outputStore.state.isFullscreen ? 'minimize' : 'maximize'} size={15} />
					<span>{outputStore.state.isFullscreen ? 'Exit fullscreen' : 'Go fullscreen'}</span>
				</Button>
			{:else}
				<Button
					variant="neutral"
					onclick={() =>
						runOutputCommand(() => outputStore.openWindow(), 'Could not open output window.')}
				>
					<Icon name="monitor" size={15} />
					<span>Open output</span>
				</Button>
			{/if}
			<Button variant="neutral" onclick={handleTestOutput}>
				<Icon name="sliders" size={15} />
				<span>Test output</span>
			</Button>
			<a href={resolve('output/setup')} class="ds-btn-neutral">
				<Icon name="wrench" size={15} />
				<span>Output setup</span>
			</a>
		</div>
	</header>

	<!-- Body: nav rail + content -->
	<div class="flex min-h-0 flex-1 overflow-hidden">
		<aside
			class="operator-rail flex w-56 shrink-0 flex-col overflow-y-auto border-r border-chrome-border bg-chrome"
		>
			<Nav />
			<div class="operator-rail-footer mt-auto grid gap-3 border-t border-chrome-border p-4">
				<label class="operator-theme-picker grid gap-2 text-label">
					<span>App theme</span>
					<select value={operatorTheme} onchange={changeOperatorTheme}>
						<option value="dark">Dark</option>
						<option value="light">Light</option>
					</select>
				</label>
				<button
					type="button"
					class="operator-sponsor-link flex min-h-8.5 w-full items-center gap-2 rounded-md border border-transparent px-2.5 py-1.5 text-left text-label transition-colors"
					onclick={openSponsor}
				>
					<Icon name="heart" size={14} />
					<span>Support PraiseDeck</span>
				</button>
			</div>
		</aside>
		<main id="main-content" tabindex="-1" class="min-w-0 flex-1 overflow-auto focus:outline-none">
			{@render children()}
		</main>
	</div>
	<Toasts position="top-right" animation={{ start: 0.96, opacity: 0, duration: 160 }} />
</div>
