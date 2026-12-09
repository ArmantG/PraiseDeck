import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const legacy = process.argv.includes('--legacy');
const candidates = legacy
	? ['release/win81-legacy/win-unpacked/PraiseDeck.exe']
	: [
			'release/win-unpacked/PraiseDeck.exe',
			'release/mac-arm64/PraiseDeck.app/Contents/MacOS/PraiseDeck',
			'release/linux-unpacked/praisedeck',
			'release/linux-unpacked/PraiseDeck'
		];
const executable = candidates.find((file) => fs.existsSync(file));
if (!executable) throw new Error('Package the target app before running packaged verification.');
const result = spawnSync(
	'pnpm',
	[
		'exec',
		'playwright',
		'test',
		'tests/projection.e2e.ts',
		'tests/bundled-bible.e2e.ts',
		'tests/new-features.e2e.ts'
	],
	{
		stdio: 'inherit',
		shell: process.platform === 'win32',
		env: { ...process.env, PRAISEDECK_E2E_APP: path.resolve(executable) }
	}
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
