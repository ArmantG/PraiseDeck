import { afterEach, expect, test, vi } from 'vitest';
import type { OutputState, Service, ServiceItem } from '#lib/types.ts';
import { outputStore } from '#lib/output/state.svelte.ts';
import { generateItemSlides, serviceStore } from './service.svelte.ts';

afterEach(() => {
	serviceStore.clear();
	outputStore.destroy();
	vi.unstubAllGlobals();
});

test('uses a saved song snapshot when the library song has been deleted', () => {
	const item: ServiceItem = {
		id: 'item',
		service_id: 'service',
		sequence_order: 0,
		item_type: 'song',
		library_song_id: null,
		snapshot_title: 'Saved song',
		snapshot_data: JSON.stringify({
			title: 'Saved song',
			sections: [{ lyrics: 'Saved words', section_type: 'chorus', section_label: 'Refrain' }]
		}),
		custom_data: null,
		theme_id: null,
		created_at: 0,
		song: null
	};
	expect(generateItemSlides(item, [])).toEqual([
		expect.objectContaining({ title: 'Saved song', body: 'Saved words', sectionLabel: 'Refrain' })
	]);
});

const service: Service = {
	id: 'service',
	name: 'Service',
	date: null,
	is_template: 0,
	is_archived: 0,
	created_at: 0,
	updated_at: 0,
	items: [
		{
			id: 'item',
			service_id: 'service',
			sequence_order: 0,
			item_type: 'slide_group',
			library_song_id: null,
			snapshot_title: 'Slide group',
			snapshot_data: null,
			custom_data: JSON.stringify({
				slides: ['First', 'Second', 'Third'].map((body) => ({ type: 'text', body }))
			}),
			theme_id: null,
			created_at: 0
		}
	]
};

test('keeps newer output pushed during initialization and subscribes once', async () => {
	const initial = Promise.withResolvers<OutputState>();
	const unsubscribe = vi.fn();
	let receive!: (state: OutputState) => void;
	const onStateChange = vi.fn((callback: typeof receive) => {
		receive = callback;
		return unsubscribe;
	});
	const getState = vi.fn(() => initial.promise);
	vi.stubGlobal('window', { electronAPI: { output: { onStateChange, getState } } });

	const pending = outputStore.init();
	expect(outputStore.init()).toBe(pending);
	await Promise.resolve();
	expect(onStateChange).toHaveBeenCalledTimes(1);
	expect(getState).toHaveBeenCalledTimes(1);
	const hidden: OutputState = { ...outputStore.state, mode: 'hidden', currentSlide: null };
	const live: OutputState = {
		...hidden,
		mode: 'live',
		currentSlide: { type: 'text', body: 'Live' }
	};
	receive(live);
	initial.resolve(hidden);
	await pending;
	expect(outputStore.state).toMatchObject(live);

	outputStore.destroy();
	await outputStore.init();
	expect(unsubscribe).toHaveBeenCalledTimes(1);
	expect(onStateChange).toHaveBeenCalledTimes(2);
});

test('shares pending session restoration', async () => {
	const database = Promise.withResolvers<Service>();
	const get = vi.fn(() => database.promise);
	vi.stubGlobal('localStorage', {
		getItem: () => JSON.stringify({ serviceId: service.id }),
		setItem: vi.fn(),
		removeItem: vi.fn()
	});
	vi.stubGlobal('window', {
		electronAPI: { db: { services: { get }, themes: { list: async () => [] } } }
	});

	const first = serviceStore.restoreLastSession();
	expect(serviceStore.restoreLastSession()).toBe(first);
	expect(get).toHaveBeenCalledExactlyOnceWith(service.id);
	database.resolve(service);
	await expect(first).resolves.toBe(true);
	expect(serviceStore.currentService?.id).toBe(service.id);
});

