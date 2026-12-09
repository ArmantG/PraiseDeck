import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseBibleXmlFile } from './xml-import';

describe('OSIS milestone chapters', () => {
	test('does not double-count chapter start/end markers', () => {
		const dir = mkdtempSync(join(tmpdir(), 'osis-'));
		const file = join(dir, 'b.osis.xml');
		writeFileSync(
			file,
			`<osis><osisText xml:lang="en"><div type="book" osisID="Gen">
<chapter osisRef="Gen.1" sID="Gen.1.s" n="1" /><p><verse osisID="Gen.1.1" sID="Gen.1.1.s" n="1" />In the beginning.<verse eID="Gen.1.1.s" /></p><chapter eID="Gen.1.s" />
<chapter osisRef="Gen.2" sID="Gen.2.s" n="2" /><p><verse osisID="Gen.2.1" sID="Gen.2.1.s" n="1" />Thus the heavens.<verse eID="Gen.2.1.s" /></p><chapter eID="Gen.2.s" />
</div></osisText></osis>`
		);
		const book = parseBibleXmlFile(file).books[0];
		expect(book.chapters.map((c) => c.number)).toEqual([1, 2]);
		expect(book.chapters[1].verses[0].text).toBe('Thus the heavens.');
	});

	test('bundled King James Version parses to 66 books with correct references', () => {
		const parsed = parseBibleXmlFile(join(process.cwd(), 'resources/bibles/kjv.osis.xml'));
		expect(parsed.books).toHaveLength(66);
		const genesis = parsed.books[0];
		expect(genesis.chapters).toHaveLength(50);
		const john = parsed.books.find((b) => b.name === 'John')!;
		expect(john.chapters).toHaveLength(21);
		expect(john.chapters[2].verses[15].text).toMatch(/^For God so loved the world/);
		const total = parsed.books.reduce(
			(n, b) => n + b.chapters.reduce((m, c) => m + c.verses.length, 0),
			0
		);
		expect(total).toBe(31102);
	});
});
