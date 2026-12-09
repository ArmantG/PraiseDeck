import { describe, expect, test } from 'vitest';
import { parseReference } from './reference-parser';

describe('parseReference', () => {
	test('parses single verses and ranges', () => {
		expect(parseReference('John 3:16')).toEqual({
			bookQuery: 'john',
			chapter: 3,
			startVerse: 16,
			endVerse: 16
		});
		expect(parseReference('Matt 5:1-12')).toEqual({
			bookQuery: 'matthew',
			chapter: 5,
			startVerse: 1,
			endVerse: 12
		});
		expect(parseReference('1 Cor 13')).toEqual({
			bookQuery: '1 corinthians',
			chapter: 13,
			startVerse: null,
			endVerse: null
		});
	});

	test('parses chapter-only and dotted references', () => {
		expect(parseReference('Psalm 23')).toEqual({
			bookQuery: 'psalms',
			chapter: 23,
			startVerse: null,
			endVerse: null
		});
		expect(parseReference('Jn 3.16')).toEqual({
			bookQuery: 'john',
			chapter: 3,
			startVerse: 16,
			endVerse: 16
		});
	});

	test('rejects invalid ranges', () => {
		expect(() => parseReference('John 3:18-16')).toThrow('Check the Bible reference');
	});

	test('resolves common church abbreviations and spaced/unspaced numbered books', () => {
		const cases: [string, string, number, number | null, number | null][] = [
			['Psalm 23', 'psalms', 23, null, null],
			['Song of Songs 2:1', 'song of solomon', 2, 1, 1],
			['1 Sam 17:45', '1 samuel', 17, 45, 45],
			['1Sam 17:45', '1 samuel', 17, 45, 45],
			['1 Cor 13:4-7', '1 corinthians', 13, 4, 7],
			['1Cor 13:4-7', '1 corinthians', 13, 4, 7],
			['1 Jn 4:8', '1 john', 4, 8, 8],
			['Phil 4:13', 'philippians', 4, 13, 13],
			['Jas 1:5', 'james', 1, 5, 5],
			['Rev 21:4', 'revelation', 21, 4, 4],
			['Prov 3:5-6', 'proverbs', 3, 5, 6],
			['Deut 6:4', 'deuteronomy', 6, 4, 4]
		];
		for (const [input, bookQuery, chapter, startVerse, endVerse] of cases) {
			expect(parseReference(input)).toEqual({ bookQuery, chapter, startVerse, endVerse });
		}
	});
});