test('keeps live selection on rejection, advances in order, and clears before removing the live item', async () => {
	const first = Promise.withResolvers<void>();
	const goLive = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
	const clearLive = vi.fn().mockResolvedValue(undefined);
	const deleteItem = vi.fn().mockResolvedValue(undefined);
	vi.stubGlobal('window', {
		electronAPI: {
			db: { themes: { list: async () => [] }, serviceItems: { delete: deleteItem } },
			output: {
				goLive,
				clearLive,
				getState: async () => ({ ...outputStore.state, mode: 'hidden' })
			}
		}
	});
	await serviceStore.loadService(service);
	const sending = serviceStore.goLive();
	await Promise.resolve();
	expect(serviceStore.liveItemId).toBeNull();
	expect(goLive).toHaveBeenCalledWith(expect.objectContaining({ body: 'First' }));
	first.resolve();
	await sending;

	goLive.mockRejectedValueOnce(new Error('Output unavailable'));
	await expect(serviceStore.next()).rejects.toThrow('Output unavailable');
	expect(serviceStore.liveSlideIndex).toBe(0);
	expect(serviceStore.nextSlide?.body).toBe('Second');
	await Promise.all([serviceStore.next(), serviceStore.next()]);
	expect(serviceStore.currentLiveSlide?.body).toBe('Third');
	expect(goLive).toHaveBeenLastCalledWith(expect.objectContaining({ body: 'Third' }));

	await serviceStore.removeItem('item');
	expect(clearLive.mock.invocationCallOrder[0]).toBeLessThan(
		deleteItem.mock.invocationCallOrder[0]
	);
	expect(deleteItem).toHaveBeenCalledExactlyOnceWith('item');
	expect(serviceStore.liveItemId).toBeNull();
});

test('clearLive cancels queued next/republish commands, clears after in-flight goLive, and allows later goLive', async () => {
	const firstGoLive = Promise.withResolvers<void>();
	const clearDelay = Promise.withResolvers<void>();
	const events: string[] = [];

	const mediaService: Service = {
		...service,
		items: [
			...service.items,
			{
				id: 'video-item',
				service_id: 'service',
				sequence_order: 1,
				item_type: 'video',
				library_song_id: null,
				snapshot_title: 'Intro Video',
				snapshot_data: null,
				custom_data: JSON.stringify({ filePath: '/tmp/intro.mp4', mediaId: 'media-1' }),
				theme_id: null,
				created_at: 0
			}
		]
	};

	const goLive = vi.fn(async (slide) => {
		events.push(`goLive:${slide.body ?? slide.title}`);
		if (goLive.mock.calls.length === 1) await firstGoLive.promise;
	});
	const clearLive = vi.fn(async () => {
		events.push('clearLive');
		await clearDelay.promise;
	});

	vi.stubGlobal('window', {
		electronAPI: {
			db: { themes: { list: async () => [] } },
			output: {
				goLive,
				clearLive,
				getState: async () => ({ ...outputStore.state, mode: 'live' })
			}
		}
	});

	await serviceStore.loadService(mediaService);
	const livePromise = serviceStore.goLive();
	await Promise.resolve();
	const queuedNext = serviceStore.next();
	const queuedRepublish = serviceStore.republishLiveMedia('media-1');
	const clearing = serviceStore.clearLive();
	const laterGoLive = serviceStore.goLive();

	firstGoLive.resolve();
	await Promise.all([livePromise, queuedNext, queuedRepublish]);
	clearDelay.resolve();
	await Promise.all([clearing, laterGoLive]);

	expect(events).toEqual(['goLive:First', 'clearLive', 'goLive:First']);
	expect(goLive).toHaveBeenCalledTimes(2);
	expect(serviceStore.liveItemId).toBe('item');
});

test('clearLive preserves liveItemId when IPC clearLive rejects', async () => {
	const goLive = vi.fn().mockResolvedValue(undefined);
	const clearLive = vi.fn().mockRejectedValueOnce(new Error('IPC error'));
	vi.stubGlobal('window', {
		electronAPI: {
			db: { themes: { list: async () => [] } },
			output: {
				goLive,
				clearLive,
				getState: async () => ({ ...outputStore.state, mode: 'live' })
			}
		}
	});

	await serviceStore.loadService(service);
	await serviceStore.goLive();
	await expect(serviceStore.clearLive()).rejects.toThrow('IPC error');
	expect(serviceStore.liveItemId).toBe('item');
});

