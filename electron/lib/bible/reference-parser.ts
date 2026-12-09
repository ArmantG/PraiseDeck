const BOOK_ALIASES: Record<string, string> = {
	gen: 'genesis',
	ex: 'exodus',
	exod: 'exodus',
	matt: 'matthew',
	mt: 'matthew',
	mk: 'mark',
	lk: 'luke',
	ps: 'psalms',
	psa: 'psalms',
	psalm: 'psalms',
	jn: 'john',
	jhn: 'john',
	rom: 'romans',
	'1 cor': '1 corinthians',
	'2 cor': '2 corinthians',
	'1 thess': '1 thessalonians',
	'2 thess': '2 thessalonians',
	'1 tim': '1 timothy',
	'2 tim': '2 timothy',
	'1 pet': '1 peter',
	'2 pet': '2 peter',
	'1 john': '1 john',
	'2 john': '2 john',
	'3 john': '3 john'
};

export interface ParsedReference {
	bookQuery: string;
	chapter: number;
	startVerse: number | null;
	endVerse: number | null;
}

export function normalizeBookName(value: string): string {
	return value.toLowerCase().replace(/\s+/g, ' ').replace(/\./g, '').trim();
}

export function parseReference(input: string): ParsedReference {
	const normalized = input.trim().replace(/\s+/g, ' ');
	const match = normalized.match(/^(.+?)\s+(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/);
	if (!match) {
		throw new Error('Type a reference like John 3, John 3:16, or John 3:16-18.');
	}

	const rawBook = normalizeBookName(match[1] ?? '');
	const bookQuery = BOOK_ALIASES[rawBook] ?? rawBook;
	const chapter = Number(match[2]);
	const startVerse = match[3] ? Number(match[3]) : null;
	const endVerse = match[4] ? Number(match[4]) : startVerse;

	if (
		!bookQuery ||
		chapter < 1 ||
		(startVerse !== null && startVerse < 1) ||
		(endVerse !== null && startVerse !== null && endVerse < startVerse)
	) {
		throw new Error('Check the Bible reference and try again.');
	}

	return { bookQuery, chapter, startVerse, endVerse };
}
