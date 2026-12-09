import { describe, expect, it } from 'vitest';
import { arrangeSections, generateSlidesFromSong, parseArrangement } from './slides.ts';

const sections = ['V1', 'C', 'V2'].map((label) => ({
	lyrics: `${label} line`,
	section_type: 'verse' as const,
	section_label: label
}));

describe('arrangeSections', () => {
	it('keeps natural order without an arrangement', () => {
		expect(arrangeSections(sections)).toBe(sections);
		expect(arrangeSections(sections, [])).toBe(sections);
	});

	it('repeats and reorders, dropping invalid indexes', () => {
		const out = arrangeSections(sections, [0, 1, 2, 1, 9, -1, 1.5]);
		expect(out.map((s) => s.section_label)).toEqual(['V1', 'C', 'V2', 'C']);
	});

	it('falls back when nothing valid remains', () => {
		expect(arrangeSections(sections, [7])).toBe(sections);
	});

	it('generates repeated slides', () => {
		const slides = generateSlidesFromSong(
			{ title: 'T', sections: arrangeSections(sections, [1, 0, 1]) },
			'auto'
		);
		expect(slides.map((s) => s.sectionLabel)).toEqual(['C', 'V1', 'C']);
	});
});

describe('parseArrangement', () => {
	it('reads valid arrangements and ignores junk', () => {
		expect(parseArrangement('{"arrangement":[0,1,1]}')).toEqual([0, 1, 1]);
		expect(parseArrangement('{"arrangement":["a"]}')).toBeNull();
		expect(parseArrangement('not json')).toBeNull();
		expect(parseArrangement(null)).toBeNull();
	});
});
