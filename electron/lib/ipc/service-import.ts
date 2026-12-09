import crypto from 'node:crypto';
import fs from 'node:fs';
import type Database from 'better-sqlite3';
import type { ServiceBundle, OperationResult } from '../../../src/lib/types';
function parseCustomData(value: string | null): Record<string, unknown> | null {
	try {
		const data = JSON.parse(value ?? 'null');
		return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
	} catch {
		return null;
	}
}

export function insertServiceBundle(db: Database.Database, bundle: ServiceBundle): OperationResult {
	if (
		bundle.version !== 1 ||
		!bundle.service?.name ||
		!Array.isArray(bundle.service.items) ||
		!Array.isArray(bundle.songs) ||
		!Array.isArray(bundle.media) ||
		!Array.isArray(bundle.slideGroups)
	) {
		throw new Error('That file is not a supported service bundle.');
	}
	const newServiceId = crypto.randomUUID();
	const now = Date.now();
	const songIdMap = new Map<string, string>();
	const mediaIdMap = new Map<string, string>();
	const slideGroupIdMap = new Map<string, string>();
	const insert = db.transaction(() => {
		const themeIds = new Set(
			(db.prepare('SELECT id FROM themes').all() as { id: string }[]).map(({ id }) => id)
		);
		for (const song of bundle.songs) {
			const newSongId = crypto.randomUUID();
			songIdMap.set(song.id, newSongId);
			db.prepare(
				`INSERT INTO songs
				 (id, title, alternate_title, author, copyright, ccli_number, key, tempo, notes, raw_lyrics, created_at, updated_at, last_used_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
			).run(
				newSongId,
				song.title,
				song.alternate_title,
				song.author,
				song.copyright,
				song.ccli_number,
				song.key,
				song.tempo,
				song.notes,
				song.raw_lyrics,
				now,
				now
			);
			for (const section of song.sections ?? []) {
				db.prepare(
					`INSERT INTO song_sections (id, song_id, section_type, section_label, sequence_order, lyrics)
					 VALUES (?, ?, ?, ?, ?, ?)`
				).run(
					crypto.randomUUID(),
					newSongId,
					section.section_type,
					section.section_label,
					section.sequence_order,
					section.lyrics
				);
			}
		}

		for (const media of bundle.media) {
			const newMediaId = crypto.randomUUID();
			mediaIdMap.set(media.id, newMediaId);
			db.prepare(
				`INSERT INTO media_items
				 (id, name, file_path, media_type, subtitle_path, subtitle_source_path, subtitle_offset_ms, subtitle_position, video_fit, mime_type, width, height, duration, file_size, file_hash, last_verified_at, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			).run(
				newMediaId,
				media.name,
				media.file_path,
				media.media_type,
				media.subtitle_path,
				media.subtitle_source_path,
				media.subtitle_offset_ms,
				media.subtitle_position,
				media.video_fit ?? 'contain',
				media.mime_type,
				media.width,
				media.height,
				media.duration,
				media.file_size,
				media.file_hash,
				media.file_path && fs.existsSync(media.file_path) ? now : null,
				now
			);
		}

		for (const group of bundle.slideGroups) {
			const newGroupId = crypto.randomUUID();
			slideGroupIdMap.set(group.id, newGroupId);
			db.prepare(
				`INSERT INTO slide_groups (id, name, created_at, updated_at)
				 VALUES (?, ?, ?, ?)`
			).run(newGroupId, group.name, now, now);
			for (const slide of group.slides ?? []) {
				db.prepare(
					`INSERT INTO slides
					 (id, group_id, sequence_order, layout, title, body, background_color, background_image_path, background_fit, background_position, background_overlay_opacity, text_color, font_family, font_size, text_align, padding, theme_id)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
				).run(
					crypto.randomUUID(),
					newGroupId,
					slide.sequence_order,
					slide.layout,
					slide.title,
					slide.body,
					slide.background_color,
					slide.background_image_path,
					slide.background_fit ?? 'cover',
					slide.background_position ?? 'center',
					slide.background_overlay_opacity ?? 42,
					slide.text_color,
					slide.font_family,
					slide.font_size,
					slide.text_align,
					slide.padding,
					slide.theme_id && themeIds.has(slide.theme_id) ? slide.theme_id : null
				);
			}
		}

		db.prepare(
			`INSERT INTO services (id, name, date, presenter_notes, presenter_duration_minutes, is_template, is_archived, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`
		).run(
			newServiceId,
			`${bundle.service.name} (imported)`,
			bundle.service.date,
			bundle.service.presenter_notes ?? '',
			bundle.service.presenter_duration_minutes ?? 30,
			now,
			now
		);
		for (const item of bundle.service.items) {
			const customData = parseCustomData(item.custom_data);
			if (customData?.mediaId && mediaIdMap.has(String(customData.mediaId))) {
				customData.mediaId = mediaIdMap.get(String(customData.mediaId));
			}
			if (customData?.slideGroupId && slideGroupIdMap.has(String(customData.slideGroupId))) {
				customData.slideGroupId = slideGroupIdMap.get(String(customData.slideGroupId));
			}
			db.prepare(
				`INSERT INTO service_items
				 (id, service_id, sequence_order, item_type, library_song_id, snapshot_title, snapshot_data, custom_data, theme_id, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			).run(
				crypto.randomUUID(),
				newServiceId,
				item.sequence_order,
				item.item_type,
				item.library_song_id ? (songIdMap.get(item.library_song_id) ?? null) : null,
				item.snapshot_title,
				item.snapshot_data,
				customData ? JSON.stringify(customData) : item.custom_data,
				item.theme_id && themeIds.has(item.theme_id) ? item.theme_id : null,
				now
			);
		}
	});
	insert.immediate();
	return { success: true, message: `Imported ${bundle.service.name} as a new service.` };
}
