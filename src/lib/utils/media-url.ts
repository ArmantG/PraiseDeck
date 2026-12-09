export function toMediaUrl(filePath: string): string {
	return `local-media://file/${encodeURIComponent(filePath)}`;
}
