<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tryElectron } from '#lib/electron.ts';
	import { outputStore } from '#lib/output/state.svelte.ts';
	import { serviceStore } from '#lib/stores/service.svelte.ts';
	import { slidesFromSlideGroup } from '#lib/utils/slide-groups.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import FirstRunGuide from '#lib/components/FirstRunGuide.svelte';
	import type { Service, SlideGroupSlideInput } from '#lib/types.ts';

	type TemplateSection = {
		name: string;
		slides: Partial<SlideGroupSlideInput>[];
	};

	type TemplatePreset = {
		name: string;
		description: string;
		sections: TemplateSection[];
	};

	function templateSlide(
		title: string,
		body: string,
		backgroundColor = '#211826'
	): Partial<SlideGroupSlideInput> {
		return {
			title,
			body,
			background_color: backgroundColor,
			text_color: '#faf7f2',
			font_size: '3rem',
			text_align: 'center',
			padding: '72px 88px'
		};
	}

	const TEMPLATE_PRESETS: TemplatePreset[] = [
		{
			name: 'Sunday Morning',
			description: 'Welcome, opening praise, scripture, sermon notes, offering, and blessing.',
			sections: [
				{
					name: 'Welcome and Call to Worship',
					slides: [
						templateSlide('Welcome', 'Prepare your hearts for worship'),
						templateSlide(
							'Call to Worship',
							'Leader reads opening scripture\nCongregation responds'
						)
					]
				},
				{
					name: 'Opening Praise',
					slides: [
						templateSlide(
							'Opening Praise',
							'Opening hymn\nSecond song\nSong of response',
							'#263222'
						)
					]
				},
				{
					name: 'Scripture Reading',
					slides: [templateSlide('Scripture Reading', 'Passage:\nReader:\nCongregation stands')]
				},
				{
					name: 'Sermon Notes',
					slides: [
						templateSlide('Sermon Title', 'Main text:\nPreacher:'),
						templateSlide('Sermon Points', '1. First point\n2. Second point\n3. Response')
					]
				},
				{
					name: 'Notices and Offering',
					slides: [
						templateSlide('Church Notices', 'This week\nPrayer needs\nUpcoming events', '#1e2d36'),
						templateSlide('Offering', 'Thank you for giving faithfully')
					]
				},
				{
					name: 'Closing Blessing',
					slides: [
						templateSlide('Closing Blessing', 'Final hymn\nBenediction\nGo in peace', '#2f2536')
					]
				}
			]
		},
		{
			name: 'Prayer Meeting',
			description: 'Focused welcome, opening song, scripture meditation, and intercession.',
			sections: [
				{
					name: 'Welcome and Prayer Focus',
					slides: [
						templateSlide('Prayer Meeting', 'Welcome\nTonight we pray together'),
						templateSlide('Prayer Focus', 'Praise\nConfession\nThanksgiving\nIntercession')
					]
				},
				{
					name: 'Opening Song',
					slides: [templateSlide('Opening Song', 'Song title\nLeader\nKey if needed', '#263222')]
				},
				{
					name: 'Scripture for Prayer',
					slides: [
						templateSlide('Scripture for Prayer', 'Reference:\nRead slowly\nPause for reflection')
					]
				},
				{
					name: 'Intercession Points',
					slides: [
						templateSlide('Pray for the Church', 'Leaders\nFamilies\nSunday ministry', '#1e2d36'),
						templateSlide('Pray for the Community', 'Schools\nNeighbours\nThose in need')
					]
				},
				{
					name: 'Closing Prayer',
					slides: [
						templateSlide(
							'Closing Prayer',
							'Final requests\nLord, hear our prayer\nAmen',
							'#2f2536'
						)
					]
				}
			]
		},
		{
			name: 'Youth Service',
			description: 'Icebreaker, praise set, teaching notes, group discussion, and next steps.',
			sections: [
				{
					name: 'Welcome and Icebreaker',
					slides: [
						templateSlide('Youth Service', 'Welcome\nGrab a seat\nGet ready'),
						templateSlide('Icebreaker', 'Question:\nInstructions:\nTime limit:')
					]
				},
				{
					name: 'Praise Set',
					slides: [templateSlide('Praise Set', 'Song 1\nSong 2\nSong 3', '#263222')]
				},
				{
					name: 'Teaching',
					slides: [
						templateSlide('Teaching', 'Topic:\nSpeaker:\nMain scripture:'),
						templateSlide('Key Thought', 'Big idea\nWhat it means\nHow we respond')
					]
				},
				{
					name: 'Small Group Response',
					slides: [
						templateSlide(
							'Discuss Together',
							'1. What stood out?\n2. What is hard?\n3. What will you do?',
							'#1e2d36'
						)
					]
				},
				{
					name: 'Notices and Next Step',
					slides: [
						templateSlide('Notices', 'Next youth night\nBring a friend\nParent pickup time'),
						templateSlide('Next Step', 'Pray\nServe\nInvite\nFollow Jesus', '#2f2536')
					]
				}
			]
		}
	];

	const WORKSPACE_LINKS: {
		href: 'songs' | 'bible' | 'media' | 'slides' | 'readiness' | 'diagnostics';
		label: string;
		description: string;
		icon: IconName;
	}[] = [
		{
			href: 'songs',
			label: 'Open song library',
			description: 'Edit lyrics, keys, and lyric projection styles.',
			icon: 'music'
		},
		{
			href: 'bible',
			label: 'Import Bible',
			description: 'Search passages and build scripture slide decks.',
			icon: 'book-open'
		},
		{
			href: 'media',
			label: 'Add media',
			description: 'Verify videos, images, audio, and VTT/SRT subtitles.',
			icon: 'film'
		},
		{
			href: 'readiness',
			label: 'Run readiness checks',
			description: 'Measure slide text fit, display routing, and media files.',
			icon: 'shield-check'
		},
		{
			href: 'diagnostics',
			label: 'Backups and diagnostics',
			description: 'Export church backups, service archives, and logs.',
			icon: 'wrench'
		}
	];

	let services = $state<Service[]>([]);
	let isLoading = $state(true);
	let editingServiceId = $state<string | null>(null);
	let editingName = $state('');
	let editingDate = $state('');
	let pendingArchiveId = $state<string | null>(null);
	let error = $state('');
	let message = $state('');
	let isCreatingDemo = $state(false);
	let isCreatingTemplate = $state<string | null>(null);
	let busyServiceId = $state<string | null>(null);
	let showCreateForm = $state(false);
	let isCreatingService = $state(false);
	let newServiceName = $state('Sunday service');
	let newServiceDate = $state('');

	const templateServices = $derived(services.filter((service) => service.is_template));
	const recentServices = $derived(services.filter((service) => !service.is_template));
	const activeService = $derived(serviceStore.currentService);
	const isLiveNow = $derived(outputStore.state.liveWindowOpen && outputStore.state.mode === 'live');

	onMount(async () => {
		const today = new Date();
		newServiceDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
		await loadServices();
	});

	async function loadServices() {
		isLoading = true;
		const api = tryElectron();
		if (!api) {
			error = 'Services are only available in the desktop app.';
			isLoading = false;
			return;
		}
		try {
			services = await api.db.services.list();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load services.';
		} finally {
			isLoading = false;
		}
	}

	function startCreateService() {
		showCreateForm = true;
	}

	async function handleCreateService() {
		if (isCreatingService) return;
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to create services.';
			return;
		}
		if (!newServiceName.trim()) {
			error = 'Service name is required.';
			return;
		}
		isCreatingService = true;
		try {
			const service = await api.db.services.create({
				name: newServiceName.trim(),
				date: newServiceDate || null
			});
			await serviceStore.loadService(service);
			await goto(resolve('runner'));
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not create a service.';
		} finally {
			isCreatingService = false;
		}
	}

	async function populateTemplate(
		api: NonNullable<ReturnType<typeof tryElectron>>,
		serviceId: string,
		preset: TemplatePreset
	) {
		for (const [index, section] of preset.sections.entries()) {
			const group = await api.db.slideGroups.create({
				name: `${preset.name}: ${section.name}`,
				slides: section.slides
			});
			await api.db.serviceItems.add(serviceId, {
				sequence_order: index,
				item_type: 'slide_group',
				snapshot_title: section.name,
				custom_data: JSON.stringify({
					slideGroupId: group.id,
					slides: slidesFromSlideGroup(group)
				})
			});
		}
	}

	async function handleCreateTemplate(preset: TemplatePreset) {
		if (isCreatingTemplate) return;
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to create templates.';
			return;
		}
		isCreatingTemplate = preset.name;
		try {
			const existing = templateServices.find((service) => service.name === preset.name);
			if (existing && existing.items.length > 0) {
				message = `${preset.name} template already has ${existing.items.length} items.`;
				return;
			}
			const service =
				existing ??
				(await api.db.services.create({
					name: preset.name,
					date: null,
					is_template: 1
				}));
			await populateTemplate(api, service.id, preset);
			message = `${existing ? 'Filled' : 'Created'} ${preset.name} template with ${preset.sections.length} items.`;
			await loadServices();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not create that template.';
		} finally {
			isCreatingTemplate = null;
		}
	}

	async function handleCreateDemoService() {
		if (isCreatingDemo) return;
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to create the demo service.';
			return;
		}
		isCreatingDemo = true;
		try {
			const result = await api.ops.createDemoService();
			if (!result.success) {
				message = result.message;
				await loadServices();
				return;
			}
			if (result.serviceId) {
				const service = await api.db.services.get(result.serviceId);
				if (service) {
					await serviceStore.loadService(service);
					await goto(resolve('runner'));
					return;
				}
			}
			message = result.message;
			await loadServices();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not create the demo service.';
		} finally {
			isCreatingDemo = false;
		}
	}

	async function handleOpenService(service: Service) {
		if (busyServiceId) return;
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'Run the desktop app to open saved services.';
			return;
		}
		busyServiceId = service.id;
		try {
			const full = await api.db.services.get(service.id);
			if (full) {
				await serviceStore.loadService(full);
				await goto(resolve('runner'));
			} else {
				error = 'That service could not be found. Refresh the list and try again.';
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not open that service.';
		} finally {
			busyServiceId = null;
		}
	}

	async function handleDuplicateService(service: Service) {
		if (busyServiceId) return;
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'Run the desktop app to duplicate services.';
			return;
		}
		busyServiceId = service.id;
		try {
			await api.db.services.duplicate(service.id);
			message = `Duplicated ${service.name}.`;
			await loadServices();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not duplicate that service.';
		} finally {
			busyServiceId = null;
		}
	}

	async function handleUseTemplate(service: Service) {
		if (busyServiceId) return;
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to use templates.';
			return;
		}
		busyServiceId = service.id;
		try {
			const created = await api.db.services.duplicate(service.id);
			await serviceStore.loadService(created);
			await goto(resolve('runner'));
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not create a service from that template.';
		} finally {
			busyServiceId = null;
		}
	}

	async function markAsTemplate(service: Service) {
		if (busyServiceId) return;
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'Run the desktop app to save templates.';
			return;
		}
		busyServiceId = service.id;
		try {
			await api.db.services.update(service.id, { is_template: 1 });
			message = `Saved ${service.name} as a template.`;
			await loadServices();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save that service as a template.';
		} finally {
			busyServiceId = null;
		}
	}

	function startEdit(service: Service) {
		pendingArchiveId = null;
		editingServiceId = service.id;
		editingName = service.name;
		editingDate = service.date ?? '';
	}

	async function saveEdit(service: Service) {
		if (busyServiceId) return;
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'Run the desktop app to edit services.';
			return;
		}
		if (!editingName.trim()) {
			error = 'Service name is required.';
			return;
		}
		busyServiceId = service.id;
		try {
			await api.db.services.update(service.id, {
				name: editingName.trim(),
				date: editingDate || null
			});
			editingServiceId = null;
			message = `Saved ${editingName.trim()}.`;
			await loadServices();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save that service.';
		} finally {
			busyServiceId = null;
		}
	}

	function requestArchive(service: Service) {
		editingServiceId = null;
		pendingArchiveId = pendingArchiveId === service.id ? null : service.id;
	}

	async function confirmArchiveService(service: Service) {
		if (busyServiceId) return;
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'Run the desktop app to archive services.';
			return;
		}
		busyServiceId = service.id;
		try {
			await api.db.services.update(service.id, { is_archived: 1 });
			pendingArchiveId = null;
			message = `Archived ${service.name}.`;
			await loadServices();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not archive that service.';
		} finally {
			busyServiceId = null;
		}
	}

	function formatDate(date: string | null): string {
		if (!date) return 'No date';
		const isoDate = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
		const parsed = isoDate
			? new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]))
			: new Date(date);
		if (Number.isNaN(parsed.getTime())) return date;
		return parsed.toLocaleDateString(undefined, {
			year: 'numeric',
			month: 'short',
			day: 'numeric'
		});
	}