test('setOutputMode blank/hidden and closeOutputWindow serialize and cancel queued next calls', async () => {
	const events: string[] = [];
	const firstGoLive = Promise.withResolvers<void>();
	const secondGoLive = Promise.withResolvers<void>();
	const thirdGoLive = Promise.withResolvers<void>();

	const goLive = vi.fn(async (slide) => {
		events.push(`goLive:${slide.body}`);
		if (goLive.mock.calls.length === 1) await firstGoLive.promise;
		else if (goLive.mock.calls.length === 2) await secondGoLive.promise;
		else if (goLive.mock.calls.length === 3) await thirdGoLive.promise;
	});
	const setMode = vi.fn(async (mode: string) => {
		events.push(`setMode:${mode}`);
	});
	const closeWindow = vi.fn(async () => {
		events.push('closeWindow');
	});

	vi.stubGlobal('window', {
		electronAPI: {
			db: { themes: { list: async () => [] } },
			output: {
				goLive,
				setMode,
				closeWindow,
				getState: async () => ({ ...outputStore.state, mode: 'hidden' })
			}
		}
	});

	await serviceStore.loadService(service);

	const p1 = serviceStore.goLive();
	await Promise.resolve();
	const qNext1 = serviceStore.next();
	const blank = serviceStore.setOutputMode('blank');
	firstGoLive.resolve();
	await Promise.all([p1, qNext1, blank]);

	const p2 = serviceStore.goLive();
	await Promise.resolve();
	const qNext2 = serviceStore.next();
	const hide = serviceStore.setOutputMode('hidden');
	secondGoLive.resolve();
	await Promise.all([p2, qNext2, hide]);

	const p3 = serviceStore.goLive();
	await Promise.resolve();
	const qNext3 = serviceStore.next();
	const close = serviceStore.closeOutputWindow();
	thirdGoLive.resolve();
	await Promise.all([p3, qNext3, close]);

	expect(events).toEqual([
		'goLive:First',
		'setMode:blank',
		'goLive:First',
		'setMode:hidden',
		'goLive:First',
		'closeWindow'
	]);
});

test('loadService and clear cancel queued next calls and prevent live selection leak', async () => {
	const firstGoLive = Promise.withResolvers<void>();
	const goLive = vi.fn(async () => {
		await firstGoLive.promise;
	});
	const secondService: Service = {
		...service,
		id: 'service-2',
		name: 'Evening Service',
		items: [
			{
				...service.items[0],
				id: 'evening-item',
				service_id: 'service-2'
			}
		]
	};

	vi.stubGlobal('window', {
		electronAPI: {
			db: { themes: { list: async () => [] } },
			output: {
				goLive,
				getState: async () => ({ ...outputStore.state, mode: 'hidden' })
			}
		}
	});

	await serviceStore.loadService(service);
	const inFlight = serviceStore.goLive();
	await Promise.resolve();
	const queuedNext = serviceStore.next();
	const switchService = serviceStore.loadService(secondService);

	firstGoLive.resolve();
	await Promise.all([inFlight, queuedNext, switchService]);

	expect(goLive).toHaveBeenCalledTimes(1);
	expect(serviceStore.currentService?.id).toBe('service-2');
	expect(serviceStore.liveItemId).toBeNull();
});

