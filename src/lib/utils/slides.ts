import type { SectionType, Slide, Song, SongSection, Theme, VideoFit } from '#lib/types.ts';

export type SplitMode = 'auto' | 2 | 4;

const SECTION_LABELS: Record<SectionType, string> = {
	verse: 'Verse',
	chorus: 'Chorus',
	bridge: 'Bridge',
	tag: 'Tag',
	ending: 'Ending',
	custom: 'Custom'
};

/**
 * Split a section's lyrics into slide-sized chunks based on the split mode.
 * - 'auto': break on blank lines, 2-4 lines per slide
 * - 2 or 4: fixed number of lines per slide
 */
function splitSectionLyrics(lyrics: string, splitMode: SplitMode): string[] {
	const sourceLines = lyrics.split(/\r?\n/);
	const lines = sourceLines.filter((l) => l.trim().length > 0);

	if (lines.length === 0) return [];

	if (splitMode === 'auto') {
		// Group by blank-line-separated stanzas, then cap at 4 lines per slide
		const stanzas: string[][] = [];
		let current: string[] = [];

		for (const line of sourceLines) {
			if (line.trim() === '') {
				if (current.length > 0) {
					stanzas.push(current);
					current = [];
				}
			} else {
				current.push(line);
			}
		}
		if (current.length > 0) stanzas.push(current);

		// If no blank lines, just split into groups of 2-4
		if (stanzas.length === 0) stanzas.push(lines);

		const slides: string[] = [];
		for (const stanza of stanzas) {
			if (stanza.length <= 4) {
				slides.push(stanza.join('\n'));
			} else {
				// Split long stanzas into pairs
				for (let i = 0; i < stanza.length; i += 2) {
					slides.push(stanza.slice(i, i + 2).join('\n'));
				}
			}
		}
		return slides;
	}

	// Fixed line count
	const linesPerSlide = splitMode;
	const slides: string[] = [];
	for (let i = 0; i < lines.length; i += linesPerSlide) {
		slides.push(lines.slice(i, i + linesPerSlide).join('\n'));
	}
	return slides;
}

/**
 * Reorder or repeat song sections for one service. `arrangement` holds indexes into
 * `sections`; invalid entries are dropped. An empty or missing arrangement keeps the
 * song's natural order.
 */
export function arrangeSections<T>(sections: T[], arrangement?: unknown): T[] {
	if (!Array.isArray(arrangement) || arrangement.length === 0) return sections;
	const arranged = arrangement.flatMap((index) =>
		Number.isInteger(index) && index >= 0 && index < sections.length
			? [sections[index as number]]
			: []
	);
	return arranged.length > 0 ? arranged : sections;
}

export function parseArrangement(customData: string | null): number[] | null {
	if (!customData) return null;
	try {
		const value = JSON.parse(customData)?.arrangement;
		if (!Array.isArray(value)) return null;
		const clean = value.filter((n): n is number => Number.isInteger(n) && n >= 0).slice(0, 100);
		return clean.length > 0 ? clean : null;
	} catch {
		return null;
	}
}

/**
 * Generate slides from a song's sections.
 * Each section becomes one or more slides based on the split mode.
 */
export function generateSlidesFromSong(
	song: Pick<Song, 'title'> & {
		sections: Pick<SongSection, 'lyrics' | 'section_type' | 'section_label'>[];
	},
	splitMode: SplitMode = 'auto',
	theme: Theme | null = null
): Slide[] {
	const slides: Slide[] = [];

	for (const section of song.sections) {
		const chunks = splitSectionLyrics(section.lyrics, splitMode);
		const label = section.section_label || SECTION_LABELS[section.section_type];

		for (const chunk of chunks) {
			slides.push({
				type: 'text',
				body: chunk,
				sectionLabel: label,
				title: song.title,
				theme
			});
		}
	}

	return slides;
}

/**
 * Generate slides from a single section (for previewing).
 */
export function generateSlidesFromSection(
	section: SongSection,
	splitMode: SplitMode = 'auto',
	theme: Theme | null = null
): Slide[] {
	const chunks = splitSectionLyrics(section.lyrics, splitMode);
	const label = section.section_label || SECTION_LABELS[section.section_type];

	return chunks.map((chunk) => ({
		type: 'text' as const,
		body: chunk,
		sectionLabel: label,
		theme
	}));
}

/**
 * Create a slide from plain text (for testing/quick display).
 */
export function createTextSlide(text: string, title?: string): Slide {
	return {
		type: 'text',
		body: text,
		title
	};
}

/**
 * Create a slide from an image file path.
 */
export function createImageSlide(filePath: string, title?: string): Slide {
	return {
		type: 'image',
		filePath,
		title
	};
}

/**
 * Create a slide from a video file path.
 */
export function createVideoSlide(
	filePath: string,
	title?: string,
	subtitles: Pick<
		Slide,
		'subtitlePath' | 'subtitleSourcePath' | 'subtitleOffsetMs' | 'subtitlePosition'
	> = {},
	videoFit?: VideoFit
): Slide {
	return {
		type: 'video',
		filePath,
		title,
		...subtitles,
		videoFit
	};
}

/**
 * Create a slide from an audio file path.
 */
export function createAudioSlide(filePath: string, title?: string): Slide {
	return {
		type: 'audio',
		filePath,
		title
	};
}
