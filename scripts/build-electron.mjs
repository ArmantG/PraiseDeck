import { build } from 'esbuild';
import './clean-electron-dist.mjs';

const legacy = process.env.PRAISEDECK_LEGACY === '1';
const shared = {
	bundle: true,
	platform: 'node',
	target: legacy ? 'node16' : 'node24',
	external: ['electron', 'better-sqlite3', 'yauzl', 'jszip']
};
await build({
	...shared,
	entryPoints: ['electron/main.ts'],
	format: legacy ? 'cjs' : 'esm',
	outfile: `electron/dist/main.${legacy ? 'cjs' : 'js'}`,
	...(legacy
		? {
				define: { 'import.meta.url': '__praisedeckModuleUrl' },
				banner: {
					js: 'var __praisedeckModuleUrl = require("node:url").pathToFileURL(__filename).href;'
				}
			}
		: {})
});
for (const [entry, name] of [
	['electron/preload.ts', 'preload'],
	['electron/live-preload.ts', 'live-preload'],
	['electron/lib/bible/import-worker.ts', 'bible-import-worker'],
	['electron/lib/data-worker.ts', 'data-worker']
]) {
	await build({
		...shared,
		external: ['electron', 'better-sqlite3'],
		entryPoints: [entry],
		format: 'cjs',
		outfile: `electron/dist/${name}.cjs`
	});
}
