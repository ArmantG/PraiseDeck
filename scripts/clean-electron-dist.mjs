import fs from 'node:fs';
import path from 'node:path';

fs.rmSync(path.join(process.cwd(), 'electron', 'dist'), {
	recursive: true,
	force: true
});
