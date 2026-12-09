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
});
