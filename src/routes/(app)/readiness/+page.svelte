<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import type { Path } from '$app/types';
	import { tryElectron } from '#lib/electron.ts';
	import { generateItemSlides, serviceStore } from '#lib/stores/service.svelte.ts';
	import { measureSlideFit } from '#lib/utils/measure-slide-fit.ts';
	import { outputStore } from '#lib/output/state.svelte.ts';
	import { basenameFromPath, extensionFromPath } from '#lib/utils/file-path.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import type { PreflightCheck, PreflightReport } from '#lib/types.ts';

	let report = $state<PreflightReport | null>(null);
	let message = $state('');
	let error = $state('');
	let isLoading = $state(false);
	let measuredCount = $state(0);
	let totalSlides = $state(0);
	let fitIssues = $state<{ itemId: string; title: string; index: number; reason: string }[]>([]);
	let currentRun: AbortController | undefined;

	onMount(() => {
		void outputStore.init();
		void runPreflight();
		return () => currentRun?.abort();
	});

	async function runPreflight() {
		currentRun?.abort();
		const controller = new AbortController();
		currentRun = controller;
		const api = tryElectron();
		message = '';
		error = '';
		if (!api) {
			error = 'Readiness checks are available in the desktop app.';
			return;
		}
		isLoading = true;
		report = null;
		fitIssues = [];
		measuredCount = 0;
		totalSlides = 0;
		try {
			// Session restoration may still be loading when this route mounts directly.
			await serviceStore.restoreLastSession();
			const checked = await api.ops.preflight(serviceStore.currentService?.id ?? null);
			const [service, themes] = await Promise.all([
				checked.serviceId ? api.db.services.get(checked.serviceId) : Promise.resolve(null),
				api.db.themes.list()
			]);
			controller.signal.throwIfAborted();
			const slides = (service?.items ?? [])
				.flatMap((item) =>
					generateItemSlides(item, themes).map((slide, index) => ({
						slide,
						index,
						itemId: item.id,
						title: item.snapshot_title ?? item.song?.title ?? 'Untitled'
					}))
				)
				.filter(({ slide }) => slide.type === 'text' || slide.type === 'bible');
			totalSlides = slides.length;
			const issues: typeof fitIssues = [];
			for (const entry of slides) {
				const fit = await measureSlideFit(entry.slide, controller.signal);
				const empty = !entry.slide.body?.trim();
				if (empty || fit.overflow || fit.fontSize < 28)
					issues.push({
						itemId: entry.itemId,
						title: entry.title,
						index: entry.index,
						reason: empty
							? 'This slide has no text.'
							: fit.overflow
								? 'Text exceeds the safe area.'
								: `Text fits at ${Math.round(fit.fontSize)} px, which may be difficult to read. Use fewer words or larger type.`
					});
				measuredCount++;
			}
			const fitCheck: PreflightCheck = {
				id: 'slide-readability',
				label: 'Slide readability',
				status: issues.length ? 'warn' : 'pass',
				message: `${slides.length} text ${slides.length === 1 ? 'slide' : 'slides'} measured with their actual fonts and margins. ${issues.length ? `${issues.length} ${issues.length === 1 ? 'needs' : 'need'} attention below.` : 'All fit at a readable size.'}`
			};
			const checks = checked.checks.map((check) => (check.id === fitCheck.id ? fitCheck : check));
			fitIssues = issues;
			report = {
				...checked,
				checks,
				overallStatus: checks.some((check) => check.status === 'fail')
					? 'fail'
					: checks.some((check) => check.status === 'warn')
						? 'warn'
						: 'pass'
			};
		} catch (err) {
			if (controller.signal.aborted) return;
			error = err instanceof Error ? err.message : 'Could not run readiness checks.';
		} finally {
			if (currentRun === controller) isLoading = false;
		}
	}

	async function reviewSlide(itemId: string, index: number) {
		await serviceStore.refreshCurrentService();
		serviceStore.selectItem(itemId);
		serviceStore.selectSlide(index);
		await goto(resolve('runner'));
	}

	function itemTypeForPath(filePath: string): 'image' | 'video' | 'audio' {
		const ext = extensionFromPath(filePath);
		if (['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext)) return 'video';
		if (['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) return 'audio';
		return 'image';
	}

	async function relinkMissing(missing: NonNullable<PreflightReport['missingMedia']>[number]) {
		const api = tryElectron();
		message = '';
		error = '';
		if (!api) {
			error = 'Run the desktop app to relink media.';
			return;
		}
		try {
			const filePath = await api.media.pickFile({ kind: 'media' });
			if (!filePath) return;
			if (missing.mediaId) {
				await api.db.media.relink(missing.mediaId, filePath);
			} else if (missing.serviceItemId) {
				await api.db.serviceItems.update(missing.serviceItemId, {
					item_type: itemTypeForPath(filePath),
					snapshot_title: basenameFromPath(filePath),
					custom_data: JSON.stringify({ filePath })
				});
			}
			if (serviceStore.currentService) {
				const fresh = await api.db.services.get(serviceStore.currentService.id);
				if (fresh) await serviceStore.loadService(fresh);
			}
			message = `Relinked ${missing.name}.`;
			await runPreflight();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not relink that media file.';
		}
	}

	function updateServiceBackgroundPath(
		itemCustomData: string | null,
		slideIndex: number | null,
		filePath: string
	) {
		const data = itemCustomData ? JSON.parse(itemCustomData) : {};
		if (!Array.isArray(data.slides) || slideIndex === null) return null;
		const slide = data.slides[slideIndex];
		if (!slide || typeof slide !== 'object') return null;
		slide.theme = {
			...(slide.theme && typeof slide.theme === 'object' ? slide.theme : {}),
			background_image_path: filePath
		};
		return JSON.stringify(data);
	}

	async function relinkMissingBackground(
		missing: NonNullable<PreflightReport['missingBackgrounds']>[number]
	) {
		const api = tryElectron();
		message = '';
		error = '';
		if (!api) {
			error = 'Run the desktop app to relink slide backgrounds.';
			return;
		}
		try {
			const filePath = await api.media.pickFile({
				filters: [
					{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] },
					{ name: 'All Files', extensions: ['*'] }
				]
			});
			if (!filePath) return;
			if (missing.source === 'library' && missing.slideId) {
				await api.db.slideGroups.relinkBackground(missing.slideId, filePath);
			} else if (missing.source === 'service' && missing.serviceItemId) {
				const item = serviceStore.items.find((entry) => entry.id === missing.serviceItemId);
				const customData = updateServiceBackgroundPath(
					item?.custom_data ?? null,
					missing.slideIndex,
					filePath
				);
				if (!customData) throw new Error('Could not update that service slide background.');
				await api.db.serviceItems.update(missing.serviceItemId, { custom_data: customData });
			}
			if (serviceStore.currentService) {
				const fresh = await api.db.services.get(serviceStore.currentService.id);
				if (fresh) await serviceStore.loadService(fresh);
			}
			message = `Relinked ${missing.name}.`;
			await runPreflight();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not relink that background image.';
		}
	}

	function statusPillClass(status: string) {
		if (status === 'pass') return 'ds-pill tone-live';
		if (status === 'warn') return 'ds-pill tone-ready';
		return 'ds-pill tone-danger';
	}

	async function openOutputAndRefresh() {
		try {
			await outputStore.openWindow();
			await runPreflight();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not open output window.';
		}
	}

	const checkCounts = $derived.by(() => {
		const checks = report?.checks ?? [];
		return {
			total: Math.max(1, checks.length),
			pass: checks.filter((check) => check.status === 'pass').length,
			warn: checks.filter((check) => check.status === 'warn').length,
			fail: checks.filter((check) => check.status === 'fail').length
		};
	});
</script>

<div class="flex h-full flex-col">
	<ToastRelay {error} {message} />

	<div class="ds-page-header">
		<div>
			<h2 class="text-headline font-bold text-ink">Sunday readiness</h2>
			<p class="mt-0.5 text-body text-ink-muted">
				Check the loaded service, output window, display routing, Bible, and linked media before
				going live.
			</p>
		</div>
		<Button variant="primary" onclick={runPreflight} disabled={isLoading}>
			<Icon name="shield-check" size={15} />
			<span>{isLoading ? `Checking ${measuredCount} / ${totalSlides}` : 'Run checks'}</span>
		</Button>
	</div>

	<div class="flex-1 overflow-auto p-6">
		<div class="mx-auto max-w-5xl">
			{#if isLoading}
				<div role="status" class="ds-card mb-5 flex items-center gap-3 p-4 text-body text-ink">
					<Icon name="clock" size={18} class="text-primary" />
					<span>
						Measuring slides with bundled projection fonts ({measuredCount} / {totalSlides})…
					</span>
				</div>
			{/if}
			{#if report}
				<section class="ds-card mb-5 p-5">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<div>
							<p class="text-xs font-semibold tracking-wide text-ink-muted uppercase">
								Overall status
							</p>
							<h3 class="mt-0.5 text-headline font-bold text-ink">
								{report.overallStatus === 'pass'
									? 'Ready for service'
									: report.overallStatus === 'warn'
										? 'Needs attention'
										: 'Not ready'}
							</h3>
							<p class="mt-0.5 text-body text-ink-muted">
								{report.serviceName ?? 'No loaded service'} · Checked {new Date(
									report.generatedAt
								).toLocaleString()}
							</p>
						</div>
						<span class="{statusPillClass(report.overallStatus)} px-3 py-1.5 text-label">
							<Icon name={report.overallStatus === 'pass' ? 'check' : 'alert-triangle'} size={14} />
							<span>{report.overallStatus.toUpperCase()}</span>
						</span>
					</div>

					<!-- Proportion bar -->
					<div class="mt-4 flex h-2 overflow-hidden rounded-full bg-surface" aria-hidden="true">
						<div
							class="bg-live"
							style="width: {(checkCounts.pass / checkCounts.total) * 100}%;"
						></div>
						<div
							class="bg-ready"
							style="width: {(checkCounts.warn / checkCounts.total) * 100}%;"
						></div>
						<div
							class="bg-danger"
							style="width: {(checkCounts.fail / checkCounts.total) * 100}%;"
						></div>
					</div>

					<div class="mt-4 flex flex-wrap items-center gap-2 text-label">
						<span class="ds-pill tone-live">{checkCounts.pass} pass</span>
						<span class="ds-pill tone-ready">{checkCounts.warn} warn</span>
						<span class="ds-pill tone-danger">{checkCounts.fail} fail</span>
						<div class="ms-auto flex flex-wrap gap-2">
							{#if !outputStore.state.liveWindowOpen}
								<Button size="sm" variant="danger" onclick={openOutputAndRefresh}>
									<Icon name="monitor" size={14} />
									<span>Open output now</span>
								</Button>
							{/if}
							<a href={resolve('output/setup')} class="ds-btn-neutral ds-btn-sm">
								<Icon name="sliders" size={14} />
								<span>Projector setup</span>
							</a>
						</div>
					</div>
				</section>

				<div class="grid gap-3 lg:grid-cols-2">
					{#each report.checks as check (check.id)}
						<section class="ds-card flex flex-col justify-between p-4">
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0">
									<h3 class="text-title font-bold text-ink">{check.label}</h3>
									<p class="mt-1 text-body text-ink-muted">{check.message}</p>
								</div>
								<span class={statusPillClass(check.status)}>
									{check.status}
								</span>
							</div>
							{#if check.actionHref && check.status !== 'pass'}
								<div class="mt-3 pt-2">
									<a
										class="ds-btn-neutral ds-btn-sm"
										href={resolve(check.actionHref.replace(/^\//, '') as Path)}
									>
										<span>{check.actionLabel ?? 'Fix'}</span>
										<Icon name="chevron-right" size={14} />
									</a>
								</div>
							{/if}
						</section>
					{/each}
				</div>

				{#if fitIssues.length > 0}
					<section class="ds-card mt-6 p-4">
						<div class="flex items-center justify-between gap-2">
							<h3 class="text-title font-bold text-ink">Slides needing attention</h3>
							<span class="ds-pill tone-ready">{fitIssues.length}</span>
						</div>
						<ul class="mt-3 divide-y divide-border">
							{#each fitIssues as issue (`${issue.itemId}-${issue.index}`)}
								<li class="flex flex-wrap items-center justify-between gap-3 py-3">
									<div class="min-w-0">
										<p class="font-semibold text-ink">{issue.title} · Slide {issue.index + 1}</p>
										<p class="text-body text-ink-muted">{issue.reason}</p>
									</div>
									<Button
										size="sm"
										variant="neutral"
										onclick={() => reviewSlide(issue.itemId, issue.index)}
									>
										<Icon name="edit" size={14} />
										<span>Review slide</span>
									</Button>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				{#if report.missingMedia.length > 0}
					<section class="ds-card mt-6 border-s-4 border-s-danger p-4">
						<h3 class="text-title font-bold text-ink">Missing media recovery</h3>
						<p class="mt-1 text-body text-ink-muted">
							Relink moved files here. Library media updates every service that references it.
						</p>
						<div class="mt-4 grid gap-2.5">
							{#each report.missingMedia as missing (`${missing.source}-${missing.mediaId ?? missing.serviceItemId}-${missing.filePath}`)}
								<div
									class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3"
								>
									<div class="min-w-0">
										<p class="text-title font-bold text-ink">{missing.name}</p>
										<p class="font-mono text-label break-all text-ink-muted">{missing.filePath}</p>
									</div>
									<Button size="sm" variant="primary" onclick={() => relinkMissing(missing)}>
										<Icon name="link" size={14} />
										<span>Relink</span>
									</Button>
								</div>
							{/each}
						</div>
					</section>
				{/if}

				{#if report.missingBackgrounds.length > 0}
					<section class="ds-card mt-6 border-s-4 border-s-danger p-4">
						<h3 class="text-title font-bold text-ink">Missing background recovery</h3>
						<p class="mt-1 text-body text-ink-muted">
							Relink moved slide background images here. Library backgrounds update saved slide
							groups; service backgrounds update the loaded service.
						</p>
						<div class="mt-4 grid gap-2.5">
							{#each report.missingBackgrounds as missing (`${missing.source}-${missing.slideId ?? missing.serviceItemId}-${missing.slideIndex}-${missing.filePath}`)}
								<div
									class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3"
								>
									<div class="min-w-0">
										<p class="text-title font-bold text-ink">{missing.name}</p>
										<p class="font-mono text-label break-all text-ink-muted">{missing.filePath}</p>
									</div>
									<Button
										size="sm"
										variant="primary"
										onclick={() => relinkMissingBackground(missing)}
									>
										<Icon name="link" size={14} />
										<span>Relink</span>
									</Button>
								</div>
							{/each}
						</div>
					</section>
				{/if}
			{:else if !isLoading}
				<div class="ds-empty-state-wrap is-centered">
					<div class="ds-empty-state">
						<h3>No readiness report yet</h3>
						<p>Open or create a service, then run checks before the live service starts.</p>
						<div class="ds-empty-state-actions">
							<Button variant="primary" onclick={runPreflight}>
								<Icon name="shield-check" size={15} />
								<span>Run checks</span>
							</Button>
						</div>
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>
