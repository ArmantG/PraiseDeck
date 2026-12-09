export interface PresentationTimerState {
	durationMs: number;
	elapsedMs: number;
	startedAt: number | null;
}

export function presentationTimeRemaining(timer: PresentationTimerState, now: number): number {
	return (
		timer.durationMs -
		timer.elapsedMs -
		(timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt))
	);
}

export function formatPresentationTime(milliseconds: number): string {
	const seconds = Math.ceil(Math.abs(milliseconds) / 1000);
	return `${milliseconds < 0 ? '+' : ''}${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
