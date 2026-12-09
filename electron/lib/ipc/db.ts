import crypto from 'node:crypto';
import { assertOperatorSender } from './senders';
import { app, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { getDatabasePath, getRawDb, initDatabase, type DB } from '../db';
import * as schema from '../../../src/lib/db/schema';
import type {
	Bible,
	BibleImportResult,
	BibleSearchResult,
	MediaItem,
	Service,
	ServiceItem,
	Slide,
	SlideGroup,
	Song,
	SongInput,
	Theme
} from '../../../src/lib/types';
import { parseReference, normalizeBookName } from '../bible/reference-parser';
import { importBibleInBackground } from '../bible/import-job';
import { normalizeSubtitleFile } from '../media/subtitles';
import { allowMediaPath } from '../media/access';
import {
	requiredFilePath,
	requiredId,
	validatedIdList,
	validatedServiceInput,
	validatedServiceItemInput,
	validatedServiceItemUpdate,
	validatedServiceUpdate,
	validatedSlide,
	validatedSlideGroupData,
	validatedSongInput,
	validatedSubtitleSettings,
	validatedTheme,
	validatedVideoFit
} from './validation';

function ensureDb(): DB {
	return initDatabase();
}

function mapSong(
	row: typeof schema.songs.$inferSelect,
	sections: (typeof schema.song_sections.$inferSelect)[]
): Song {
	return {
		id: row.id,
		title: row.title,
		alternate_title: row.alternate_title,
		author: row.author,
		copyright: row.copyright,
		ccli_number: row.ccli_number,
		key: row.key,
		tempo: row.tempo,
		notes: row.notes,
		preferred_theme_id: row.preferred_theme_id,
		raw_lyrics: row.raw_lyrics,
		created_at: row.created_at,
		updated_at: row.updated_at,
		last_used_at: row.last_used_at,
		sections: sections
			.filter((s) => s.song_id === row.id)
			.sort((a, b) => a.sequence_order - b.sequence_order)
			.map((s) => ({
				id: s.id,
				song_id: s.song_id,
				section_type: s.section_type as Song['sections'][number]['section_type'],
				section_label: s.section_label,
				sequence_order: s.sequence_order,
				lyrics: s.lyrics
			}))
	};
}

function getSongById(id: string): Song | null {
	const d = ensureDb();
	const songRow = d.select().from(schema.songs).where(eq(schema.songs.id, id)).get();
	if (!songRow) return null;
	const sectionRows = d
		.select()
		.from(schema.song_sections)
		.where(eq(schema.song_sections.song_id, id))
		.orderBy(schema.song_sections.sequence_order)
		.all();
	return mapSong(songRow, sectionRows);
}

// ── Songs ────────────────────────────────────────────────────────────

function registerSongHandlers() {
	ipcMain.handle('db:songs:list', async (event): Promise<Song[]> => {
		assertOperatorSender(event);
		const d = ensureDb();
		const songRows = d.select().from(schema.songs).orderBy(schema.songs.title).all();
		if (songRows.length === 0) return [];
		const sectionRows = d
			.select()
			.from(schema.song_sections)
			.orderBy(schema.song_sections.sequence_order)
			.all();
		return songRows.map((s) => mapSong(s, sectionRows));
	});

	ipcMain.handle('db:songs:get', async (event, id: string): Promise<Song | null> => {
		assertOperatorSender(event);
		return getSongById(requiredId(id));
	});

	ipcMain.handle('db:songs:create', async (event, data: SongInput): Promise<Song> => {
		assertOperatorSender(event);
		data = validatedSongInput(data);
		const d = ensureDb();
		const id = crypto.randomUUID();
		const now = Date.now();
		return d.transaction((tx) => {
			tx.insert(schema.songs)
				.values({
					id,
					title: data.title,
					alternate_title: data.alternate_title ?? null,
					author: data.author ?? null,
					copyright: data.copyright ?? null,
					ccli_number: data.ccli_number ?? null,
					key: data.key ?? null,
					tempo: data.tempo ?? null,
					notes: data.notes ?? null,
					raw_lyrics: data.raw_lyrics ?? '',
					created_at: now,
					updated_at: now
				})
				.run();

			for (const s of data.sections) {
				tx.insert(schema.song_sections)
					.values({
						id: crypto.randomUUID(),
						song_id: id,
						section_type: s.section_type,
						section_label: s.section_label,
						sequence_order: s.sequence_order,
						lyrics: s.lyrics
					})
					.run();
			}

			const created = getSongById(id);
			if (!created) throw new Error('Song was saved but could not be loaded');
			return created;
		});
	});

	ipcMain.handle('db:songs:update', async (event, id: string, data: SongInput): Promise<Song> => {
		assertOperatorSender(event);
		id = requiredId(id);
		data = validatedSongInput(data);
		const d = ensureDb();
		const now = Date.now();
		return d.transaction((tx) => {
			tx.update(schema.songs)
				.set({
					title: data.title,
					alternate_title: data.alternate_title ?? null,
					author: data.author ?? null,
					copyright: data.copyright ?? null,
					ccli_number: data.ccli_number ?? null,
					key: data.key ?? null,
					tempo: data.tempo ?? null,
					notes: data.notes ?? null,
					raw_lyrics: data.raw_lyrics ?? '',
					updated_at: now
				})
				.where(eq(schema.songs.id, id))
				.run();

			// Replace sections
			tx.delete(schema.song_sections).where(eq(schema.song_sections.song_id, id)).run();
			for (const s of data.sections) {
				tx.insert(schema.song_sections)
					.values({
						id: crypto.randomUUID(),
						song_id: id,
						section_type: s.section_type,
						section_label: s.section_label,
						sequence_order: s.sequence_order,
						lyrics: s.lyrics
					})
					.run();
			}

			const updated = getSongById(id);
			if (!updated) throw new Error('Song was updated but could not be loaded');
			return updated;
		});
	});

	ipcMain.handle('db:songs:delete', async (event, id: string): Promise<void> => {
		assertOperatorSender(event);
		id = requiredId(id);
		const d = ensureDb();
		d.transaction((tx) => {
			const song = getSongById(id);
			if (!song) return;
			const snapshot = JSON.stringify({ title: song.title, sections: song.sections });
			tx.update(schema.service_items)
				.set({
					library_song_id: null,
					snapshot_title: sql`coalesce(${schema.service_items.snapshot_title}, ${song.title})`,
					snapshot_data: sql`coalesce(${schema.service_items.snapshot_data}, ${snapshot})`
				})
				.where(eq(schema.service_items.library_song_id, id))
				.run();
			tx.delete(schema.songs).where(eq(schema.songs.id, id)).run();
		});
	});
}

// ── Services ─────────────────────────────────────────────────────────

function mapServiceItem(
	row: typeof schema.service_items.$inferSelect,
	song?: Song | null
): ServiceItem {
	return {
		id: row.id,
		service_id: row.service_id,
		sequence_order: row.sequence_order,
		item_type: row.item_type as ServiceItem['item_type'],
		library_song_id: row.library_song_id,
		snapshot_title: row.snapshot_title,
		snapshot_data: row.snapshot_data,
		custom_data: row.custom_data,
		theme_id: row.theme_id,
		created_at: row.created_at,
		song: song ?? null
	};
}

function getServiceWithItems(serviceId: string): Service | null {
	const d = ensureDb();
	const serviceRow = d
		.select()
		.from(schema.services)
		.where(eq(schema.services.id, serviceId))
		.get();
	if (!serviceRow) return null;

	const itemRows = d
		.select()
		.from(schema.service_items)
		.where(eq(schema.service_items.service_id, serviceId))
		.orderBy(schema.service_items.sequence_order)
		.all();

	const songs = new Map<string, Song>();
	if (itemRows.some((item) => item.library_song_id)) {
		const songIds = d
			.select({ id: schema.service_items.library_song_id })
			.from(schema.service_items)
			.where(eq(schema.service_items.service_id, serviceId));
		const songRows = d.select().from(schema.songs).where(inArray(schema.songs.id, songIds)).all();
		const sectionRows = d
			.select()
			.from(schema.song_sections)
			.where(inArray(schema.song_sections.song_id, songIds))
			.all();
		for (const song of songRows) {
			songs.set(song.id, mapSong(song, sectionRows));
		}
	}

	return {
		id: serviceRow.id,
		name: serviceRow.name,
		date: serviceRow.date,
		presenter_notes: serviceRow.presenter_notes,
		presenter_duration_minutes: serviceRow.presenter_duration_minutes,
		is_template: serviceRow.is_template,
		is_archived: serviceRow.is_archived,
		created_at: serviceRow.created_at,
		updated_at: serviceRow.updated_at,
		items: itemRows.map((row) => {
			const song = row.library_song_id ? (songs.get(row.library_song_id) ?? null) : null;
			return mapServiceItem(row, song);
		})
	};
}

function registerServiceHandlers() {
	ipcMain.handle('db:services:list', async (event): Promise<Service[]> => {
		assertOperatorSender(event);
		const d = ensureDb();
		const rows = d.select().from(schema.services).where(eq(schema.services.is_archived, 0)).all();
		rows.sort((a, b) => b.updated_at - a.updated_at);

		const serviceIds = d
			.select({ id: schema.services.id })
			.from(schema.services)
			.where(eq(schema.services.is_archived, 0));
		const itemRows = d
			.select()
			.from(schema.service_items)
			.where(inArray(schema.service_items.service_id, serviceIds))
			.orderBy(schema.service_items.service_id, schema.service_items.sequence_order)
			.all();
		const items = new Map(rows.map(({ id }) => [id, [] as ServiceItem[]]));
		for (const item of itemRows) items.get(item.service_id)?.push(mapServiceItem(item));
		return rows.map((row) => ({
			id: row.id,
			name: row.name,
			date: row.date,
			presenter_notes: row.presenter_notes,
			presenter_duration_minutes: row.presenter_duration_minutes,
			is_template: row.is_template,
			is_archived: row.is_archived,
			created_at: row.created_at,
			updated_at: row.updated_at,
			items: items.get(row.id) ?? []
		}));
	});

	ipcMain.handle('db:services:get', async (event, id: string): Promise<Service | null> => {
		assertOperatorSender(event);
		return getServiceWithItems(requiredId(id));
	});

	ipcMain.handle(
		'db:services:create',
		async (
			event,
			data: {
				name: string;
				date?: string | null;
				is_template?: number;
				presenter_notes?: string;
				presenter_duration_minutes?: number;
			}
		): Promise<Service> => {
			assertOperatorSender(event);
			data = validatedServiceInput(data);
			const d = ensureDb();
			const id = crypto.randomUUID();
			const now = Date.now();
			d.insert(schema.services)
				.values({
					id,
					name: data.name,
					date: data.date ?? null,
					presenter_notes: data.presenter_notes ?? '',
					presenter_duration_minutes: data.presenter_duration_minutes ?? 30,
					is_template: data.is_template ?? 0,
					created_at: now,
					updated_at: now
				})
				.run();
			return getServiceWithItems(id)!;
		}
	);

	ipcMain.handle(
		'db:services:update',
		async (
			event,
			id: string,
			data: Partial<{
				name: string;
				date: string | null;
				is_template: number;
				is_archived: number;
				presenter_notes: string;
				presenter_duration_minutes: number;
			}>
		): Promise<Service> => {
			assertOperatorSender(event);
			id = requiredId(id);
			data = validatedServiceUpdate(data);
			const d = ensureDb();
			const updates: Record<string, unknown> = { updated_at: Date.now() };
			if (data.name !== undefined) updates['name'] = data.name;
			if (data.date !== undefined) updates['date'] = data.date;
			if (data.presenter_notes !== undefined) updates['presenter_notes'] = data.presenter_notes;
			if (data.presenter_duration_minutes !== undefined)
				updates['presenter_duration_minutes'] = data.presenter_duration_minutes;
			if (data.is_template !== undefined) updates['is_template'] = data.is_template;
			if (data.is_archived !== undefined) updates['is_archived'] = data.is_archived;
			d.update(schema.services).set(updates).where(eq(schema.services.id, id)).run();
			return getServiceWithItems(id)!;
		}
	);

	ipcMain.handle('db:services:duplicate', async (event, id: string): Promise<Service> => {
		assertOperatorSender(event);
		const original = getServiceWithItems(requiredId(id));
		if (!original) throw new Error('Service not found');

		const d = ensureDb();
		const newId = crypto.randomUUID();
		const now = Date.now();
		return d.transaction((tx) => {
			tx.insert(schema.services)
				.values({
					id: newId,
					name: `${original.name} (copy)`,
					date: original.date,
					presenter_notes: original.presenter_notes ?? '',
					presenter_duration_minutes: original.presenter_duration_minutes ?? 30,
					is_template: 0,
					is_archived: 0,
					created_at: now,
					updated_at: now
				})
				.run();

			for (const item of original.items) {
				tx.insert(schema.service_items)
					.values({
						id: crypto.randomUUID(),
						service_id: newId,
						sequence_order: item.sequence_order,
						item_type: item.item_type,
						library_song_id: item.library_song_id,
						snapshot_title: item.snapshot_title,
						snapshot_data: item.snapshot_data,
						custom_data: item.custom_data,
						theme_id: item.theme_id,
						created_at: now
					})
					.run();
			}

			return getServiceWithItems(newId)!;
		});
	});

	ipcMain.handle('db:services:delete', async (event, id: string): Promise<void> => {
		assertOperatorSender(event);
		const d = ensureDb();
		d.delete(schema.services)
			.where(eq(schema.services.id, requiredId(id)))
			.run();
	});
}

// ── Service Items ────────────────────────────────────────────────────

function registerServiceItemHandlers() {
	ipcMain.handle(
		'db:serviceItems:list',
		async (event, serviceId: string): Promise<ServiceItem[]> => {
			assertOperatorSender(event);
			const d = ensureDb();
			return d
				.select()
				.from(schema.service_items)
				.where(eq(schema.service_items.service_id, requiredId(serviceId, 'serviceId')))
				.orderBy(schema.service_items.sequence_order)
				.all()
				.map((row) => mapServiceItem(row));
		}
	);

	ipcMain.handle(
		'db:serviceItems:add',
		async (event, serviceId: string, item: Partial<ServiceItem>): Promise<ServiceItem> => {
			assertOperatorSender(event);
			serviceId = requiredId(serviceId, 'serviceId');
			item = validatedServiceItemInput(item);
			const d = ensureDb();
			const id = crypto.randomUUID();
			const now = Date.now();

			const existing = d
				.select()
				.from(schema.service_items)
				.where(eq(schema.service_items.service_id, serviceId))
				.orderBy(schema.service_items.sequence_order)
				.all();
			const insertionIndex = Math.max(
				0,
				Math.min(item.sequence_order ?? existing.length, existing.length)
			);

			d.transaction((tx) => {
				for (const [index, entry] of existing.entries()) {
					const order = index >= insertionIndex ? index + 1 : index;
					if (entry.sequence_order !== order) {
						tx.update(schema.service_items)
							.set({ sequence_order: order })
							.where(eq(schema.service_items.id, entry.id))
							.run();
					}
				}
				tx.insert(schema.service_items)
					.values({
						id,
						service_id: serviceId,
						sequence_order: insertionIndex,
						item_type: item.item_type ?? 'song',
						library_song_id: item.library_song_id ?? null,
						snapshot_title: item.snapshot_title ?? null,
						snapshot_data: item.snapshot_data ?? null,
						custom_data: item.custom_data ?? null,
						theme_id: item.theme_id ?? null,
						created_at: now
					})
					.run();

				// Update song last_used_at
				if (item.library_song_id) {
					tx.update(schema.songs)
						.set({ last_used_at: now })
						.where(eq(schema.songs.id, item.library_song_id))
						.run();
				}
			});

			const row = d
				.select()
				.from(schema.service_items)
				.where(eq(schema.service_items.id, id))
				.get()!;
			return mapServiceItem(row);
		}
	);

	ipcMain.handle(
		'db:serviceItems:update',
		async (event, id: string, data: Partial<ServiceItem>): Promise<ServiceItem> => {
			assertOperatorSender(event);
			id = requiredId(id);
			data = validatedServiceItemUpdate(data);
			const d = ensureDb();
			const updates: Record<string, unknown> = {};
			if (data.snapshot_title !== undefined) updates['snapshot_title'] = data.snapshot_title;
			if (data.snapshot_data !== undefined) updates['snapshot_data'] = data.snapshot_data;
			if (data.custom_data !== undefined) updates['custom_data'] = data.custom_data;
			if (data.theme_id !== undefined) updates['theme_id'] = data.theme_id;
			if (data.item_type !== undefined) updates['item_type'] = data.item_type;
			if (Object.keys(updates).length > 0) {
				d.update(schema.service_items).set(updates).where(eq(schema.service_items.id, id)).run();
			}
			const row = d
				.select()
				.from(schema.service_items)
				.where(eq(schema.service_items.id, id))
				.get()!;
			return mapServiceItem(row);
		}
	);

	ipcMain.handle(
		'db:serviceItems:reorder',
		async (event, serviceId: string, itemIds: string[]): Promise<void> => {
			assertOperatorSender(event);
			serviceId = requiredId(serviceId, 'serviceId');
			itemIds = validatedIdList(itemIds, 'Service item ids');
			const d = ensureDb();
			d.transaction((tx) => {
				for (const [index, itemId] of itemIds.entries()) {
					const result = tx
						.update(schema.service_items)
						.set({ sequence_order: index })
						.where(
							and(
								eq(schema.service_items.id, itemId),
								eq(schema.service_items.service_id, serviceId)
							)
						)
						.run();
					if (!result.changes)
						throw new Error('The service items changed. Reload the service and try again.');
				}
			});
		}
	);

	ipcMain.handle('db:serviceItems:separateSlides', async (event, id: string): Promise<string[]> => {
		assertOperatorSender(event);
		id = requiredId(id);
		const d = ensureDb();
		const source = d
			.select()
			.from(schema.service_items)
			.where(eq(schema.service_items.id, id))
			.get();
		if (!source || source.item_type !== 'slide_group')
			throw new Error('Select a slide group to separate.');
		const data = JSON.parse(source.custom_data ?? '{}');
		if (!Array.isArray(data?.slides) || data.slides.length < 2 || data.slides.length > 500) {
			throw new Error('This service item needs at least two slides to separate.');
		}
		const slides: Slide[] = data.slides.map(validatedSlide);
		const items = d
			.select()
			.from(schema.service_items)
			.where(eq(schema.service_items.service_id, source.service_id))
			.orderBy(schema.service_items.sequence_order)
			.all();
		const sourceIndex = items.findIndex((item) => item.id === source.id);
		const ids = slides.map(() => crypto.randomUUID());
		d.transaction((tx) => {
			tx.delete(schema.service_items).where(eq(schema.service_items.id, source.id)).run();
			for (const [index, item] of items.entries()) {
				if (item.id === source.id) continue;
				const order = index > sourceIndex ? index + slides.length - 1 : index;
				tx.update(schema.service_items)
					.set({ sequence_order: order })
					.where(eq(schema.service_items.id, item.id))
					.run();
			}
			for (const [index, slide] of slides.entries()) {
				tx.insert(schema.service_items)
					.values({
						...source,
						id: ids[index],
						sequence_order: sourceIndex + index,
						snapshot_title:
							slide.title?.trim() || `${source.snapshot_title ?? 'Slide'} — ${index + 1}`,
						custom_data: JSON.stringify({ ...data, slides: [slide] }),
						created_at: Date.now()
					})
					.run();
			}
		});
		return ids;
	});

	ipcMain.handle('db:serviceItems:delete', async (event, id: string): Promise<void> => {
		assertOperatorSender(event);
		const d = ensureDb();
		d.delete(schema.service_items)
			.where(eq(schema.service_items.id, requiredId(id)))
			.run();
	});
}

// ── Media ────────────────────────────────────────────────────────────

function mediaTypeFromExtension(ext: string): 'video' | 'audio' | 'image' {
	if (['.mp4', '.webm', '.mov', '.avi', '.mkv'].includes(ext)) return 'video';
	if (['.mp3', '.wav', '.ogg', '.m4a', '.flac'].includes(ext)) return 'audio';
	if (['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.svg', '.webp'].includes(ext)) return 'image';
	throw new Error('That media file type is not supported.');
}

function getMediaForUpdate(db: Pick<DB, 'select'>, id: string): MediaItem {
	const item = db.select().from(schema.media_items).where(eq(schema.media_items.id, id)).get();
	if (!item) throw new Error('Media item not found.');
	return item as MediaItem;
}

function updateMediaServiceItems(
	db: Pick<DB, 'select' | 'update'>,
	mediaId: string,
	customChanges: Record<string, unknown>,
	values: Pick<
		Partial<typeof schema.service_items.$inferInsert>,
		'item_type' | 'snapshot_title'
	> = {}
) {
	const { id, custom_data } = schema.service_items;
	const items = db
		.select({ id, custom_data })
		.from(schema.service_items)
		.where(
			sql`CASE WHEN json_valid(${custom_data}) THEN json_extract(${custom_data}, '$.mediaId') END = ${mediaId}`
		)
		.all();
	for (const item of items) {
		db.update(schema.service_items)
			.set({
				...values,
				custom_data: JSON.stringify({ ...JSON.parse(item.custom_data!), ...customChanges })
			})
			.where(eq(id, item.id))
			.run();
	}
}

function registerMediaHandlers() {
	ipcMain.handle('db:media:list', async (event): Promise<MediaItem[]> => {
		assertOperatorSender(event);
		const d = ensureDb();
		return d
			.select()
			.from(schema.media_items)
			.orderBy(schema.media_items.name)
			.all() as MediaItem[];
	});

	ipcMain.handle('db:media:add', async (event, filePath: string): Promise<MediaItem> => {
		assertOperatorSender(event);
		filePath = requiredFilePath(filePath);
		const d = ensureDb();
		const fs = await import('node:fs');
		const path = await import('node:path');
		const stat = fs.statSync(filePath);
		const ext = path.extname(filePath).toLowerCase();
		const name = path.basename(filePath);

		const mediaType = mediaTypeFromExtension(ext);

		const id = crypto.randomUUID();
		d.insert(schema.media_items)
			.values({
				id,
				name,
				file_path: filePath,
				media_type: mediaType,
				subtitle_path: null,
				subtitle_source_path: null,
				subtitle_offset_ms: 0,
				subtitle_position: 'bottom',
				file_size: stat.size,
				last_verified_at: Date.now(),
				created_at: Date.now()
			})
			.run();

		return d
			.select()
			.from(schema.media_items)
			.where(eq(schema.media_items.id, id))
			.get() as MediaItem;
	});

	ipcMain.handle('db:media:delete', async (event, id: string): Promise<void> => {
		assertOperatorSender(event);
		const d = ensureDb();
		d.delete(schema.media_items)
			.where(eq(schema.media_items.id, requiredId(id)))
			.run();
	});

	ipcMain.handle(
		'db:media:relink',
		async (event, id: string, filePath: string): Promise<MediaItem> => {
			assertOperatorSender(event);
			id = requiredId(id);
			filePath = requiredFilePath(filePath);
			const fs = await import('node:fs');
			const path = await import('node:path');
			const stat = fs.statSync(filePath);
			if (!stat.isFile()) throw new Error('Choose a media file.');
			const ext = path.extname(filePath).toLowerCase();
			const mediaType = mediaTypeFromExtension(ext);
			const name = path.basename(filePath);
			return ensureDb().transaction((tx) => {
				tx.update(schema.media_items)
					.set({
						name,
						file_path: filePath,
						media_type: mediaType,
						file_size: stat.size,
						last_verified_at: Date.now()
					})
					.where(eq(schema.media_items.id, id))
					.run();
				updateMediaServiceItems(
					tx,
					id,
					{ filePath },
					{ item_type: mediaType, snapshot_title: name }
				);
				return getMediaForUpdate(tx, id);
			});
		}
	);

	ipcMain.handle('db:media:verify', async (event, id: string): Promise<{ exists: boolean }> => {
		assertOperatorSender(event);
		id = requiredId(id);
		const d = ensureDb();
		const fs = await import('node:fs');
		const row = d.select().from(schema.media_items).where(eq(schema.media_items.id, id)).get();
		if (!row) return { exists: false };
		const exists = fs.existsSync(row.file_path);
		if (exists) {
			d.update(schema.media_items)
				.set({ last_verified_at: Date.now() })
				.where(eq(schema.media_items.id, id))
				.run();
		}
		return { exists };
	});

	// Subtitle handlers
	ipcMain.handle(
		'db:media:setSubtitle',
		async (
			event,
			id: string,
			data: {
				subtitlePath?: string | null;
				subtitleSourcePath?: string | null;
				subtitleOffsetMs?: number;
				subtitlePosition?: 'top' | 'middle' | 'bottom';
			}
		): Promise<MediaItem> => {
			assertOperatorSender(event);
			id = requiredId(id);
			data = validatedSubtitleSettings(data);
			const d = ensureDb();
			const updates: Partial<typeof schema.media_items.$inferInsert> = {};
			const customChanges: Record<string, unknown> = {};
			if (data.subtitlePath !== undefined) {
				const normalized = data.subtitlePath
					? normalizeSubtitleFile(data.subtitlePath, app.getPath('userData'))
					: null;
				updates.subtitle_path = normalized?.playbackPath ?? null;
				updates.subtitle_source_path = normalized?.sourcePath ?? null;
				customChanges.subtitlePath = updates.subtitle_path;
				customChanges.subtitleSourcePath = updates.subtitle_source_path;
			} else if (data.subtitleSourcePath !== undefined) {
				updates.subtitle_source_path = data.subtitleSourcePath;
				customChanges.subtitleSourcePath = data.subtitleSourcePath;
			}
			if (data.subtitleOffsetMs !== undefined) {
				updates.subtitle_offset_ms = data.subtitleOffsetMs;
				customChanges.subtitleOffsetMs = data.subtitleOffsetMs;
			}
			if (data.subtitlePosition !== undefined) {
				updates.subtitle_position = data.subtitlePosition;
				customChanges.subtitlePosition = data.subtitlePosition;
			}
			return d.transaction((tx) => {
				if (Object.keys(updates).length > 0) {
					tx.update(schema.media_items).set(updates).where(eq(schema.media_items.id, id)).run();
					updateMediaServiceItems(tx, id, customChanges);
				}
				return getMediaForUpdate(tx, id);
			});
		}
	);

	ipcMain.handle(
		'db:media:pickSubtitleFile',
		async (event, options?: { filters?: { name: string; extensions: string[] }[] }) => {
			assertOperatorSender(event);
			const { dialog } = await import('electron');
			const result = await dialog.showOpenDialog({
				title: 'Choose subtitle file',
				properties: ['openFile'],
				filters: options?.filters ?? [
					{ name: 'Subtitle Files', extensions: ['vtt', 'srt'] },
					{ name: 'All Files', extensions: ['*'] }
				]
			});
			if (result.canceled || result.filePaths.length === 0) return null;
			allowMediaPath(result.filePaths[0]);
			return result.filePaths[0];
		}
	);

	ipcMain.handle(
		'db:media:setVideoFit',
		async (event, id: string, fit: string): Promise<MediaItem> => {
			assertOperatorSender(event);
			id = requiredId(id);
			const videoFit = validatedVideoFit(fit);
			return ensureDb().transaction((tx) => {
				tx.update(schema.media_items)
					.set({ video_fit: videoFit })
					.where(eq(schema.media_items.id, id))
					.run();
				updateMediaServiceItems(tx, id, { videoFit });
				return getMediaForUpdate(tx, id);
			});
		}
	);
}

// ── Bibles ──────────────────────────────────────────────────────────

function mapBible(row: typeof schema.bibles.$inferSelect): Bible {
	return {
		id: row.id,
		name: row.name,
		abbreviation: row.abbreviation,
		language: row.language,
		source_format: row.source_format,
		license_note: row.license_note,
		imported_at: row.imported_at
	};
}

function makeBibleSlides(
	verses: { book: string; chapter: number; verse: number; text: string }[],
	reference: string,
	translation: string
): Slide[] {
	const slides: Slide[] = [];
	let current: string[] = [];
	let lineCount = 0;

	for (const verse of verses) {
		const line = `${verse.verse} ${verse.text.trim()}`;
		const estimatedLines = Math.max(1, Math.ceil(line.length / 58));
		if (current.length > 0 && lineCount + estimatedLines > 5) {
			slides.push({
				type: 'bible',
				body: current.join('\n'),
				reference,
				translation,
				title: reference
			});
			current = [];
			lineCount = 0;
		}
		current.push(line);
		lineCount += estimatedLines;
	}

	if (current.length > 0) {
		slides.push({
			type: 'bible',
			body: current.join('\n'),
			reference,
			translation,
			title: reference
		});
	}

	return slides;
}

function registerBibleHandlers() {
	let bundledInstallInFlight: Promise<BibleImportResult | null> | null = null;

	ipcMain.handle('db:bibles:list', async (event): Promise<Bible[]> => {
		assertOperatorSender(event);
		const d = ensureDb();
		return d.select().from(schema.bibles).orderBy(schema.bibles.name).all().map(mapBible);
	});

	ipcMain.handle(
		'db:bibles:importXml',
		async (event, filePath: string): Promise<BibleImportResult> => {
			assertOperatorSender(event);
			filePath = requiredFilePath(filePath);
			ensureDb();
			const { bibleId, bookCount, verseCount } = await importBibleInBackground(
				getDatabasePath(),
				filePath
			);
			const bible = dSelectBible(bibleId);
			if (!bible) throw new Error('Bible imported but could not be loaded.');
			return { bible, bookCount, verseCount };
		}
	);

	ipcMain.handle('db:bibles:installBundled', (event): Promise<BibleImportResult | null> => {
		assertOperatorSender(event);
		if (process.env['PRAISEDECK_SKIP_BUNDLED_BIBLE'] === '1') return Promise.resolve(null);
		if (bundledInstallInFlight) return bundledInstallInFlight;

		bundledInstallInFlight = (async () => {
			ensureDb();
			const raw = getRawDb();
			const marker = path.join(app.getPath('userData'), 'bundled-kjv-installed');
			const existing = raw
				.prepare(
					`SELECT id FROM bibles WHERE abbreviation = 'KJV' OR name LIKE '%King James%' LIMIT 1`
				)
				.get() as { id: string } | undefined;
			if (existing || fs.existsSync(marker)) return null;

			const candidates = app.isPackaged
				? [path.join(process.resourcesPath, 'bibles', 'kjv.osis.xml')]
				: [
						path.join(app.getAppPath(), 'resources', 'bibles', 'kjv.osis.xml'),
						path.resolve(app.getAppPath(), '..', '..', 'resources', 'bibles', 'kjv.osis.xml'),
						path.join(process.cwd(), 'resources', 'bibles', 'kjv.osis.xml')
					];
			const file = candidates.find((candidate) => fs.existsSync(candidate));
			if (!file) throw new Error('The bundled King James Version is missing.');

			const { bibleId, bookCount, verseCount } = await importBibleInBackground(
				getDatabasePath(),
				file
			);
			raw
				.prepare(`UPDATE bibles SET name = ?, abbreviation = ?, license_note = ? WHERE id = ?`)
				.run('King James Version', 'KJV', 'Public domain (bundled with PraiseDeck)', bibleId);
			fs.writeFileSync(marker, new Date().toISOString());
			const bible = dSelectBible(bibleId);
			if (!bible) throw new Error('Bible imported but could not be loaded.');
			return { bible, bookCount, verseCount };
		})().finally(() => {
			bundledInstallInFlight = null;
		});

		return bundledInstallInFlight;
	});

	ipcMain.handle(
		'db:bibles:searchReference',
		async (event, bibleId: string, reference: string): Promise<BibleSearchResult> => {
			assertOperatorSender(event);
			bibleId = requiredId(bibleId, 'bibleId');
			reference = requiredId(reference, 'reference');
			ensureDb();
			const raw = getRawDb();
			const bible = dSelectBible(bibleId);
			if (!bible) throw new Error('Select an imported Bible first.');

			const parsed = parseReference(reference);
			const books = raw
				.prepare(
					`SELECT id, name, short_name, code FROM bible_books
					 WHERE bible_id = ?
					 ORDER BY canonical_order`
				)
				.all(bibleId) as {
				id: string;
				name: string;
				short_name: string | null;
				code: string | null;
			}[];
			const book = books.find((candidate) => {
				const names = [candidate.name, candidate.short_name, candidate.code]
					.filter(Boolean)
					.map((value) => normalizeBookName(String(value)));
				return names.includes(parsed.bookQuery);
			});
			if (!book) throw new Error(`Could not find ${parsed.bookQuery} in ${bible.abbreviation}.`);

			const rows = (
				parsed.startVerse === null
					? raw
							.prepare(
								`SELECT verse, text FROM bible_verses
								 WHERE bible_id = ? AND book_id = ? AND chapter = ?
								 ORDER BY verse`
							)
							.all(bibleId, book.id, parsed.chapter)
					: raw
							.prepare(
								`SELECT verse, text FROM bible_verses
								 WHERE bible_id = ? AND book_id = ? AND chapter = ? AND verse BETWEEN ? AND ?
								 ORDER BY verse`
							)
							.all(bibleId, book.id, parsed.chapter, parsed.startVerse, parsed.endVerse)
			) as {
				verse: number;
				text: string;
			}[];
			if (rows.length === 0) throw new Error('No verses found for that reference.');

			const normalizedReference =
				parsed.startVerse === null
					? `${book.name} ${parsed.chapter}`
					: parsed.startVerse === parsed.endVerse
						? `${book.name} ${parsed.chapter}:${parsed.startVerse}`
						: `${book.name} ${parsed.chapter}:${parsed.startVerse}-${parsed.endVerse}`;
			const verses = rows.map((row) => ({
				book: book.name,
				chapter: parsed.chapter,
				verse: row.verse,
				text: row.text
			}));
			return {
				bible,
				reference: normalizedReference,
				verses,
				slides: makeBibleSlides(verses, normalizedReference, bible.abbreviation)
			};
		}
	);

	ipcMain.handle(
		'db:bibles:stats',
		async (
			event,
			bibleId: string
		): Promise<{ bibleId: string; bookCount: number; verseCount: number }> => {
			assertOperatorSender(event);
			bibleId = requiredId(bibleId, 'bibleId');
			ensureDb();
			const raw = getRawDb();
			const bookCount = (
				raw
					.prepare('SELECT COUNT(*) as count FROM bible_books WHERE bible_id = ?')
					.get(bibleId) as {
					count: number;
				}
			).count;
			const verseCount = (
				raw
					.prepare('SELECT COUNT(*) as count FROM bible_verses WHERE bible_id = ?')
					.get(bibleId) as {
					count: number;
				}
			).count;
			return { bibleId, bookCount, verseCount };
		}
	);

	ipcMain.handle('db:bibles:delete', async (event, bibleId: string): Promise<void> => {
		assertOperatorSender(event);
		const d = ensureDb();
		d.delete(schema.bibles)
			.where(eq(schema.bibles.id, requiredId(bibleId, 'bibleId')))
			.run();
	});
}

function dSelectBible(id: string): Bible | null {
	const d = ensureDb();
	const row = d.select().from(schema.bibles).where(eq(schema.bibles.id, id)).get();
	return row ? mapBible(row) : null;
}

// ── Slide Groups ────────────────────────────────────────────────────

function getSlideGroup(id: string): SlideGroup | null {
	const d = ensureDb();
	const group = d.select().from(schema.slide_groups).where(eq(schema.slide_groups.id, id)).get();
	if (!group) return null;
	const slides = d
		.select()
		.from(schema.slides)
		.where(eq(schema.slides.group_id, id))
		.orderBy(schema.slides.sequence_order)
		.all();
	return { ...group, slides };
}

function insertSlideGroupSlides(
	db: Pick<DB, 'insert'>,
	groupId: string,
	slides: ReturnType<typeof validatedSlideGroupData>['slides']
) {
	for (const [index, slide] of slides.entries()) {
		db.insert(schema.slides)
			.values({
				...slide,
				id: crypto.randomUUID(),
				group_id: groupId,
				sequence_order: index,
				layout: slide.title ? 'title' : 'body',
				theme_id: null
			})
			.run();
	}
}

function registerSlideGroupHandlers() {
	ipcMain.handle('db:slideGroups:list', async (event): Promise<SlideGroup[]> => {
		assertOperatorSender(event);
		const d = ensureDb();
		const groups = d
			.select()
			.from(schema.slide_groups)
			.orderBy(schema.slide_groups.updated_at)
			.all();
		const slidesByGroup = new Map(groups.map(({ id }) => [id, [] as SlideGroup['slides']]));
		const slides = d
			.select()
			.from(schema.slides)
			.orderBy(schema.slides.group_id, schema.slides.sequence_order)
			.all();
		for (const slide of slides) slidesByGroup.get(slide.group_id)?.push(slide);
		return groups.map((group) => ({ ...group, slides: slidesByGroup.get(group.id) ?? [] }));
	});

	ipcMain.handle('db:slideGroups:get', async (event, id: string): Promise<SlideGroup | null> => {
		assertOperatorSender(event);
		return getSlideGroup(requiredId(id));
	});

	ipcMain.handle('db:slideGroups:create', async (event, input: unknown): Promise<SlideGroup> => {
		assertOperatorSender(event);
		const data = validatedSlideGroupData(input);
		const d = ensureDb();
		const id = crypto.randomUUID();
		const now = Date.now();
		d.transaction((tx) => {
			tx.insert(schema.slide_groups)
				.values({ id, name: data.name, created_at: now, updated_at: now })
				.run();
			insertSlideGroupSlides(tx, id, data.slides);
		});
		return getSlideGroup(id)!;
	});

	ipcMain.handle(
		'db:slideGroups:update',
		async (event, id: string, input: unknown): Promise<SlideGroup> => {
			assertOperatorSender(event);
			id = requiredId(id);
			const data = validatedSlideGroupData(input);
			const d = ensureDb();
			d.transaction((tx) => {
				const updated = tx
					.update(schema.slide_groups)
					.set({ name: data.name, updated_at: Date.now() })
					.where(eq(schema.slide_groups.id, id))
					.run();
				if (updated.changes === 0) throw new Error('That slide group no longer exists.');
				tx.delete(schema.slides).where(eq(schema.slides.group_id, id)).run();
				insertSlideGroupSlides(tx, id, data.slides);
			});
			return getSlideGroup(id)!;
		}
	);

	ipcMain.handle(
		'db:slideGroups:relinkBackground',
		async (event, slideId: string, filePath: string): Promise<SlideGroup | null> => {
			assertOperatorSender(event);
			slideId = requiredId(slideId, 'slideId');
			filePath = requiredFilePath(filePath);
			const d = ensureDb();
			const row = d.select().from(schema.slides).where(eq(schema.slides.id, slideId)).get();
			if (!row) return null;
			d.update(schema.slides)
				.set({ background_image_path: filePath })
				.where(eq(schema.slides.id, slideId))
				.run();
			return getSlideGroup(row.group_id);
		}
	);

	ipcMain.handle(
		'db:slideGroups:verifyBackground',
		async (event, filePath: string): Promise<{ exists: boolean }> => {
			assertOperatorSender(event);
			filePath = requiredFilePath(filePath);
			const fs = await import('node:fs');
			return { exists: fs.existsSync(filePath) };
		}
	);

	ipcMain.handle('db:slideGroups:delete', async (event, id: string): Promise<void> => {
		assertOperatorSender(event);
		const d = ensureDb();
		d.delete(schema.slide_groups)
			.where(eq(schema.slide_groups.id, requiredId(id)))
			.run();
	});
}

// ── Themes ───────────────────────────────────────────────────────────

function registerThemeHandlers() {
	ipcMain.handle('db:themes:list', async (event): Promise<Theme[]> => {
		assertOperatorSender(event);
		const d = ensureDb();
		return d.select().from(schema.themes).orderBy(schema.themes.name).all() as Theme[];
	});

	ipcMain.handle('db:themes:get', async (event, id: string): Promise<Theme | null> => {
		assertOperatorSender(event);
		const d = ensureDb();
		return (
			(d
				.select()
				.from(schema.themes)
				.where(eq(schema.themes.id, requiredId(id)))
				.get() as Theme) ?? null
		);
	});

	ipcMain.handle('db:themes:create', async (event, data: Partial<Theme>): Promise<Theme> => {
		assertOperatorSender(event);
		data = validatedTheme(data, { allowPartial: true });
		const d = ensureDb();
		const id = crypto.randomUUID();
		const type = data.type ?? 'default';
		const isDefault = data.is_default === 1 ? 1 : 0;
		return d.transaction((tx) => {
			if (isDefault) {
				tx.update(schema.themes)
					.set({ is_default: 0 })
					.where(and(eq(schema.themes.type, type), eq(schema.themes.is_default, 1)))
					.run();
			}
			return tx
				.insert(schema.themes)
				.values({
					id,
					name: data.name ?? 'Untitled Theme',
					type,
					background_color: data.background_color ?? '#151217',
					background_image_path: data.background_image_path ?? null,
					background_fit: data.background_fit ?? null,
					background_position: data.background_position ?? null,
					background_overlay_opacity: data.background_overlay_opacity ?? null,
					text_color: data.text_color ?? '#faf7f2',
					font_family: data.font_family ?? 'Inter, Segoe UI, system-ui, sans-serif',
					font_size: data.font_size ?? '2.75rem',
					text_align: data.text_align ?? 'center',
					padding: data.padding ?? '72px 88px',
					is_default: isDefault,
					created_at: Date.now()
				})
				.returning()
				.get() as Theme;
		});
	});

	ipcMain.handle(
		'db:themes:update',
		async (event, id: string, data: Partial<Theme>): Promise<Theme> => {
			assertOperatorSender(event);
			id = requiredId(id);
			const updates = validatedTheme(data, { allowPartial: true });
			const d = ensureDb();
			return d.transaction((tx) => {
				const current = tx.select().from(schema.themes).where(eq(schema.themes.id, id)).get();
				if (!current) throw new Error('Theme not found.');
				const type = updates.type ?? current.type;
				if (
					(updates.is_default ?? current.is_default) === 1 &&
					(updates.is_default === 1 || type !== current.type)
				) {
					tx.update(schema.themes)
						.set({ is_default: 0 })
						.where(
							and(
								eq(schema.themes.type, type),
								eq(schema.themes.is_default, 1),
								ne(schema.themes.id, id)
							)
						)
						.run();
				}
				if (Object.values(updates).every((value) => value === undefined)) return current as Theme;
				return tx
					.update(schema.themes)
					.set(updates)
					.where(eq(schema.themes.id, id))
					.returning()
					.get() as Theme;
			});
		}
	);

	ipcMain.handle('db:themes:delete', async (event, id: string): Promise<void> => {
		assertOperatorSender(event);
		id = requiredId(id);
		const d = ensureDb();
		d.transaction((tx) => {
			tx.update(schema.songs)
				.set({ preferred_theme_id: null })
				.where(eq(schema.songs.preferred_theme_id, id))
				.run();
			tx.update(schema.service_items)
				.set({ theme_id: null })
				.where(eq(schema.service_items.theme_id, id))
				.run();
			tx.update(schema.slides).set({ theme_id: null }).where(eq(schema.slides.theme_id, id)).run();
			tx.delete(schema.themes).where(eq(schema.themes.id, id)).run();
		});
	});
}

export function registerDbHandlers() {
	registerSongHandlers();
	registerServiceHandlers();
	registerServiceItemHandlers();
	registerMediaHandlers();
	registerBibleHandlers();
	registerSlideGroupHandlers();
	registerThemeHandlers();
}
