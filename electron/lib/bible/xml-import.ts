import fs from 'node:fs';

export interface ParsedBibleBook {
	code: string | null;
	name: string;
	shortName: string | null;
	chapters: {
		number: number;
		verses: { number: number; text: string }[];
	}[];
}

export interface ParsedBibleXml {
	name: string;
	abbreviation: string;
	language: string | null;
	sourceFormat: 'zefania' | 'osis' | 'simple' | 'opensong';
	licenseNote: string | null;
	books: ParsedBibleBook[];
}

function textContent(value: string): string {
	return decodeEntities(value.replace(/<[^>]+>/g, ' '))
		.replace(/\s+/g, ' ')
		.trim();
}

function attr(value: string, name: string): string | null {
	const match = value.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
	return match?.[2] || null;
}

function decodeEntities(value: string): string {
	const named: Record<string, string> = {
		nbsp: ' ',
		amp: '&',
		lt: '<',
		gt: '>',
		quot: '"',
		apos: "'"
	};
	return value.replace(/&(nbsp|amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (entity, key: string) => {
		key = key.toLowerCase();
		if (!key.startsWith('#')) return named[key];
		const code = key.startsWith('#x') ? parseInt(key.slice(2), 16) : Number(key.slice(1));
		return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
			? String.fromCodePoint(code)
			: entity;
	});
}

function readableOsisBookName(osisId: string): string {
	const names: Record<string, string> = {
		Gen: 'Genesis',
		Exod: 'Exodus',
		Lev: 'Leviticus',
		Num: 'Numbers',
		Deut: 'Deuteronomy',
		Josh: 'Joshua',
		Judg: 'Judges',
		Ruth: 'Ruth',
		'1Sam': '1 Samuel',
		'2Sam': '2 Samuel',
		'1Kgs': '1 Kings',
		'2Kgs': '2 Kings',
		'1Chr': '1 Chronicles',
		'2Chr': '2 Chronicles',
		Ezra: 'Ezra',
		Neh: 'Nehemiah',
		Esth: 'Esther',
		Job: 'Job',
		Ps: 'Psalms',
		Prov: 'Proverbs',
		Eccl: 'Ecclesiastes',
		Song: 'Song of Solomon',
		Isa: 'Isaiah',
		Jer: 'Jeremiah',
		Lam: 'Lamentations',
		Ezek: 'Ezekiel',
		Dan: 'Daniel',
		Hos: 'Hosea',
		Joel: 'Joel',
		Amos: 'Amos',
		Obad: 'Obadiah',
		Jonah: 'Jonah',
		Mic: 'Micah',
		Nah: 'Nahum',
		Hab: 'Habakkuk',
		Zeph: 'Zephaniah',
		Hag: 'Haggai',
		Zech: 'Zechariah',
		Mal: 'Malachi',
		Matt: 'Matthew',
		Mark: 'Mark',
		Luke: 'Luke',
		John: 'John',
		Acts: 'Acts',
		Rom: 'Romans',
		'1Cor': '1 Corinthians',
		'2Cor': '2 Corinthians',
		Gal: 'Galatians',
		Eph: 'Ephesians',
		Phil: 'Philippians',
		Col: 'Colossians',
		'1Thess': '1 Thessalonians',
		'2Thess': '2 Thessalonians',
		'1Tim': '1 Timothy',
		'2Tim': '2 Timothy',
		Titus: 'Titus',
		Phlm: 'Philemon',
		Heb: 'Hebrews',
		Jas: 'James',
		'1Pet': '1 Peter',
		'2Pet': '2 Peter',
		'1John': '1 John',
		'2John': '2 John',
		'3John': '3 John',
		Jude: 'Jude',
		Rev: 'Revelation'
	};
	return names[osisId] ?? osisId.replace(/\./g, ' ');
}

const bookNamesByNumber = [
	'Genesis',
	'Exodus',
	'Leviticus',
	'Numbers',
	'Deuteronomy',
	'Joshua',
	'Judges',
	'Ruth',
	'1 Samuel',
	'2 Samuel',
	'1 Kings',
	'2 Kings',
	'1 Chronicles',
	'2 Chronicles',
	'Ezra',
	'Nehemiah',
	'Esther',
	'Job',
	'Psalms',
	'Proverbs',
	'Ecclesiastes',
	'Song of Solomon',
	'Isaiah',
	'Jeremiah',
	'Lamentations',
	'Ezekiel',
	'Daniel',
	'Hosea',
	'Joel',
	'Amos',
	'Obadiah',
	'Jonah',
	'Micah',
	'Nahum',
	'Habakkuk',
	'Zephaniah',
	'Haggai',
	'Zechariah',
	'Malachi',
	'Matthew',
	'Mark',
	'Luke',
	'John',
	'Acts',
	'Romans',
	'1 Corinthians',
	'2 Corinthians',
	'Galatians',
	'Ephesians',
	'Philippians',
	'Colossians',
	'1 Thessalonians',
	'2 Thessalonians',
	'1 Timothy',
	'2 Timothy',
	'Titus',
	'Philemon',
	'Hebrews',
	'James',
	'1 Peter',
	'2 Peter',
	'1 John',
	'2 John',
	'3 John',
	'Jude',
	'Revelation'
];

function readableBookName(bookNumber: number): string {
	return bookNamesByNumber[bookNumber - 1] ?? `Book ${bookNumber}`;
}

function inferAbbreviation(name: string): string {
	const known = ['KJV', 'NKJV', 'ESV', 'LSB', 'NIV', 'NASB', 'CSB', 'NLT', 'WEB'];
	const upper = name.toUpperCase();
	if (upper.includes('WORLD ENGLISH BIBLE')) return 'WEB';
	return known.find((abbr) => upper.includes(abbr)) ?? name.slice(0, 12).toUpperCase();
}

function parseOsisVerseNumber(osisId: string): number {
	const match = osisId.match(/\.(\d+)(?:[a-z])?$/i);
	return Number(match?.[1] ?? 0);
}

export function parseBibleXmlFile(filePath: string): ParsedBibleXml {
	const stat = fs.statSync(filePath);
	if (!stat.isFile()) throw new Error('Choose a Bible XML file.');
	if (stat.size > 128 * 1024 * 1024) {
		throw new Error('Bible XML files must be 128 MB or smaller.');
	}
	const xml = fs.readFileSync(filePath, 'utf8');
	if (/<XMLBIBLE|<BIBLEBOOK/i.test(xml)) {
		return parseZefania(xml);
	}
	if (/<osis/i.test(xml)) {
		return parseOsis(xml);
	}
	if (/<bible\b/i.test(xml) && /<book\b/i.test(xml) && /<verse\b/i.test(xml)) {
		return parseSimpleBible(xml);
	}
	if (/<bible\b/i.test(xml) && /<b\b/i.test(xml) && /<v\b/i.test(xml)) {
		return parseOpenSong(xml);
	}
	throw new Error(
		'Unsupported Bible XML. Import Zefania, OSIS, OpenSong, or simple Bible XML first.'
	);
}

function parseZefania(xml: string): ParsedBibleXml {
	const rootStart = xml.match(/<XMLBIBLE\b[^>]*>/i)?.[0] ?? '';
	const name =
		attr(rootStart, 'biblename') ??
		xml.match(/<INFORMATION>[\s\S]*?<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ??
		'Imported Bible';
	const abbreviation = attr(rootStart, 'status') || name.slice(0, 12).toUpperCase();
	const language = attr(rootStart, 'language');
	const licenseNote =
		xml.match(/<INFORMATION>[\s\S]*?<rights>([\s\S]*?)<\/rights>/i)?.[1]?.trim() ?? null;
	const books: ParsedBibleBook[] = [];

	for (const bookMatch of xml.matchAll(/<BIBLEBOOK\b([^>]*)>([\s\S]*?)<\/BIBLEBOOK>/gi)) {
		const bookAttrs = bookMatch[1] ?? '';
		const bookBody = bookMatch[2] ?? '';
		const book: ParsedBibleBook = {
			code: attr(bookAttrs, 'bnumber'),
			name: attr(bookAttrs, 'bname') ?? attr(bookAttrs, 'bsname') ?? `Book ${books.length + 1}`,
			shortName: attr(bookAttrs, 'bsname'),
			chapters: []
		};
		for (const chapterMatch of bookBody.matchAll(/<CHAPTER\b([^>]*)>([\s\S]*?)<\/CHAPTER>/gi)) {
			const chapterNumber = Number(
				attr(chapterMatch[1] ?? '', 'cnumber') ?? book.chapters.length + 1
			);
			const verses = [...(chapterMatch[2] ?? '').matchAll(/<VERS\b([^>]*)>([\s\S]*?)<\/VERS>/gi)]
				.map((verseMatch) => ({
					number: Number(attr(verseMatch[1] ?? '', 'vnumber') ?? 0),
					text: textContent(verseMatch[2] ?? '')
				}))
				.filter((verse) => verse.number > 0 && verse.text);
			book.chapters.push({ number: chapterNumber, verses });
		}
		books.push(book);
	}

	return { name, abbreviation, language, sourceFormat: 'zefania', licenseNote, books };
}

function parseOsis(xml: string): ParsedBibleXml {
	const title = textContent(xml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? 'Imported Bible');
	const language = attr(xml.match(/<osisText\b[^>]*>/i)?.[0] ?? '', 'xml:lang');
	const books: ParsedBibleBook[] = [];

	for (const bookMatch of xml.matchAll(
		/<div\b([^>]*type=["']book["'][^>]*)>([\s\S]*?)(?=<div\b[^>]*type=["']book["']|<\/osisText>|$)/gi
	)) {
		const bookAttrs = bookMatch[1] ?? '';
		const bookBody = bookMatch[2] ?? '';
		const osisId = attr(bookAttrs, 'osisID') ?? `Book${books.length + 1}`;
		const book: ParsedBibleBook = {
			code: osisId,
			name: readableOsisBookName(osisId),
			shortName: osisId,
			chapters: []
		};
		for (const chapterMatch of bookBody.matchAll(
			/<chapter\b([^>]*)>([\s\S]*?)(?=<chapter\b|<\/div>|$)/gi
		)) {
			const chapterAttrs = chapterMatch[1] ?? '';
			// Milestone chapters come as <chapter sID/> ... <chapter eID/>; skip the end markers.
			if (/\beID\s*=/.test(chapterAttrs)) continue;
			const chapterId =
				attr(chapterAttrs, 'osisID') ??
				attr(chapterAttrs, 'osisRef') ??
				attr(chapterAttrs, 'sID') ??
				'';
			const chapterNumber = Number(
				attr(chapterAttrs, 'n') ?? chapterId.split('.')[1] ?? book.chapters.length + 1
			);
			const chapterBody = chapterMatch[2] ?? '';
			const verses = parseOsisVerses(chapterBody);
			book.chapters.push({ number: chapterNumber, verses });
		}
		books.push(book);
	}

	return {
		name: title,
		abbreviation: title.slice(0, 12).toUpperCase(),
		language,
		sourceFormat: 'osis',
		licenseNote: null,
		books
	};
}

function parseSimpleBible(xml: string): ParsedBibleXml {
	const rootStart = xml.match(/<bible\b[^>]*>/i)?.[0] ?? '';
	const name =
		attr(rootStart, 'translation') ??
		attr(rootStart, 'title') ??
		attr(rootStart, 'name') ??
		'Imported Bible';
	const language = attr(rootStart, 'language') ?? attr(rootStart, 'xml:lang');
	const licenseNote = attr(rootStart, 'status');
	const books: ParsedBibleBook[] = [];

	for (const bookMatch of xml.matchAll(/<book\b([^>]*)>([\s\S]*?)<\/book>/gi)) {
		const bookAttrs = bookMatch[1] ?? '';
		const bookBody = bookMatch[2] ?? '';
		const bookNumber = Number(attr(bookAttrs, 'number') ?? books.length + 1);
		const bookName = attr(bookAttrs, 'name') ?? readableBookName(bookNumber);
		const book: ParsedBibleBook = {
			code: Number.isFinite(bookNumber) ? String(bookNumber) : null,
			name: bookName,
			shortName: attr(bookAttrs, 'shortname') ?? attr(bookAttrs, 'shortName'),
			chapters: []
		};

		for (const chapterMatch of bookBody.matchAll(/<chapter\b([^>]*)>([\s\S]*?)<\/chapter>/gi)) {
			const chapterNumber = Number(
				attr(chapterMatch[1] ?? '', 'number') ?? book.chapters.length + 1
			);
			const verses = [...(chapterMatch[2] ?? '').matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)]
				.map((verseMatch) => ({
					number: Number(attr(verseMatch[1] ?? '', 'number') ?? 0),
					text: textContent(verseMatch[2] ?? '')
				}))
				.filter((verse) => verse.number > 0 && verse.text);
			book.chapters.push({ number: chapterNumber, verses });
		}
		books.push(book);
	}

	return {
		name,
		abbreviation: inferAbbreviation(name),
		language,
		sourceFormat: 'simple',
		licenseNote,
		books
	};
}

function parseOpenSong(xml: string): ParsedBibleXml {
	const rootStart = xml.match(/<bible\b[^>]*>/i)?.[0] ?? '';
	const name = attr(rootStart, 'n') ?? attr(rootStart, 'name') ?? 'Imported Bible';
	const language = attr(rootStart, 'language') ?? attr(rootStart, 'xml:lang');
	const books: ParsedBibleBook[] = [];

	for (const bookMatch of xml.matchAll(/<b\b([^>]*)>([\s\S]*?)<\/b>/gi)) {
		const bookAttrs = bookMatch[1] ?? '';
		const bookBody = bookMatch[2] ?? '';
		const book: ParsedBibleBook = {
			code: attr(bookAttrs, 'n'),
			name: attr(bookAttrs, 'n') ?? `Book ${books.length + 1}`,
			shortName: attr(bookAttrs, 'n'),
			chapters: []
		};
		for (const chapterMatch of bookBody.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gi)) {
			const chapterNumber = Number(attr(chapterMatch[1] ?? '', 'n') ?? book.chapters.length + 1);
			const verses = [...(chapterMatch[2] ?? '').matchAll(/<v\b([^>]*)>([\s\S]*?)<\/v>/gi)]
				.map((verseMatch) => ({
					number: Number(attr(verseMatch[1] ?? '', 'n') ?? 0),
					text: textContent(verseMatch[2] ?? '')
				}))
				.filter((verse) => verse.number > 0 && verse.text);
			book.chapters.push({ number: chapterNumber, verses });
		}
		books.push(book);
	}

	return {
		name,
		abbreviation: inferAbbreviation(name),
		language,
		sourceFormat: 'opensong',
		licenseNote: null,
		books
	};
}

function parseOsisVerses(chapterBody: string): { number: number; text: string }[] {
	const paired = [...chapterBody.matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)]
		.map((verseMatch) => {
			const verseId = attr(verseMatch[1] ?? '', 'osisID') ?? '';
			return {
				number: parseOsisVerseNumber(verseId),
				text: textContent(verseMatch[2] ?? '')
			};
		})
		.filter((verse) => verse.number > 0 && verse.text);
	if (paired.length > 0) return paired;

	const milestoneVerses: { number: number; text: string }[] = [];
	const starts = [...chapterBody.matchAll(/<verse\b([^>]*\bsID=["'][^"']+["'][^>]*)\/?>/gi)];
	for (let index = 0; index < starts.length; index += 1) {
		const start = starts[index];
		const attrs = start[1] ?? '';
		const verseId = attr(attrs, 'osisID') ?? attr(attrs, 'sID') ?? '';
		const number = parseOsisVerseNumber(verseId);
		if (number < 1 || start.index === undefined) continue;

		const textStart = start.index + start[0].length;
		const nextStartIndex = starts[index + 1]?.index;
		const endMarker = chapterBody
			.slice(textStart)
			.search(
				new RegExp(
					`<verse\\b[^>]*\\beID=["']${escapeRegExp(attr(attrs, 'sID') ?? '')}["'][^>]*\\/?>`,
					'i'
				)
			);
		const textEnd =
			endMarker >= 0
				? textStart + endMarker
				: nextStartIndex !== undefined
					? nextStartIndex
					: chapterBody.length;
		const text = textContent(chapterBody.slice(textStart, textEnd));
		if (text) milestoneVerses.push({ number, text });
	}
	return milestoneVerses;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
