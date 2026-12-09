export function basenameFromPath(filePath: string): string {
	const normalized = filePath.replace(/\\/g, '/');
	const name = normalized.split('/').filter(Boolean).at(-1);
	return name || filePath || 'Media';
}

export function extensionFromPath(filePath: string): string {
	const name = basenameFromPath(filePath);
	const dotIndex = name.lastIndexOf('.');
	if (dotIndex < 0 || dotIndex === name.length - 1) return '';
	return name.slice(dotIndex + 1).toLowerCase();
}
