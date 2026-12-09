import type { Slide } from '#lib/types.ts';

const DEFAULT_TEXT_SIZE = '3rem';
const DEFAULT_BIBLE_SIZE = '2.75rem';

export const standardSlideSizePresets = [
	{ label: 'Small', value: '2.25rem' },
	{ label: 'Standard', value: '2.75rem' },
	{ label: 'Large', value: '3.25rem' },
	{ label: 'Extra large', value: '3.75rem' }
] as const;

export const standardSlidePositions = [
	{ label: 'Centered', value: '72px 88px' },
	{ label: 'Top', value: '72px 88px 40vh' },
	{ label: 'Upper third', value: '18vh 88px 36vh' },
	{ label: 'Middle third', value: '28vh 88px' },
	{ label: 'Lower third', value: '40vh 88px 72px' },
	{ label: 'Wide', value: '72px 128px' },
	{ label: 'Safe margins', value: '96px 120px' }
] as const;

export function slideFontSize(slide: Slide | null, fallback = DEFAULT_TEXT_SIZE) {
	return slide?.theme?.font_size ?? fallback;
}

function slideDensity(slide: Slide | null) {
	const body = slide?.body?.trim() ?? '';
	if (!body) return 'short';
	const lineCount = body.split(/\r?\n/).filter((line) => line.trim()).length;
	const characterCount = body.replace(/\s+/g, ' ').length;
	if (lineCount <= 5 && characterCount <= 260) return 'short';
	if (lineCount <= 8 && characterCount <= 420) return 'medium';
	return 'long';
}

export function liveSlideFontSize(slide: Slide | null, fallback = DEFAULT_TEXT_SIZE) {
	const size = slideFontSize(slide, fallback);
	const density = slideDensity(slide);
	if (density === 'short') {
		return `clamp(${size}, calc(${size} * 1.08 + 2.2cqh), calc(${size} * 1.52))`;
	}
	if (density === 'medium') {
		return `clamp(calc(${size} * 0.88), calc(${size} * 0.96 + 1.2cqh), calc(${size} * 1.32))`;
	}
	return `clamp(calc(${size} * 0.72), calc(${size} * 0.82 + 0.55cqh), ${size})`;
}

export function previewSlideFontSize(slide: Slide | null, fallback = DEFAULT_TEXT_SIZE) {
	const size = slideFontSize(slide, fallback);
	return `clamp(0.74rem, calc(${size} * 0.18 + 2.2cqw), 1.7rem)`;
}

export function selectedPreviewSlideFontSize(slide: Slide | null, fallback = DEFAULT_TEXT_SIZE) {
	const size = slideFontSize(slide, fallback);
	const density = slideDensity(slide);
	if (density === 'short') {
		return `clamp(1.3rem, calc(${size} * 0.7 + 3.2cqh), calc(${size} * 1.26))`;
	}
	if (density === 'medium') {
		return `clamp(1.15rem, calc(${size} * 0.5 + 2.4cqh), calc(${size} * 1.08))`;
	}
	return `clamp(1rem, calc(${size} * 0.36 + 1.6cqh), calc(${size} * 0.82))`;
}

export const defaultTextSlideFontSize = DEFAULT_TEXT_SIZE;
export const defaultBibleSlideFontSize = DEFAULT_BIBLE_SIZE;
