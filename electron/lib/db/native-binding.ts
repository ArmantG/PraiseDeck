import fs from 'node:fs';
import path from 'node:path';

export function sqliteNativeBinding(packageRoot: string): string {
	// better-sqlite3 13 ships Node-API prebuilds; the isolated legacy build uses
	// the older node-gyp layout. Workers must resolve a real unpacked binary.
	const report = process.report?.getReport() as
		{ header?: { glibcVersionRuntime?: string } } | undefined;
	const platform =
		process.platform === 'linux' && !report?.header?.glibcVersionRuntime
			? 'linuxmusl'
			: process.platform;
	const candidates = [
		path.join(packageRoot, 'prebuilds', `${platform}-${process.arch}.node`),
		path.join(packageRoot, 'build', 'Release', 'better_sqlite3.node')
	];
	const binding = candidates.find((file) => fs.existsSync(file));
	if (!binding)
		throw new Error('The SQLite native module is missing. Rebuild or reinstall the desktop app.');
	return binding;
}
