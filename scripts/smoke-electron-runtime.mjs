import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

const requiredFiles = [
	'build/index.html',
	'electron/dist/main.js',
	'electron/dist/bible-import-worker.cjs',
	'electron/dist/data-worker.cjs',
	'electron/dist/preload.cjs',
	'electron/dist/live-preload.cjs',
	'electron-builder.yml',
	'electron-builder.win81.yml',
	'scripts/require-windows-legacy-build-host.mjs',
	'.github/workflows/desktop-release-builds.yml',
	'tests/sunday-workflow.e2e.ts',
	'build-resources/icon.icns',
	'build-resources/icon.png',
	'build-resources/icon.ico'
];

const requiredDirs = ['build/_app'];
const failures = [];

for (const file of requiredFiles) {
	if (!fs.existsSync(path.join(root, file))) {
		failures.push(`Missing required file: ${file}`);
	}
}

for (const dir of requiredDirs) {
	const fullPath = path.join(root, dir);
	if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isDirectory()) {
		failures.push(`Missing required directory: ${dir}`);
	}
}

const mainPath = path.join(root, 'electron/dist/main.js');
if (fs.existsSync(mainPath)) {
	const main = fs.readFileSync(mainPath, 'utf8');
	if (!main.includes('build') || !main.includes('index.html')) {
		failures.push('Packaged operator window does not point at build/index.html');
	}
	if (!main.includes('app://localhost/')) {
		failures.push('Packaged operator window does not load from the stable app://localhost origin');
	}
	if (!main.includes("script-src 'self' 'unsafe-inline'")) {
		failures.push('Packaged app CSP blocks the SvelteKit inline bootstrap script');
	}
	if (!main.includes('app://localhost/live')) {
		failures.push('Packaged live output window does not load the /live route directly');
	}
	if (main.includes('#/live')) {
		failures.push('Packaged live output window still uses hash routing for /live');
	}
	if (!main.includes('title: "Live Output"') && !main.includes("title: 'Live Output'")) {
		failures.push('Packaged live output window is missing a native window title');
	}
	if (!main.includes('frame: false')) {
		failures.push('Packaged live output window is not configured as frameless projector output');
	}
	if (!main.includes('fullscreenable: true')) {
		failures.push('Packaged live output window is not fullscreenable');
	}
	if (!main.includes('before-input-event') || !main.includes('Escape')) {
		failures.push('Live output window does not provide an Escape fullscreen recovery path');
	}
	if (!main.includes('autoHideMenuBar: true')) {
		failures.push('Packaged live output window does not hide the menu bar');
	}
	if (!main.includes('live-preload.cjs')) {
		failures.push('Live output window does not use the restricted live preload');
	}
	if (!main.includes('output:focusWindow')) {
		failures.push('Output focus IPC is missing from the packaged Electron main');
	}
	if (!main.includes('before-restore')) {
		failures.push('Database restore does not create a safety backup first');
	}
	if (!main.includes("scheme: 'local-media'") && !main.includes('scheme: "local-media"')) {
		failures.push('local-media protocol is not present in bundled Electron main');
	}
}

const liveRoutePath = path.join(root, 'src/routes/live/+page.svelte');
if (fs.existsSync(liveRoutePath)) {
	const liveRoute = fs.readFileSync(liveRoutePath, 'utf8');
	if (!liveRoute.includes('data-live-output-route')) {
		failures.push('Live output route is missing its route marker');
	}
}

const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
for (const script of ['package:mac', 'package:win', 'package:linux', 'package:dir']) {
	if (!packageJson.scripts?.[script]) {
		failures.push(`Missing package script: ${script}`);
	}
}

if (!packageJson.scripts?.['package:win81:x64:dir']?.includes('package-win81.mjs')) {
	failures.push('Missing Windows 8.1 legacy package script');
}

if (
	!fs
		.readFileSync('scripts/package-win81.mjs', 'utf8')
		.includes('require-windows-legacy-build-host')
) {
	failures.push('Windows 8.1 legacy package script must require a Windows build host');
}

const legacyWinConfig = fs.readFileSync(path.join(root, 'electron-builder.win81.yml'), 'utf8');
if (!legacyWinConfig.includes('electronVersion: 22.3.27')) {
	failures.push('Windows 8.1 legacy package config must pin Electron 22.3.27');
}

const desktopReleaseWorkflow = fs.readFileSync(
	path.join(root, '.github/workflows/desktop-release-builds.yml'),
	'utf8'
);
for (const expected of [
	'package:win81:x64',
	'package:win:x64',
	'package:mac:arm64:dmg',
	'package:linux:x64:appimage',
	'windows-modern-x64',
	'windows-legacy-win81-x64',
	'macos-apple-silicon-arm64',
	'linux-x64',
	'actions/upload-artifact@v6',
	'actions/download-artifact@v7',
	'gh release upload'
]) {
	if (!desktopReleaseWorkflow.includes(expected)) {
		failures.push(`Desktop release workflow is missing: ${expected}`);
	}
}

for (const unexpected of [
	'package:mac:x64',
	'latest.yml',
	'latest-mac.yml',
	'.blockmap',
	'*.zip'
]) {
	if (desktopReleaseWorkflow.includes(unexpected)) {
		failures.push(
			`Desktop release workflow includes unexpected release asset target: ${unexpected}`
		);
	}
}

if (!desktopReleaseWorkflow.includes('windows-2022')) {
	failures.push('Windows release jobs must build on a Windows runner');
}

if (!packageJson.scripts?.['release:verify']?.includes('test:e2e')) {
	failures.push('release:verify does not include the Electron e2e workflow');
}

if (!packageJson.scripts?.['release:github']?.includes('scripts/release-github.mjs')) {
	failures.push('release:github script must point at scripts/release-github.mjs');
}

if (failures.length > 0) {
	console.error('Runtime smoke failed:');
	for (const failure of failures) {
		console.error(`- ${failure}`);
	}
	process.exit(1);
}

console.log(
	'Runtime smoke passed: build assets, Electron bundle, icons, and package scripts are present.'
);
