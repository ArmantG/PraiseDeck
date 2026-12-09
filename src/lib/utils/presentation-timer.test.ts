import { describe, expect, test } from 'vitest';
import { presentationTimeRemaining, formatPresentationTime } from './presentation-timer';

describe('presentation countdown', () => {
	test('accounts for wall-clock time when ticks are delayed', () => {
		expect(
			presentationTimeRemaining({ durationMs: 60_000, elapsedMs: 5_000, startedAt: 10_000 }, 35_000)
		).toBe(30_000);
	});
	test('preserves paused time and resumes from the accumulated elapsed time', () => {
		expect(
			presentationTimeRemaining({ durationMs: 60_000, elapsedMs: 25_000, startedAt: null }, 100_000)
		).toBe(35_000);
		expect(
			presentationTimeRemaining(
				{ durationMs: 60_000, elapsedMs: 25_000, startedAt: 100_000 },
				110_000
			)
		).toBe(25_000);
	});
	test('counts overtime and formats it distinctly', () => {
		expect(
			presentationTimeRemaining({ durationMs: 60_000, elapsedMs: 0, startedAt: 1_000 }, 66_000)
		).toBe(-5_000);
		expect(formatPresentationTime(-5_000)).toBe('+00:05');
		expect(formatPresentationTime(59_100)).toBe('01:00');
		expect(formatPresentationTime(0)).toBe('00:00');
	});
});
