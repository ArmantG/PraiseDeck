const BOOK_ALIASES: Record<string, string> = {
	gen: 'genesis',
	ge: 'genesis',
	ex: 'exodus',
	exod: 'exodus',
	lev: 'leviticus',
	le: 'leviticus',
	num: 'numbers',
	nu: 'numbers',
	deut: 'deuteronomy',
	dt: 'deuteronomy',
	josh: 'joshua',
	jos: 'joshua',
	judg: 'judges',
	jdg: 'judges',
	ru: 'ruth',
	'1 sam': '1 samuel',
	'1sam': '1 samuel',
	'2 sam': '2 samuel',
	'2sam': '2 samuel',
	'1 kgs': '1 kings',
	'1kgs': '1 kings',
	'1 ki': '1 kings',
	'1ki': '1 kings',
	'2 kgs': '2 kings',
	'2kgs': '2 kings',
	'2 ki': '2 kings',
	'2ki': '2 kings',
	'1 chr': '1 chronicles',
	'1chr': '1 chronicles',
	'1 chron': '1 chronicles',
	'1chron': '1 chronicles',
	'2 chr': '2 chronicles',
	'2chr': '2 chronicles',
	'2 chron': '2 chronicles',
	'2chron': '2 chronicles',
	neh: 'nehemiah',
	ne: 'nehemiah',
	esth: 'esther',
	est: 'esther',
	ps: 'psalms',
	psa: 'psalms',
	psalm: 'psalms',
	prov: 'proverbs',
	pr: 'proverbs',
	pro: 'proverbs',
	eccl: 'ecclesiastes',
	ecc: 'ecclesiastes',
	song: 'song of solomon',
	'song of songs': 'song of solomon',
	sos: 'song of solomon',
	cant: 'song of solomon',
	isa: 'isaiah',
	jer: 'jeremiah',
	lam: 'lamentations',
	ezek: 'ezekiel',
	eze: 'ezekiel',
	dan: 'daniel',
	hos: 'hosea',
	obad: 'obadiah',
	ob: 'obadiah',
	mic: 'micah',
	nah: 'nahum',
	hab: 'habakkuk',
	zeph: 'zephaniah',
	zep: 'zephaniah',
	hag: 'haggai',
	zech: 'zechariah',
	zec: 'zechariah',
	mal: 'malachi',
	matt: 'matthew',
	mt: 'matthew',
	mk: 'mark',
	mrk: 'mark',
	lk: 'luke',
	luk: 'luke',
	jn: 'john',
	jhn: 'john',
	ac: 'acts',
	rom: 'romans',
	ro: 'romans',
	'1 cor': '1 corinthians',
	'1cor': '1 corinthians',
	'2 cor': '2 corinthians',
	'2cor': '2 corinthians',
	gal: 'galatians',
	ga: 'galatians',
	eph: 'ephesians',
	phil: 'philippians',
	php: 'philippians',
	col: 'colossians',
	'1 thess': '1 thessalonians',
	'1thess': '1 thessalonians',
	'1 th': '1 thessalonians',
	'1th': '1 thessalonians',
	'2 thess': '2 thessalonians',
	'2thess': '2 thessalonians',
	'2 th': '2 thessalonians',
	'2th': '2 thessalonians',
	'1 tim': '1 timothy',
	'1tim': '1 timothy',
	'2 tim': '2 timothy',
	'2tim': '2 timothy',
	tit: 'titus',
	phlm: 'philemon',
	phm: 'philemon',
	heb: 'hebrews',
	jas: 'james',
	jam: 'james',
	'1 pet': '1 peter',
	'1pet': '1 peter',
	'1 pe': '1 peter',
	'1pe': '1 peter',
	'2 pet': '2 peter',
	'2pet': '2 peter',
	'2 pe': '2 peter',
	'2pe': '2 peter',
	'1 jn': '1 john',
	'1jn': '1 john',
	'1john': '1 john',
	'2 jn': '2 john',
	'2jn': '2 john',
	'2john': '2 john',
	'3 jn': '3 john',
	'3jn': '3 john',
	'3john': '3 john',
	rev: 'revelation',
	re: 'revelation'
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
