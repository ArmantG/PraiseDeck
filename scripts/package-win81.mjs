import './require-windows-legacy-build-host.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const stage = path.join(root, 'release', '.win81-app');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
function pnpm(args, cwd = root, env = process.env) {
	const result = spawnSync('pnpm', args, {
		cwd,
		env,
		stdio: 'inherit',
		shell: process.platform === 'win32'
	});
	if (result.error) throw result.error;
	if (result.status !== 0) process.exit(result.status ?? 1);
}

pnpm(['run', 'build'], root, { ...process.env, PRAISEDECK_LEGACY: '1' });
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
for (const directory of ['build', 'electron/dist'])
	fs.cpSync(path.join(root, directory), path.join(stage, directory), { recursive: true });
const dependencies = Object.fromEntries(
	Object.keys(pkg.dependencies).map((name) => [
		name,
		JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8'))
			.version
	])
);
dependencies['better-sqlite3'] = '9.6.0';
fs.writeFileSync(
	path.join(stage, 'package.json'),
	JSON.stringify(
		{
			name: pkg.name,
			version: pkg.version,
			private: true,
			description: pkg.description,
			author: pkg.author,
			main: 'electron/dist/main.cjs',
			type: 'commonjs',
			dependencies
		},
		null,
		2
	)
);
// Install into the isolated app only. electron-builder rebuilds SQLite for Electron 22.
pnpm(
	[
		'install',
		'--ignore-workspace',
		'--prod',
		'--ignore-scripts',
		'--config.node-linker=hoisted',
		'--no-frozen-lockfile'
	],
	stage
);
pnpm([
	'exec',
	'electron-builder',
	'--config',
	'electron-builder.win81.yml',
	'--win',
	'--x64',
	...(process.argv.includes('--dir') ? ['--dir'] : [])
]);
