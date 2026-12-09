import type { Slide } from '#lib/types.ts';
import {
	defaultBibleSlideFontSize,
	defaultTextSlideFontSize,
	liveSlideFontSize
} from './slide-text';
import { projectionFontFamily } from './projection-fonts';

export interface SlideTextFit {
	fontSize: number;
	preferredSize: number;
	overflow: boolean;
}

// Attach only in the browser. All measurements use the unscaled 1280 × 720 stage.
export function fitSlideText(
	container: HTMLElement,
	slide: Slide,
	onFit?: (fit: SlideTextFit) => void
) {
	const copy = container.querySelector<HTMLElement>('.slide-output-copy');
	if (!copy) return;
	// Read each reactive input in the attachment, so editing a loaded font or a footer refits too.
	const preferredSize = liveSlideFontSize(
		slide,
		slide.type === 'bible' ? defaultBibleSlideFontSize : defaultTextSlideFontSize
	);
	const family = projectionFontFamily(slide.theme?.font_family, slide.type === 'bible');
	const sample = `${slide.body ?? ''} ${slide.reference ?? ''} ${slide.translation ?? ''}`;
	container.style.padding = stagePadding(slide.theme?.padding ?? undefined);
	copy.style.fontFamily = family;
	let frame = 0;
	let disposed = false;

	function fit() {
		if (!copy || disposed) return;
		copy.style.fontSize = preferredSize;
		const style = getComputedStyle(container);
		const footer = container.querySelector('footer');
		const availableHeight =
			container.clientHeight -
			parseFloat(style.paddingTop) -
			parseFloat(style.paddingBottom) -
			(footer ? footer.offsetHeight + parseFloat(style.rowGap) : 0);
		const availableWidth =
			container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
		const fits = () =>
			copy.scrollHeight <= availableHeight - 2 && copy.scrollWidth <= availableWidth;
		const preferredPixels = parseFloat(getComputedStyle(copy).fontSize);
		let low = 1;
		let high = preferredPixels;
		if (!fits()) {
			// Bounded search: fewer layout reads than decrementing one pixel at a time.
			for (let step = 0; step < 12 && high - low > 0.1; step++) {
				const middle = (low + high) / 2;
				copy.style.fontSize = `${middle}px`;
				if (fits()) low = middle;
				else high = middle;
			}
			copy.style.fontSize = `${low}px`;
		}
		onFit?.({
			fontSize: parseFloat(getComputedStyle(copy).fontSize),
			preferredSize: preferredPixels,
			overflow: !fits()
		});
	}

	function schedule() {
		if (disposed) return;
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(fit);
	}

	const observer = new ResizeObserver(schedule);
	observer.observe(container);
	document.fonts.addEventListener('loadingdone', schedule);
	void document.fonts.load(`500 48px ${family}`, sample).then(schedule, schedule);
	schedule();
	return () => {
		disposed = true;
		cancelAnimationFrame(frame);
		observer.disconnect();
		document.fonts.removeEventListener('loadingdone', schedule);
	};
}

export function stagePadding(padding = '72px 88px'): string {
	// Historical placement presets stored vh; their reference must be the stage, not the window.
	return padding.replace(/(-?[\d.]+)vh\b/g, (_, value: string) => `${Number(value) * 7.2}px`);
}
