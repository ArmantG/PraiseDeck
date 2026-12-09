<script lang="ts">
	import { onMount } from 'svelte';
	import { tryElectron } from '#lib/electron.ts';
	import { serviceStore } from '#lib/stores/service.svelte.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import type { DiagnosticsReport, OperationResult } from '#lib/types.ts';

	let diagnostics = $state<DiagnosticsReport | null>(null);
	let message = $state('');
	let error = $state('');
	let isBusy = $state(false);

	onMount(() => {
		void loadDiagnostics();
	});

	async function loadDiagnostics() {
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'Diagnostics are available in the desktop app.';
			return;
		}
		try {
			diagnostics = await api.ops.diagnostics();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load diagnostics.';
		}
	}

	async function runOperation(operation: () => Promise<OperationResult>, refresh = true) {
		isBusy = true;
		error = '';
		message = '';
		try {
			const result = await operation();
			if (result.success) {
				message = result.path ? `${result.message} ${result.path}` : result.message;
				if (refresh) await loadDiagnostics();
			} else {
				message = result.message;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Operation failed.';
		} finally {
			isBusy = false;
		}
	}

	async function backupDatabase() {
		const api = tryElectron();
		if (!api) return;
		await runOperation(() => api.ops.backupDatabase());
	}

	async function backupLibrary() {
		const api = tryElectron();
		if (!api) return;
		await runOperation(() => api.ops.backupLibrary());
	}

	async function restoreDatabase() {
		const api = tryElectron();
		if (!api) return;
		await runOperation(() => api.ops.restoreDatabase(), false);
	}

	async function exportService() {
		const api = tryElectron();
		if (!api || !serviceStore.currentService) {
			error = 'Open a service before exporting a service bundle.';
			return;
		}
		await runOperation(() => api.ops.exportService(serviceStore.currentService!.id));
	}

	async function importService() {
		const api = tryElectron();
		if (!api) return;
		await runOperation(() => api.ops.importService());
	}

	async function importSongsText() {
		const api = tryElectron();
		if (!api) return;
		await runOperation(() => api.ops.importSongsText());
	}

	async function copyDiagnostics() {
		const api = tryElectron();
		if (!api) return;
		await runOperation(() => api.ops.copyDiagnostics());
	}

	async function openProjectLink(target: 'sponsor' | 'paystack' | 'repository') {
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'External project links open in the desktop app.';
			return;
		}
		try {
			await api.updates.openProjectLink(target);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not open link.';
		}
	}
</script>

