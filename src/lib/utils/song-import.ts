import type { SectionType } from '#lib/types.ts';

export interface ParsedSongSection {
	section_type: SectionType;
	section_label: string | null;
	lyrics: string;
}

export interface ParsedSong {
	title: string;
	author: string | null;
	copyright: string | null;
	ccli_number: string | null;
	key: string | null;
	sections: ParsedSongSection[];
	source: string;
}

export interface SongImportResult {
	songs: ParsedSong[];
	errors: string[];
}

export const MAX_IMPORT_FILE_BYTES = 5_000_000;
export const MAX_SONGS_PER_IMPORT = 2000;

const CHORD = /\[[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M)?\d*(?:\/[A-G][#b]?)?\]/g;

interface HeaderInfo {
	type: SectionType;
	label: string;
}

const CUSTOM_SECTION_NAMES: Record<string, string> = {
	prechorus: 'Pre-Chorus',
	intro: 'Intro',
	misc: 'Misc',
	interlude: 'Interlude',
	instrumental: 'Instrumental',
	turnaround: 'Turnaround',
	vamp: 'Vamp'
};

/** Recognise "Verse 1", "[Chorus]", "Pre-Chorus:", "V2", "Bridge", "Misc" etc. */
export function parseSectionHeader(line: string): HeaderInfo | null {
	const text = line
		.trim()
		.replace(/^[[({]+|[\])}:]+$/g, '')
		.trim();
	const m =
		/^(verse|v|chorus|ch|c|refrain|pre[- ]?chorus|bridge|b|tag|ending|outro|intro|misc|interlude|instrumental|turnaround|vamp)\s*(\d{1,2})?$/i.exec(
			text
		);
	if (!m) return null;
	const word = m[1].toLowerCase().replace(/[- ]/g, '');
	const n = m[2] ? ` ${Number(m[2])}` : '';
	switch (word) {
		case 'verse':
		case 'v':
			return { type: 'verse', label: `Verse${n}` };
		case 'chorus':
		case 'ch':
		case 'c':
		case 'refrain':
			return { type: 'chorus', label: `Chorus${n}` };
		case 'bridge':
		case 'b':
			return { type: 'bridge', label: `Bridge${n}` };
		case 'tag':
			return { type: 'tag', label: `Tag${n}` };
		case 'ending':
		case 'outro':
			return { type: 'ending', label: `Ending${n}` };
		default:
			return { type: 'custom', label: `${CUSTOM_SECTION_NAMES[word] ?? 'Section'}${n}` };
	}
}

function clean(value: string | null | undefined, max: number): string | null {
	const v = (value ?? '').replace(/\0/g, '').trim();
	return v ? v.slice(0, max) : null;
}

function titleFromFilename(name: string): string {
	return name
		.replace(/\.[^.]+$/, '')
		.replace(/[_]+/g, ' ')
		.trim();
}

function finish(
	song: Omit<ParsedSong, 'sections'> & { sections: ParsedSongSection[] }
): ParsedSong | null {
	const sections = song.sections
		.map((s) => ({ ...s, lyrics: s.lyrics.replace(/\0/g, '').trim().slice(0, 50_000) }))
		.filter((s) => s.lyrics.length > 0)
		.slice(0, 200);
	if (!song.title || sections.length === 0) return null;
	return { ...song, title: song.title.slice(0, 200), sections };
}

// ── Plain text / ChordPro ────────────────────────────────────────────

function splitMultiSong(text: string): string[] {
	return text
		.split(/^\s*(?:-{3,}|={3,})\s*$/m)
		.map((block) => block.trim())
		.filter(Boolean);
}

interface Builder {
	sections: ParsedSongSection[];
	verseCount: number;
	lines: string[];
	type: SectionType;
	label: string | null;
	explicit: boolean;
}

function newBuilder(): Builder {
	return { sections: [], verseCount: 0, lines: [], type: 'verse', label: null, explicit: false };
}

function flush(b: Builder) {
	const lyrics = b.lines.join('\n').trim();
	b.lines = [];
	if (!lyrics) {
		b.explicit = false;
		return;
	}
	let { type, label } = b;
	if (!b.explicit) {
		b.verseCount += 1;
		type = 'verse';
		label = `Verse ${b.verseCount}`;
	} else if (type === 'verse' && label === 'Verse') {
		b.verseCount += 1;
		label = `Verse ${b.verseCount}`;
	}
	b.sections.push({ section_type: type, section_label: label, lyrics });
	b.explicit = false;
	b.type = 'verse';
	b.label = null;
}

function parseTextBlock(block: string, fallbackTitle: string, source: string): ParsedSong | null {
	const rawLines = block.replace(/\r\n?/g, '\n').split('\n');
	const meta: Record<string, string> = {};
	const b = newBuilder();
	let title = '';
	let titleChecked = false;
	let inFooter = false;

	for (let i = 0; i < rawLines.length; i += 1) {
		const raw = rawLines[i];
		const line = raw.trim();

		if (inFooter) {
			if (!line) continue;
			if (
				/^for use solely with\b.*songselect/i.test(line) ||
				/\bwww\.ccli\.com\b/i.test(line) ||
				/^ccli\s+licen[cs]e\b/i.test(line)
			) {
				continue;
			}
			if (/^(?:©|\(c\)|copyright\b)/i.test(line)) {
				meta.copyright = meta.copyright ? `${meta.copyright}; ${line}` : line;
				continue;
			}
			if (!meta.author) {
				meta.author = line
					.split('|')
					.map((part) => part.trim())
					.filter(Boolean)
					.join(', ');
			}
			continue;
		}

		const ccliMatch = /^ccli\s*(?:song\s*)?(?:#|number|no\.?)?\s*:?\s*(\d+)\b/i.exec(line);
		if (ccliMatch) {
			flush(b);
			meta.ccli = meta.ccli || ccliMatch[1];
			inFooter = true;
			titleChecked = true;
			continue;
		}

		const directive = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i.exec(line);
		if (directive) {
			const key = directive[1].toLowerCase();
			const value = directive[2] ?? '';
			if (key === 'title' || key === 't') title = value;
			else if (key === 'subtitle' || key === 'st' || key === 'artist' || key === 'author')
				meta.author = meta.author || value;
			else if (key === 'key') meta.key = value;
			else if (key === 'copyright') meta.copyright = value;
			else if (key === 'ccli' || key === 'ccli_number') meta.ccli = value;
			else if (/^(start_of_|sov$|soc$|sob$)/.test(key)) {
				flush(b);
				const kind = key.includes('chorus') || key === 'soc' ? 'chorus' : 'verse';
				const h = parseSectionHeader(value || kind);
				b.type = h?.type ?? (kind as SectionType);
				b.label = h?.label ?? (kind === 'chorus' ? 'Chorus' : 'Verse');
				b.explicit = true;
			} else if (/^(end_of_|eov$|eoc$|eob$)/.test(key)) flush(b);
			else if (key === 'comment' || key === 'c' || key === 'ci') {
				const h = parseSectionHeader(value);
				if (h) {
					flush(b);
					b.type = h.type;
					b.label = h.label;
					b.explicit = true;
				}
			}
			titleChecked = true;
			continue;
		}

		if (!titleChecked) {
			titleChecked = true;
			if (line && !parseSectionHeader(line) && (rawLines[i + 1] ?? '').trim() === '') {
				title = line;
				continue;
			}
		}

		const header = line ? parseSectionHeader(line) : null;
		if (header) {
			flush(b);
			b.type = header.type;
			b.label = header.label;
			b.explicit = true;
			continue;
		}

		if (!line) {
			// A blank line ends a stanza (explicit headers end here too).
			flush(b);
			continue;
		}
		b.lines.push(raw.replace(CHORD, '').trimEnd());
	}
	flush(b);

	return finish({
		title: (title || fallbackTitle).trim(),
		author: clean(meta.author, 200),
		copyright: clean(meta.copyright, 500),
		ccli_number: clean(meta.ccli, 80),
		key: clean(meta.key, 40),
		sections: b.sections,
		source
	});
}

export function parseTextSongs(text: string, filename: string): SongImportResult {
	const result: SongImportResult = { songs: [], errors: [] };
	const blocks = splitMultiSong(text);
	const base = titleFromFilename(filename);
	if (blocks.length === 0) result.errors.push(`${filename}: file is empty.`);
	for (const [index, block] of blocks.entries()) {
		const fallback = blocks.length > 1 ? `${base} ${index + 1}` : base;
		const song = parseTextBlock(block, fallback, filename);
		if (song) result.songs.push(song);
		else result.errors.push(`${filename}: song ${index + 1} has no lyrics.`);
	}
	return result;
}

// ── OpenLyrics (OpenLP, Zionworx, etc.) ──────────────────────────────

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'"
};

function decodeEntities(value: string): string {
	return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
		if (entity[0] === '#') {
			const code =
				entity[1].toLowerCase() === 'x'
					? Number.parseInt(entity.slice(2), 16)
					: Number.parseInt(entity.slice(1), 10);
			return Number.isFinite(code) && code > 0 && code < 0x110000
				? String.fromCodePoint(code)
				: match;
		}
		return ENTITIES[entity.toLowerCase()] ?? match;
	});
}

function xmlText(fragment: string): string {
	return decodeEntities(
		fragment.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
	);
}

function firstTag(xml: string, tag: string): string | null {
	const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
	return m ? xmlText(m[1]).trim() : null;
}

function allTags(xml: string, tag: string): string[] {
	return [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi'))]
		.map((m) => xmlText(m[1]).trim())
		.filter(Boolean);
}

const OL_TYPES: Record<string, SectionType> = {
	v: 'verse',
	c: 'chorus',
	p: 'custom',
	b: 'bridge',
	e: 'ending',
	i: 'custom',
	o: 'custom'
};

const OL_NAMES: Record<string, string> = {
	v: 'Verse',
	c: 'Chorus',
	p: 'Pre-Chorus',
	b: 'Bridge',
	e: 'Ending',
	i: 'Intro',
	o: 'Other'
};

export function parseOpenLyrics(xml: string, filename: string): SongImportResult {
	const result: SongImportResult = { songs: [], errors: [] };
	if (!/<song[\s>]/i.test(xml)) {
		result.errors.push(`${filename}: not an OpenLyrics song file.`);
		return result;
	}
	const props = /<properties[\s>][\s\S]*?<\/properties>/i.exec(xml)?.[0] ?? '';
	const title = firstTag(props, 'title') || titleFromFilename(filename);
	const authors = allTags(props, 'author').join(', ');
	const lyricsXml = /<lyrics[\s>][\s\S]*?<\/lyrics>/i.exec(xml)?.[0] ?? '';

	const sections: ParsedSongSection[] = [];
	for (const m of lyricsXml.matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)) {
		const name = /name\s*=\s*"([^"]*)"/i.exec(m[1])?.[1] ?? '';
		const nameMatch = /^([a-z])\s*(\d*)/i.exec(name);
		const code = nameMatch?.[1].toLowerCase() ?? 'v';
		const num = nameMatch?.[2] ? ` ${Number(nameMatch[2])}` : '';
		const body = m[2]
			.replace(/<chord\b[^>]*\/>/gi, '')
			.replace(/<chord\b[^>]*>[\s\S]*?<\/chord>/gi, '')
			.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<\/lines>\s*<lines[^>]*>/gi, '\n');
		const lyrics = xmlText(body)
			.split('\n')
			.map((l) => l.trim())
			.filter((l, i, arr) => l || (i > 0 && i < arr.length - 1))
			.join('\n');
		sections.push({
			section_type: OL_TYPES[code] ?? 'custom',
			section_label: `${OL_NAMES[code] ?? 'Section'}${num}`,
			lyrics
		});
	}

	const song = finish({
		title,
		author: clean(authors, 200),
		copyright: clean(firstTag(props, 'copyright'), 500),
		ccli_number: clean(firstTag(props, 'ccliNo'), 80),
		key: clean(firstTag(props, 'key'), 40),
		sections,
		source: filename
	});
	if (song) result.songs.push(song);
	else result.errors.push(`${filename}: no lyrics found.`);
	return result;
}

