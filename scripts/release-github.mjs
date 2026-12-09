#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const skipVerify = args.includes('--skip-local-verify');
const allowNonMain = args.includes('--allow-non-main');
const versionArg = args.find((arg) => !arg.startsWith('--'));

function usage() {
	console.log(`Usage: pnpm run release:github -- <version> [options]

Creates a version commit and pushes a release tag. The GitHub desktop release
workflow builds Windows, legacy Windows, macOS, and Linux installers from the tag.

Arguments:
  <version>              Semver version, with or without "v" prefix. Example: 0.0.3

Options:
  --skip-local-verify    Skip running pnpm run release:verify before tagging.
  --allow-non-main       Allow creating a release from a branch other than main.
  --dry-run              Print the steps without changing git state.
`);
}

function run(command, commandArgs, options = {}) {
	const printable = [command, ...commandArgs].join(' ');
	if (dryRun && options.mutates) {
		console.log(`[dry-run] ${printable}`);
		return '';
	}
	const result = execFileSync(command, commandArgs, {
		cwd: root,
		stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
		encoding: 'utf8'
	});
	return typeof result === 'string' ? result.trim() : '';
}

function capture(command, commandArgs) {
	return run(command, commandArgs, { capture: true });
}

function fail(message) {
	console.error(message);
	process.exit(1);
}

if (args.includes('--help') || args.includes('-h')) {
	usage();
	process.exit(0);
}

if (!versionArg) {
	usage();
	process.exit(1);
}

const version = versionArg.replace(/^v/, '');
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
	fail(`Invalid version "${versionArg}". Use semver, for example 0.0.3.`);
}

const tag = `v${version}`;
const packagePath = path.join(root, 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));

const branch = capture('git', ['branch', '--show-current']);
if (!allowNonMain && branch !== 'main') {
	fail(`Release tags must be created from main. Current branch: ${branch || 'detached HEAD'}.`);
}

try {
	run('git', ['diff', '--quiet'], { capture: true });
} catch {
	if (dryRun) {
		console.log('[dry-run] working tree has unstaged changes; a real release would stop here.');
	} else {
		fail('Working tree has unstaged changes. Commit or stash them before starting a release.');
	}
}

try {
	run('git', ['diff', '--cached', '--quiet'], { capture: true });
} catch {
	if (dryRun) {
		console.log('[dry-run] index has staged changes; a real release would stop here.');
	} else {
		fail('Index has staged changes. Commit or unstage them before starting a release.');
	}
}

run('git', ['fetch', '--tags', 'origin'], { mutates: true });

const localTagExists = (() => {
	try {
		capture('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`]);
		return true;
	} catch {
		return false;
	}
})();

if (localTagExists) {
	fail(`Tag ${tag} already exists locally.`);
}

const remoteTag = capture('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]);
if (remoteTag) {
	fail(`Tag ${tag} already exists on origin.`);
}

if (!skipVerify) {
	if (dryRun) {
		console.log('[dry-run] pnpm run release:verify');
	} else {
		run('pnpm', ['run', 'release:verify']);
	}
}

if (packageJson.version !== version) {
	packageJson.version = version;
	if (dryRun) {
		console.log(`[dry-run] update package.json version to ${version}`);
	} else {
		fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, '\t')}\n`);
	}
	run('git', ['add', 'package.json'], { mutates: true });
	run('git', ['commit', '-m', `Release ${tag}`], { mutates: true });
} else {
	console.log(`package.json is already at ${version}; tagging current HEAD.`);
}

run('git', ['tag', '-a', tag, '-m', `PraiseDeck ${tag}`], { mutates: true });
run('git', ['push', 'origin', 'HEAD'], { mutates: true });
run('git', ['push', 'origin', tag], { mutates: true });

const repoSlug = capture('git', ['config', '--get', 'remote.origin.url'])
	.replace(/^git@github.com:/, '')
	.replace(/^https:\/\/github.com\//, '')
	.replace(/\.git$/, '');

console.log(`
${dryRun ? '[dry-run] Release would start' : 'Release started'}: ${tag}

GitHub Actions will build and publish the installers:
https://github.com/${repoSlug}/actions/workflows/desktop-release-builds.yml
`);
