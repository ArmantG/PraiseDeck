import type { BibleSearchResult, BibleVerseResult, Slide } from '#lib/types.ts';

function buildVerseLine(verse: BibleVerseResult): string {
	return `${verse.verse} ${verse.text.trim()}`;
}

export function generateBibleSlides(
	verses: BibleVerseResult[],
	reference: string,
	translation: string
): Slide[] {
	const slides: Slide[] = [];
	let current: string[] = [];
	let lineCount = 0;

	for (const verse of verses) {
		const line = buildVerseLine(verse);
		const estimatedLines = Math.max(1, Math.ceil(line.length / 58));
		if (current.length > 0 && lineCount + estimatedLines > 5) {
			slides.push({
				type: 'bible',
				body: current.join('\n'),
				reference,
				translation,
				title: reference
			});
			current = [];
			lineCount = 0;
		}
		current.push(line);
		lineCount += estimatedLines;
	}

	if (current.length > 0) {
		slides.push({
			type: 'bible',
			body: current.join('\n'),
			reference,
			translation,
			title: reference
		});
	}

	return slides;
}

export function slidesFromBibleResult(result: BibleSearchResult): Slide[] {
	return generateBibleSlides(result.verses, result.reference, result.bible.abbreviation);
}
