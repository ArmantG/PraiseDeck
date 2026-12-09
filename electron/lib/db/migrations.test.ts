import { describe, expect, test } from 'vitest';
import { migrateSchema } from './index';

type FakeDb = {
	prepare: (sql: string) => {
		all?: () => { name: string }[];
		run?: () => void;
	};
};

function createFakeDb(columns: Record<string, string[]>): FakeDb {
	return {
		prepare(sql: string) {
			const pragmaMatch = sql.match(/^PRAGMA table_info\(([^)]+)\)$/);
			if (pragmaMatch) {
				return {
					all: () => (columns[pragmaMatch[1] ?? ''] ?? []).map((name) => ({ name }))
				};
			}
			const alterMatch = sql.match(/^ALTER TABLE (\S+) ADD COLUMN (\S+) /);
			if (alterMatch) {
				return {
					run: () => {
						const table = alterMatch[1] ?? '';
						const column = alterMatch[2] ?? '';
						columns[table] = [...(columns[table] ?? []), column];
					}
				};
			}
			throw new Error(`Unexpected SQL in migration test: ${sql}`);
		}
	};
}

describe('migrateSchema', () => {
	test('backfills current columns into older desktop databases', () => {
		const columns = {
			themes: ['id', 'name'],
			songs: ['id', 'title', 'raw_lyrics', 'created_at', 'updated_at'],
			services: ['id', 'name', 'created_at', 'updated_at'],
			media_items: ['id', 'name', 'file_path', 'media_type', 'created_at'],
			slides: ['id', 'group_id', 'sequence_order', 'layout'],
			bible_verses: ['id', 'bible_id', 'book_id', 'chapter', 'verse', 'text'],
			output_display_preferences: ['id', 'updated_at']
		};
		const db = createFakeDb(columns);

		migrateSchema(db as never);

		expect(columns.themes).toEqual(
			expect.arrayContaining([
				'background_image_path',
				'background_fit',
				'background_position',
				'background_overlay_opacity'
			])
		);
		const migrated = structuredClone(columns);
		migrateSchema(db as never);
		expect(columns).toEqual(migrated);
		expect(columns.songs).toContain('preferred_theme_id');
		expect(columns.services).toEqual(
			expect.arrayContaining([
				'is_template',
				'is_archived',
				'presenter_notes',
				'presenter_duration_minutes'
			])
		);
		expect(columns.media_items).toEqual(
			expect.arrayContaining([
				'subtitle_path',
				'subtitle_source_path',
				'subtitle_offset_ms',
				'subtitle_position',
				'mime_type',
				'width',
				'height',
				'duration',
				'file_size',
				'file_hash',
				'last_verified_at'
			])
		);
		expect(columns.slides).toEqual(
			expect.arrayContaining([
				'background_fit',
				'background_position',
				'background_overlay_opacity',
				'text_color',
				'font_family',
				'font_size',
				'text_align',
				'padding',
				'theme_id'
			])
		);
		expect(columns.bible_verses).toEqual(expect.arrayContaining(['heading', 'paragraph_marker']));
		expect(columns.output_display_preferences).toContain('is_fullscreen');
	});
});
