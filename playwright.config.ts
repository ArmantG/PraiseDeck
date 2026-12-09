import { defineConfig } from '@playwright/test';

// Some hosts (e.g. Electron-based IDEs) export this; it makes Electron run as plain Node and breaks launch.
delete process.env['ELECTRON_RUN_AS_NODE'];

export default defineConfig({
	timeout: 30_000,
	testMatch: '**/*.e2e.{ts,js}'
});
