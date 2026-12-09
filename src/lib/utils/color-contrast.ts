function relativeLuminance(color: string | null | undefined) {
	const hex = color?.trim().match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
	if (!hex) return null;
	const full = hex.length === 3 ? [...hex].map((digit) => digit.repeat(2)).join('') : hex;
	const [red, green, blue] = [0, 2, 4].map((index) => {
		const channel = Number.parseInt(full.slice(index, index + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function colorContrast(first: string | null | undefined, second: string | null | undefined) {
	const a = relativeLuminance(first);
	const b = relativeLuminance(second);
	if (a === null || b === null) return null;
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
