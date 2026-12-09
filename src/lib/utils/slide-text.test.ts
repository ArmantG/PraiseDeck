import { describe, expect, test } from 'vitest';
import type { Slide } from '#lib/types.ts';
import {
	liveSlideFontSize,
	previewSlideFontSize,
	selectedPreviewSlideFontSize
} from './slide-text';

describe('slide text sizing', () => {
	test('boosts short lyric slides for the live output', () => {
		const slide: Slide = {
			type: 'text',
			body: 'Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy! Merciful and mighty!\nGod in three Persons, blessed Trinity!'
		};

		expect(liveSlideFontSize(slide, '3rem')).toBe(
			'clamp(3rem, calc(3rem * 1.08 + 2.2cqh), calc(3rem * 1.52))'
		);
		expect(selectedPreviewSlideFontSize(slide, '3rem')).toContain('3.2cqh');
	});

	test('keeps long slides from growing beyond the selected font size', () => {
		const slide: Slide = {
			type: 'text',
			body: Array.from(
				{ length: 12 },
				(_, index) => `Line ${index + 1} with enough words to fill the slide`
			).join('\n')
		};

		expect(liveSlideFontSize(slide, '3rem')).toBe(
			'clamp(calc(3rem * 0.72), calc(3rem * 0.82 + 0.55cqh), 3rem)'
		);
		expect(selectedPreviewSlideFontSize(slide, '3rem')).toContain('1.6cqh');
	});

	test('leaves compact side previews on the thumbnail scale', () => {
		expect(previewSlideFontSize(null, '3rem')).toBe(
			'clamp(0.74rem, calc(3rem * 0.18 + 2.2cqw), 1.7rem)'
		);
	});
});