</script>

<div class="flex h-full flex-col">
	<ToastRelay {error} {message} />
	<FirstRunGuide hasServices={services.length > 0} />

	<!-- Header -->
	<div
		class={['ds-page-header relative overflow-hidden', !showCreateForm && 'home-service-banner']}
	>
		<div class="relative z-1 min-w-0">
			<h2 class="text-headline font-bold text-ink">Services</h2>
			<p class="mt-0.5 text-body text-ink-muted">
				Plan Sunday orders, reuse templates, and launch the live console.
			</p>
		</div>
		{#if !showCreateForm}
			<div class="relative z-1 flex flex-wrap items-center gap-2">
				<Button variant="primary" onclick={startCreateService}>
					<Icon name="plus" size={16} />
					<span>Create service</span>
				</Button>
				<Button variant="neutral" onclick={handleCreateDemoService} disabled={isCreatingDemo}>
					<Icon name="sparkles" size={15} />
					<span>{isCreatingDemo ? 'Creating demo…' : 'Create demo service'}</span>
				</Button>
			</div>
		{:else}
			<form
				class="relative z-1 mt-1 flex w-full flex-wrap items-end gap-3"
				onsubmit={(event) => {
					event.preventDefault();
					void handleCreateService();
				}}
			>
				<label class="ds-field min-w-48 flex-1">
					<span>New service name</span>
					<input
						{@attach (element) => {
							element.focus();
							element.select();
						}}
						bind:value={newServiceName}
						required
						maxlength="200"
						disabled={isCreatingService}
					/>
				</label>
				<label class="ds-field">
					<span>New service date</span>
					<input type="date" bind:value={newServiceDate} disabled={isCreatingService} />
				</label>
				<Button type="submit" variant="primary" disabled={isCreatingService}>
					<Icon name="play" size={15} />
					<span>{isCreatingService ? 'Creating…' : 'Create and open service'}</span>
				</Button>
				<Button
					variant="neutral"
					disabled={isCreatingService}
					onclick={() => (showCreateForm = false)}
				>
					Cancel
				</Button>
			</form>
		{/if}
	</div>

	<div class="flex-1 overflow-auto p-6">
		<div class="mx-auto flex max-w-6xl flex-col gap-8">
			{#if activeService}
				<section
					aria-label="Active service"
					class="ds-card flex flex-wrap items-center justify-between gap-4 border-s-4 border-s-primary p-4"
				>
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2">
							<span class={isLiveNow ? 'ds-pill tone-live' : 'ds-pill tone-primary'}>
								{#if isLiveNow}
									<span class="ds-live-dot is-pulsing" aria-hidden="true"></span>
									<span>Live output active</span>
								{:else}
									<span>Loaded on desk</span>
								{/if}
							</span>
							<span class="ds-pill">
								{serviceStore.items.length} item{serviceStore.items.length === 1 ? '' : 's'}
							</span>
							{#if activeService.date}
								<span class="ds-pill">
									<Icon name="calendar" size={12} />
									<span>{formatDate(activeService.date)}</span>
								</span>
							{/if}
						</div>
						<h3 class="mt-2 truncate text-title font-bold text-ink">{activeService.name}</h3>
					</div>
					<div class="flex flex-wrap items-center gap-2">
						<a href={resolve('runner')} class="ds-btn-primary">
							<Icon name="play" size={15} />
							<span>Resume in Runner</span>
						</a>
						<a href={resolve('readiness')} class="ds-btn-neutral">
							<Icon name="shield-check" size={15} />
							<span>Run readiness checks</span>
						</a>
					</div>
				</section>
			{/if}

			{#if isLoading}
				<div class="ds-empty-state-wrap">
					<div class="ds-empty-state">
						<h3>Loading services…</h3>
						<p>Reading your saved services and templates from the local library.</p>
					</div>
				</div>
			{:else if services.length === 0}
				<div class="ds-empty-state-wrap">
					<div class="ds-empty-state">
						<h3>No services yet</h3>
						<p>
							Create a new Sunday service or generate the sample service to test songs, scripture,
							and live projection.
						</p>
						<div class="ds-empty-state-actions">
							<Button variant="primary" onclick={startCreateService}>
								<Icon name="plus" size={15} />
								<span>Create service</span>
							</Button>
							<Button variant="neutral" onclick={handleCreateDemoService} disabled={isCreatingDemo}>
								<Icon name="sparkles" size={15} />
								<span>{isCreatingDemo ? 'Creating demo...' : 'Create demo service'}</span>
							</Button>
						</div>
					</div>
				</div>
			{:else}
				{#if templateServices.length > 0}
					<section>
						<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
							<h3 class="text-title font-bold text-ink">Service templates</h3>
							<p class="text-label text-ink-muted">Start a fresh service from a saved outline.</p>
						</div>
						<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
							{#each templateServices as service (service.id)}
								<article class="ds-card flex flex-col justify-between p-4">
									<div>
										{#if editingServiceId === service.id}
											<label class="ds-field mb-2">
												<span>Template name</span>
												<input bind:value={editingName} />
											</label>
											<label class="ds-field mb-2">
												<span>Date</span>
												<input type="date" bind:value={editingDate} />
											</label>
										{:else}
											<div class="flex items-start justify-between gap-2">
												<h4 class="min-w-0 truncate text-title font-semibold text-ink">
													{service.name}
												</h4>
												<span class="ds-pill tone-primary">Template</span>
											</div>
											<p class="mt-1.5 text-label text-ink-muted tabular-nums">
												{service.items.length} item{service.items.length !== 1 ? 's' : ''}
											</p>
										{/if}
									</div>

									{#if pendingArchiveId === service.id}
										<div class="ds-confirm-bar mt-3" role="alert">
											<span class="text-label font-semibold text-ink">Archive template?</span>
											<div class="flex gap-2">
												<Button
													size="sm"
													variant="danger"
													onclick={() => confirmArchiveService(service)}
													disabled={busyServiceId === service.id}
												>
													Confirm archive
												</Button>
												<Button
													size="sm"
													variant="neutral"
													onclick={() => (pendingArchiveId = null)}
													disabled={busyServiceId === service.id}
												>
													Cancel
												</Button>
											</div>
										</div>
									{:else}
										<div
											class="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border pt-3"
										>
											{#if editingServiceId === service.id}
												<Button
													size="sm"
													variant="primary"
													onclick={() => saveEdit(service)}
													disabled={busyServiceId === service.id}
												>
													Save
												</Button>
												<Button
													size="sm"
													variant="neutral"
													onclick={() => (editingServiceId = null)}
												>
													Cancel
												</Button>
											{:else}
												<Button
													size="sm"
													variant="primary"
													onclick={() => handleUseTemplate(service)}
													disabled={busyServiceId === service.id}
												>
													Use
												</Button>
												<Button size="sm" variant="neutral" onclick={() => startEdit(service)}>
													Edit
												</Button>
												<Button
													size="sm"
													variant="danger"
													onclick={() => requestArchive(service)}
													disabled={busyServiceId === service.id}
												>
													Archive
												</Button>
											{/if}
										</div>
									{/if}
								</article>
							{/each}
						</div>
					</section>
				{/if}

				<section>
					<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
						<h3 class="text-title font-bold text-ink">Recent services</h3>
						<p class="text-label text-ink-muted">
							Open, rename, duplicate, or promote a service into a reusable template.
						</p>
					</div>
					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
						{#each recentServices as service (service.id)}
							<article
								class={[
									'ds-card flex flex-col justify-between p-4',
									activeService?.id === service.id && 'border-primary'
								]}
							>
								<div>
									{#if editingServiceId === service.id}
										<label class="ds-field mb-2">
											<span>Service name</span>
											<input bind:value={editingName} />
										</label>
										<label class="ds-field mb-2">
											<span>Date</span>
											<input type="date" bind:value={editingDate} />
										</label>
									{:else}
										<div class="flex items-start justify-between gap-2">
											<h4 class="min-w-0 truncate text-title font-semibold text-ink">
												{service.name}
											</h4>
											{#if activeService?.id === service.id}
												<span class="ds-pill tone-primary">Loaded</span>
											{/if}
										</div>
										<div class="mt-2 flex flex-wrap items-center gap-2">
											<span class="ds-pill">
												<Icon name="calendar" size={12} />
												<span>{formatDate(service.date)}</span>
											</span>
											<span class="ds-pill">
												{service.items.length} item{service.items.length !== 1 ? 's' : ''}
											</span>
										</div>
									{/if}
								</div>

								{#if pendingArchiveId === service.id}
									<div class="ds-confirm-bar mt-3" role="alert">
										<span class="text-label font-semibold text-ink">Archive “{service.name}”?</span>
										<div class="flex gap-2">
											<Button
												size="sm"
												variant="danger"
												onclick={() => confirmArchiveService(service)}
												disabled={busyServiceId === service.id}
											>
												Confirm archive
											</Button>
											<Button
												size="sm"
												variant="neutral"
												onclick={() => (pendingArchiveId = null)}
												disabled={busyServiceId === service.id}
											>
												Cancel
											</Button>
										</div>
									</div>
								{:else}
									<div class="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
										{#if editingServiceId === service.id}
											<Button
												size="sm"
												variant="primary"
												onclick={() => saveEdit(service)}
												disabled={busyServiceId === service.id}
											>
												Save
											</Button>
											<Button size="sm" variant="neutral" onclick={() => (editingServiceId = null)}>
												Cancel
											</Button>
										{:else}
											<Button
												size="sm"
												variant="primary"
												onclick={() => handleOpenService(service)}
												disabled={busyServiceId === service.id}
											>
												Open
											</Button>
											<Button size="sm" variant="neutral" onclick={() => startEdit(service)}>
												Edit
											</Button>
											<Button
												size="sm"
												variant="neutral"
												onclick={() => handleDuplicateService(service)}
												disabled={busyServiceId === service.id}
											>
												Duplicate
											</Button>
											<Button
												size="sm"
												variant="neutral"
												onclick={() => markAsTemplate(service)}
												disabled={busyServiceId === service.id}
											>
												Save template
											</Button>
											<Button
												size="sm"
												variant="danger"
												onclick={() => requestArchive(service)}
												disabled={busyServiceId === service.id}
											>
												Archive
											</Button>
										{/if}
									</div>
								{/if}
							</article>
						{/each}
					</div>
				</section>
			{/if}

			<!-- Starter templates & Libraries -->
			<section class="grid gap-6 lg:grid-cols-2">
				<div class="ds-card p-4">
					<h3 class="text-title font-bold text-ink">Starter service templates</h3>
					<p class="mt-1 text-label text-ink-muted">
						Generate reusable slide outlines for common gatherings.
					</p>
					<div class="mt-4 grid gap-2.5">
						{#each TEMPLATE_PRESETS as preset (preset.name)}
							<div
								class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2.5"
							>
								<div class="min-w-0 flex-1">
									<p class="text-body font-semibold text-ink">{preset.name}</p>
									<p class="text-label text-ink-muted">{preset.description}</p>
								</div>
								<Button
									size="sm"
									variant="neutral"
									onclick={() => handleCreateTemplate(preset)}
									disabled={isCreatingTemplate !== null}
								>
									<Icon name="plus" size={14} />
									<span>{preset.name} template</span>
								</Button>
							</div>
						{/each}
					</div>
				</div>

				<div class="ds-card p-4">
					<h3 class="text-title font-bold text-ink">Preparation & libraries</h3>
					<p class="mt-1 text-label text-ink-muted">
						Jump directly to songs, scripture, media, pre-flight checks, or backups.
					</p>
					<div class="mt-4 grid gap-2">
						{#each WORKSPACE_LINKS as link (link.href)}
							<a
								href={resolve(link.href)}
								class="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2.5 text-ink no-underline transition-colors hover:border-ink-muted hover:bg-surface-raised"
							>
								<div class="flex min-w-0 items-center gap-3">
									<span
										class="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-primary-soft text-primary"
									>
										<Icon name={link.icon} size={16} />
									</span>
									<div class="min-w-0">
										<p class="text-body font-semibold text-ink">{link.label}</p>
										<p class="truncate text-label text-ink-muted">{link.description}</p>
									</div>
								</div>
								<Icon name="chevron-right" size={16} class="text-ink-muted" />
							</a>
						{/each}
					</div>
				</div>
			</section>
		</div>
	</div>

	<!-- Compact bottom action bar -->
	<div
		class="shrink-0 border-t border-border bg-surface-raised px-6 py-2.5 shadow-(--surface-highlight)"
	>
		<div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
			<p class="text-label text-ink-muted">
				Services save automatically to your local PraiseDeck library.
			</p>
			<div class="flex flex-wrap items-center gap-2">
				<Button variant="primary" onclick={startCreateService}>
					<Icon name="plus" size={15} />
					<span>Create service</span>
				</Button>
				<Button variant="neutral" onclick={handleCreateDemoService} disabled={isCreatingDemo}>
					<Icon name="sparkles" size={15} />
					<span>{isCreatingDemo ? 'Creating demo...' : 'Create demo service'}</span>
				</Button>
			</div>
		</div>
	</div>
</div>

<style>
	:global([data-operator-theme='sunset']) .home-service-banner {
		display: flex;
		position: relative;
		min-height: 96px;
		align-items: center;
	}

	:global([data-operator-theme='sunset']) .home-service-banner h2 {
		font-size: var(--text-display);
	}

	@media (min-width: 900px) and (forced-colors: none) {
		:global([data-operator-theme='sunset']) .home-service-banner::after {
			position: absolute;
			inset-block: 0;
			inset-inline-end: 0;
			width: min(46%, 400px);
			opacity: 0.36;
			background-image:
				linear-gradient(
					to right,
					var(--color-surface-raised) 0%,
					transparent 52%,
					color-mix(in oklch, var(--color-surface-raised) 76%, transparent) 100%
				),
				url('../../lib/assets/sunset-lake.webp');
			background-position:
				center,
				center 44%;
			background-size: cover;
			content: '';
			pointer-events: none;
		}
	}
</style>