<div class="flex h-full flex-col">
	<ToastRelay {error} {message} messageType="info" />

	<div class="ds-page-header">
		<div>
			<h2 class="text-headline font-bold text-ink">Diagnostics and backups</h2>
			<p class="mt-0.5 text-body text-ink-muted">
				Back up data, move service bundles, import song text, and copy support diagnostics.
			</p>
		</div>
		<Button variant="neutral" onclick={loadDiagnostics} disabled={isBusy}>
			<Icon name="refresh" size={15} />
			<span>Refresh</span>
		</Button>
	</div>

	<div class="flex-1 overflow-auto p-6">
		<div class="mx-auto max-w-5xl space-y-5">
			{#if isBusy}
				<div role="status" class="ds-card flex items-center gap-2.5 p-3.5 text-body text-ink">
					<Icon name="clock" size={16} class="text-primary" />
					<span>Working… Keep PraiseDeck open until this finishes.</span>
				</div>
			{/if}
			<div class="grid gap-4 lg:grid-cols-2">
				<section class="ds-card flex flex-col justify-between p-5">
					<div>
						<h3 class="text-title font-bold text-ink">Data safety</h3>
						<p class="mt-1 text-body text-ink-muted">
							A church backup includes all services, songs, Bibles, and linked media and subtitles.
							Missing files must be relinked first. Restore checks checksums and saves the current
							database before replacing it.
						</p>
					</div>
					<div class="mt-4 flex flex-wrap gap-2">
						<Button variant="primary" onclick={backupLibrary} disabled={isBusy}>
							<Icon name="download" size={15} />
							<span>Export church backup</span>
						</Button>
						<Button variant="neutral" onclick={backupDatabase} disabled={isBusy}>
							<span>Export database only</span>
						</Button>
						<Button variant="danger" onclick={restoreDatabase} disabled={isBusy}>
							<Icon name="upload" size={15} />
							<span>Restore backup</span>
						</Button>
					</div>
				</section>

				<section class="ds-card flex flex-col justify-between p-5">
					<div>
						<h3 class="text-title font-bold text-ink">Move services and songs</h3>
						<p class="mt-1 text-body text-ink-muted">
							Export the loaded service, import a service bundle, or import simple song text files.
						</p>
					</div>
					<div class="mt-4 flex flex-wrap gap-2">
						<Button
							variant="primary"
							onclick={exportService}
							disabled={isBusy || !serviceStore.currentService}
						>
							<Icon name="download" size={15} />
							<span>Export loaded service</span>
						</Button>
						<Button variant="neutral" onclick={importService} disabled={isBusy}>
							<Icon name="upload" size={15} />
							<span>Import service</span>
						</Button>
						<Button variant="neutral" onclick={importSongsText} disabled={isBusy}>
							<Icon name="file-text" size={15} />
							<span>Import songs</span>
						</Button>
					</div>
				</section>
			</div>

			<section class="ds-card p-5">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h3 class="text-title font-bold text-ink">Support diagnostics</h3>
						<p class="mt-1 text-body text-ink-muted">
							Copy runtime, display routing, database, and library telemetry for troubleshooting.
						</p>
					</div>
					<Button variant="neutral" onclick={copyDiagnostics} disabled={isBusy}>
						<Icon name="copy" size={15} />
						<span>Copy diagnostics</span>
					</Button>
				</div>

				{#if diagnostics}
					<div class="mt-4 grid gap-3 md:grid-cols-2">
						<div class="rounded-md border border-border bg-bg p-3">
							<p class="text-xs font-semibold tracking-wide text-ink-muted uppercase">Runtime</p>
							<p class="mt-1 text-body font-medium text-ink">
								{diagnostics.platform} · {diagnostics.isPackaged ? 'packaged' : 'development'} · v{diagnostics.appVersion}
							</p>
						</div>
						<div class="rounded-md border border-border bg-bg p-3">
							<p class="text-xs font-semibold tracking-wide text-ink-muted uppercase">Output</p>
							<p class="mt-1 text-body font-medium text-ink">
								{diagnostics.outputState.liveWindowOpen ? 'Window open' : 'Window closed'} ·
								{diagnostics.outputState.mode} ·
								{diagnostics.outputState.actualDisplayLabel ??
									diagnostics.outputState.targetDisplayLabel ??
									'no display selected'}
								{#if diagnostics.outputState.displayDisconnected}
									<span class="ms-1 text-danger">(disconnected)</span>
								{/if}
							</p>
						</div>
						{#if diagnostics.outputState.mediaPlayback?.error}
							<div class="rounded-md border border-danger/35 bg-danger-soft p-3 md:col-span-2">
								<p class="text-xs font-semibold tracking-wide text-danger uppercase">
									Last media error
								</p>
								<p class="mt-1 text-body text-danger">
									{diagnostics.outputState.mediaPlayback.error}
								</p>
							</div>
						{/if}
						<div class="rounded-md border border-border bg-bg p-3 md:col-span-2">
							<p class="text-xs font-semibold tracking-wide text-ink-muted uppercase">Database</p>
							<p class="mt-1 font-mono text-label break-all text-ink">
								{diagnostics.databasePath}
							</p>
						</div>
						<div class="rounded-md border border-border bg-bg p-3 md:col-span-2">
							<p class="text-xs font-semibold tracking-wide text-ink-muted uppercase">Local log</p>
							<p class="mt-1 font-mono text-label break-all text-ink">{diagnostics.logPath}</p>
						</div>
						<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-5 md:col-span-2">
							<div class="rounded-md border border-border bg-bg p-3 text-center">
								<p class="text-headline font-bold text-ink tabular-nums">
									{diagnostics.counts.services}
								</p>
								<p class="text-label text-ink-muted">Services</p>
							</div>
							<div class="rounded-md border border-border bg-bg p-3 text-center">
								<p class="text-headline font-bold text-ink tabular-nums">
									{diagnostics.counts.songs}
								</p>
								<p class="text-label text-ink-muted">Songs</p>
							</div>
							<div class="rounded-md border border-border bg-bg p-3 text-center">
								<p class="text-headline font-bold text-ink tabular-nums">
									{diagnostics.counts.media}
								</p>
								<p class="text-label text-ink-muted">Media</p>
							</div>
							<div class="rounded-md border border-border bg-bg p-3 text-center">
								<p class="text-headline font-bold text-ink tabular-nums">
									{diagnostics.counts.bibles}
								</p>
								<p class="text-label text-ink-muted">Bibles</p>
							</div>
							<div class="rounded-md border border-border bg-bg p-3 text-center">
								<p class="text-headline font-bold text-ink tabular-nums">
									{diagnostics.counts.slideGroups}
								</p>
								<p class="text-label text-ink-muted">Slide groups</p>
							</div>
						</div>
					</div>
				{/if}
			</section>

			<section id="support" class="ds-card scroll-mt-4 p-5">
				<div>
					<h3 class="text-title font-bold text-ink">About and support</h3>
					<p class="mt-1 text-body text-ink-muted">
						PraiseDeck is free and open source, with no paid tiers or support obligations. If it has
						been helpful for your church, you can leave a voluntary tip via Paystack (ZAR / card, no
						account required) or GitHub Sponsors, or view the source on GitHub.
					</p>
				</div>
				<div class="mt-4 flex flex-wrap gap-2">
					<Button variant="neutral" onclick={() => openProjectLink('paystack')}>
						<Icon name="heart" size={15} />
						<span>Support via Paystack</span>
					</Button>
					<Button variant="neutral" onclick={() => openProjectLink('sponsor')}>
						<Icon name="heart" size={15} />
						<span>Sponsor on GitHub</span>
					</Button>
					<Button variant="neutral" onclick={() => openProjectLink('repository')}>
						<Icon name="link" size={15} />
						<span>GitHub repository</span>
					</Button>
				</div>
			</section>
		</div>
	</div>
</div>
