// Keep the saved Inter value compatible with existing services; resolve it at render time.
export const FONT_OPTIONS = [
	{ label: 'Inter · Simple', value: 'Inter, Segoe UI, system-ui, sans-serif' },
	{ label: 'Source Sans 3 · Clear', value: '"Source Sans 3 Variable", sans-serif' },
	{ label: 'EB Garamond · Scripture', value: '"EB Garamond Variable", Georgia, serif' },
	{ label: 'Cinzel · Classical titles', value: '"Cinzel Variable", Georgia, serif' },
	{ label: 'Cormorant Garamond · Elegant', value: '"Cormorant Garamond Variable", Georgia, serif' },
	{ label: 'Classic serif · System', value: 'Cambria, Georgia, "Times New Roman", serif' },
	{
		label: 'Scripture serif · System',
		value: 'Georgia, Cambria, "DejaVu Serif", "Times New Roman", serif'
	}
] as const;

export const DEFAULT_BIBLE_FONT = FONT_OPTIONS[2].value;

export function projectionFontFamily(value?: string | null, bible = false): string {
	const family = value ?? (bible ? DEFAULT_BIBLE_FONT : FONT_OPTIONS[0].value);
	return /^['"]?Inter['"]?\s*,/.test(family) ? `"Inter Variable", ${family}` : family;
}
