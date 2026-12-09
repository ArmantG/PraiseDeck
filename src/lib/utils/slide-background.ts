import type { Slide, Theme } from '#lib/types.ts';
import { toMediaUrl } from '#lib/utils/media-url.ts';

type BackgroundTheme = Pick<
	Theme,
	| 'background_color'
	| 'background_image_path'
	| 'background_fit'
	| 'background_position'
	| 'background_overlay_opacity'
>;

function cssUrl(filePath: string) {
	return `url("${toMediaUrl(filePath).replace(/["\\]/g, '\\$&')}")`;
}

function overlayOpacity(theme: BackgroundTheme) {
	const value = theme.background_overlay_opacity ?? 42;
	return Math.min(0.8, Math.max(0, value / 100));
}

export function slideBackgroundStyle(slide: Slide | null) {
	const color = slide?.theme?.background_color ?? '#151217';
	const imagePath = slide?.theme?.background_image_path;
	if (!imagePath || !slide?.theme) return color;
	const opacity = overlayOpacity(slide.theme);
	const fit = slide.theme.background_fit ?? 'cover';
	const position = slide.theme.background_position ?? 'center';
	return `linear-gradient(rgba(0, 0, 0, ${opacity}), rgba(0, 0, 0, ${opacity})), ${cssUrl(
		imagePath
	)} ${position} / ${fit} no-repeat, ${color}`;
}

export function slideTextShadow(slide: Slide | null) {
	return slide?.theme?.background_image_path ? '0 3px 24px rgba(0, 0, 0, 0.62)' : 'none';
}