// ── CCLI SongSelect (.usr) ───────────────────────────────────────────

function splitUsrTokens(value: string): string[] {
	const parts = value.split('/t');
	if (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
	return parts;
}

export function parseSongSelectUsr(text: string, filename: string): SongImportResult {
	const result: SongImportResult = { songs: [], errors: [] };
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	const entries: { ccliFromHeader: string | null; props: Record<string, string> }[] = [];
	let current: { ccliFromHeader: string | null; props: Record<string, string> } | null = null;

	for (const rawLine of lines) {
		const trimmed = rawLine.trim();
		if (!trimmed) continue;
		const iniSection = /^\[([^\]]+)\]$/.exec(trimmed);
		if (iniSection) {
			const songHeader = /^S(?:\s+[A-Z]?(\d+))?$/i.exec(iniSection[1].trim());
			if (songHeader) {
				current = { ccliFromHeader: songHeader[1] ?? null, props: {} };
				entries.push(current);
			} else {
				current = null;
			}
			continue;
		}
		if (!current) continue;
		const eq = trimmed.indexOf('=');
		if (eq <= 0) continue;
		const key = trimmed.slice(0, eq).trim().toLowerCase();
		current.props[key] = trimmed.slice(eq + 1);
	}

	if (entries.length === 0) {
		result.errors.push(`${filename}: not a CCLI SongSelect .usr file.`);
		return result;
	}

	for (const [index, entry] of entries.entries()) {
		const p = entry.props;
		const fields = splitUsrTokens(p.fields ?? '');
		const words = splitUsrTokens(p.words ?? '');
		let fallbackVerse = 0;
		const sections: ParsedSongSection[] = words.map((rawWords, i) => {
			const lyrics = rawWords
				.replace(/\/r\/n|\/n/gi, '\n')
				.split('\n')
				.map((l) => l.trimEnd())
				.join('\n')
				.trim();
			const rawField = (fields[i] ?? '').trim();
			const parsed = rawField ? parseSectionHeader(rawField) : null;
			if (parsed) {
				return { section_type: parsed.type, section_label: parsed.label, lyrics };
			}
			if (rawField) {
				return { section_type: 'custom', section_label: rawField, lyrics };
			}
			fallbackVerse += 1;
			return { section_type: 'verse', section_label: `Verse ${fallbackVerse}`, lyrics };
		});

		const author = (p.author ?? '')
			.split('|')
			.map((a) => a.trim())
			.filter(Boolean)
			.join(', ');
		const copyright = (p.copyright ?? '')
			.split('|')
			.map((c) => c.trim())
			.filter(Boolean)
			.join('; ');
		const key =
			(p.keys ?? p.key ?? '')
				.split('|')
				.map((k) => k.trim())
				.find(Boolean) ?? null;

		const base = titleFromFilename(filename);
		const fallbackTitle = entries.length > 1 ? `${base} ${index + 1}` : base;
		const song = finish({
			title: (p.title ?? '').trim() || fallbackTitle,
			author: clean(author, 200),
			copyright: clean(copyright, 500),
			ccli_number: clean(p.ccli ?? entry.ccliFromHeader, 80),
			key: clean(key, 40),
			sections,
			source: filename
		});
		if (song) result.songs.push(song);
		else result.errors.push(`${filename}: song ${index + 1} has no lyrics.`);
	}

	return result;
}

// ── Entry point ──────────────────────────────────────────────────────

export function parseSongFile(filename: string, text: string): SongImportResult {
	const body = text.replace(/^\uFEFF/, '');
	if (body.length > MAX_IMPORT_FILE_BYTES) {
		return { songs: [], errors: [`${filename}: file is too large to import.`] };
	}
	const trimmed = body.trimStart();
	if (/\.xml$/i.test(filename) || /^<\?xml|^<song[\s>]/i.test(trimmed)) {
		return parseOpenLyrics(body, filename);
	}
	if (
		/\.usr$/i.test(filename) ||
		(/^\[S(?:\s+[^\]]+)?\]/im.test(trimmed) && /^Words=/im.test(trimmed))
	) {
		return parseSongSelectUsr(body, filename);
	}
	return parseTextSongs(body, filename);
}

export function normalizeSongTitle(title: string): string {
	return title
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}
