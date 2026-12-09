if (process.platform !== 'win32') {
	console.error(
		'The Windows 8.1 legacy build must be packaged on Windows so better-sqlite3 can rebuild for Electron 22/win32 x64.'
	);
	console.error(
		'Use the legacy Windows GitHub Actions workflow or run this script on a Windows build host.'
	);
	process.exit(1);
}
