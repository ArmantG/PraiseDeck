import { describe, expect, it } from 'vitest';
import { STARTER_HYMNS } from './starter-hymns.ts';
import { normalizeSongTitle } from '#lib/utils/song-import.ts';

describe('STARTER_HYMNS', () => {
	it('provides 30 unique, non-empty public-domain hymns', () => {
		expect(STARTER_HYMNS).toHaveLength(30);
		const titles = new Set<string>();
		for (const song of STARTER_HYMNS) {
			expect(song.title.trim().length).toBeGreaterThan(0);
			expect(song.copyright).toBe('Public Domain');
			expect(song.sections.length).toBeGreaterThan(0);
			for (const section of song.sections) {
				expect(section.lyrics.trim().length).toBeGreaterThan(0);
			}
			const norm = normalizeSongTitle(song.title);
			expect(titles.has(norm)).toBe(false);
			titles.add(norm);
		}
	});
});