test('rehearsal moves the cue without touching the projector and restores the live cursor', async () => {
	const goLive = vi.fn().mockResolvedValue(undefined);
	const clearLive = vi.fn().mockResolvedValue(undefined);
	vi.stubGlobal('window', {
		electronAPI: {
			db: { themes: { list: async () => [] } },
			output: {
				goLive,
				clearLive,
				getState: async () => ({ ...outputStore.state, mode: 'live' })
			}
		}
	});
	await serviceStore.loadService(service);
	await serviceStore.goLive();
	expect(goLive).toHaveBeenCalledTimes(1);

	await serviceStore.setRehearsal(true);
	expect(serviceStore.rehearsing).toBe(true);
	await serviceStore.next();
	await serviceStore.next();
	await serviceStore.clearLive();
	expect(goLive).toHaveBeenCalledTimes(1);
	expect(clearLive).not.toHaveBeenCalled();

	await serviceStore.setRehearsal(false);
	expect(serviceStore.rehearsing).toBe(false);
	expect(serviceStore.liveItemId).toBe('item');
	expect(serviceStore.liveSlideIndex).toBe(0);
	expect(goLive).toHaveBeenCalledTimes(1);
});

test('loadService and clear reset rehearsal state and protect the paused live song order', async () => {
	const goLive = vi.fn().mockResolvedValue(undefined);
	const songService: Service = {
		...service,
		items: [
			{
				id: 'song-item',
				service_id: 'service',
				sequence_order: 0,
				item_type: 'song',
				library_song_id: null,
				snapshot_title: 'Hymn',
				snapshot_data: JSON.stringify({
					title: 'Hymn',
					sections: [
						{ lyrics: 'Verse', section_type: 'verse', section_label: 'Verse 1' },
						{ lyrics: 'Chorus', section_type: 'chorus', section_label: 'Chorus' }
					]
				}),
				custom_data: null,
				theme_id: null,
				created_at: 0,
				song: null
			}
		]
	};
	vi.stubGlobal('window', {
		electronAPI: {
			db: { themes: { list: async () => [] } },
			output: { goLive, getState: async () => ({ ...outputStore.state, mode: 'live' }) }
		}
	});

	await serviceStore.loadService(songService);
	await serviceStore.goLive();
	await serviceStore.setRehearsal(true);
	expect(serviceStore.isItemLive('song-item')).toBe(true);
	await expect(serviceStore.setSongArrangement('song-item', [0, 1, 1])).rejects.toThrow(/off live/);

	await serviceStore.loadService(service);
	expect(serviceStore.rehearsing).toBe(false);
	expect(serviceStore.isItemLive('song-item')).toBe(false);

	await serviceStore.setRehearsal(true);
	serviceStore.clear();
	expect(serviceStore.rehearsing).toBe(false);
});

test('rehearsal blocks separateSlides on the paused live item and clears live output if removed', async () => {
	const goLive = vi.fn().mockResolvedValue(undefined);
	const clearLive = vi.fn().mockResolvedValue(undefined);
	const del = vi.fn().mockResolvedValue(undefined);
	const separateSlides = vi.fn().mockResolvedValue([]);
	const slideService: Service = {
		...service,
		items: [
			{
				id: 'slide-item',
				service_id: 'service',
				sequence_order: 0,
				item_type: 'slide_group',
				library_song_id: null,
				snapshot_title: 'Announcements',
				snapshot_data: JSON.stringify({
					slides: [
						{ title: 'One', body: 'First' },
						{ title: 'Two', body: 'Second' }
					]
				}),
				custom_data: null,
				theme_id: null,
				created_at: 0,
				song: null
			}
		]
	};
	vi.stubGlobal('window', {
		electronAPI: {
			db: {
				themes: { list: async () => [] },
				serviceItems: { delete: del, separateSlides }
			},
			output: { goLive, clearLive, getState: async () => ({ ...outputStore.state, mode: 'live' }) }
		}
	});

	await serviceStore.loadService(slideService);
	await serviceStore.goLive();
	await serviceStore.setRehearsal(true);

	await expect(serviceStore.separateSlides('slide-item')).rejects.toThrow(/Move live output/);
	expect(separateSlides).not.toHaveBeenCalled();

	await serviceStore.removeItem('slide-item');
	expect(clearLive).toHaveBeenCalledTimes(1);
	expect(del).toHaveBeenCalledWith('slide-item');
	await serviceStore.setRehearsal(false);
	expect(serviceStore.liveItemId).toBeNull();
});
