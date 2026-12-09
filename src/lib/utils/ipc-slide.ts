import type { Slide, Theme } from '#lib/types.ts';

function cloneTheme(theme: Theme | null | undefined): Theme | null | undefined {
	if (theme === null || theme === undefined) return theme;
	return { ...theme };
}

export function cloneSlideForIpc(slide: Slide): Slide {
	const cloned: Slide = { ...slide };
	if ('theme' in cloned) {
		cloned.theme = cloneTheme(cloned.theme);
	}
	return cloned;
}
