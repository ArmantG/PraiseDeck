import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseBibleXmlFile } from './xml-import';

function writeTempXml(name: string, xml: string): string {
	const dir = mkdtempSync(join(tmpdir(), 'church-bible-'));
	const filePath = join(dir, name);
	writeFileSync(filePath, xml);
	return filePath;
}

describe('parseBibleXmlFile', () => {
	test('preserves escaped tags and numeric entities and matches whole attribute names', () => {
		const filePath = writeTempXml(
			'entities.xml',
			`<bible biblename="Wrong" name="Right"><book shortname="Jn" name="John">
				<chapter number="1"><verse number="1"><note>1</note> &lt;strong&gt; &#8212; &#x2014; &amp;lt;</verse></chapter>
			</book></bible>`
		);
		const parsed = parseBibleXmlFile(filePath);
		expect(parsed.name).toBe('Right');
		expect(parsed.books[0]?.name).toBe('John');
		expect(parsed.books[0]?.chapters[0]?.verses[0]?.text).toBe('1 <strong> — — &lt;');
	});

	test('imports Zefania XML books and verses', () => {
		expect.assertions(7);
		const filePath = writeTempXml(
			'zefania.xml',
			`<?xml version="1.0"?>
			<XMLBIBLE biblename="Sample Bible" status="SB" language="en">
				<INFORMATION><rights>Permitted sample</rights></INFORMATION>
				<BIBLEBOOK bnumber="43" bname="John" bsname="Jn">
					<CHAPTER cnumber="3">
						<VERS vnumber="16">For God so loved the world.</VERS>
						<VERS vnumber="17">For God did not send his Son to condemn the world.</VERS>
					</CHAPTER>
				</BIBLEBOOK>
			</XMLBIBLE>`
		);

		const parsed = parseBibleXmlFile(filePath);

		expect(parsed.sourceFormat).toBe('zefania');
		expect(parsed.name).toBe('Sample Bible');
		expect(parsed.abbreviation).toBe('SB');
		expect(parsed.licenseNote).toBe('Permitted sample');
		expect(parsed.books).toHaveLength(1);
		expect(parsed.books[0]?.name).toBe('John');
		expect(parsed.books[0]?.chapters[0]?.verses).toEqual([
			{ number: 16, text: 'For God so loved the world.' },
			{ number: 17, text: 'For God did not send his Son to condemn the world.' }
		]);
	});

	test('imports OSIS milestone verses', () => {
		expect.assertions(7);
		const filePath = writeTempXml(
			'osis.xml',
			`<?xml version="1.0"?>
			<osis>
				<osisText osisIDWork="sample" xml:lang="en">
					<header><work><title>Sample OSIS Bible</title></work></header>
					<div type="book" osisID="John">
						<chapter osisID="John.3">
							<verse osisID="John.3.16" sID="John.3.16"/>For God so loved the world.<verse eID="John.3.16"/>
							<verse osisID="John.3.17" sID="John.3.17"/>For God did not send his Son.<verse eID="John.3.17"/>
						</chapter>
					</div>
				</osisText>
			</osis>`
		);

		const parsed = parseBibleXmlFile(filePath);

		expect(parsed.sourceFormat).toBe('osis');
		expect(parsed.name).toBe('Sample OSIS Bible');
		expect(parsed.language).toBe('en');
		expect(parsed.books).toHaveLength(1);
		expect(parsed.books[0]?.name).toBe('John');
		expect(parsed.books[0]?.chapters[0]?.number).toBe(3);
		expect(parsed.books[0]?.chapters[0]?.verses).toEqual([
			{ number: 16, text: 'For God so loved the world.' },
			{ number: 17, text: 'For God did not send his Son.' }
		]);
	});

	test('imports simple lowercase Bible XML with numbered books', () => {
		expect.assertions(9);
		const filePath = writeTempXml(
			'Bible_English_KJV.xml',
			`<?xml version="1.0" encoding="UTF-8"?>
			<bible translation="English KJV" status="Public Domain">
				<testament name="New">
					<book number="43">
						<chapter number="14">
							<verse number="15">If ye love me, keep my commandments.</verse>
						</chapter>
					</book>
				</testament>
			</bible>`
		);

		const parsed = parseBibleXmlFile(filePath);

		expect(parsed.sourceFormat).toBe('simple');
		expect(parsed.name).toBe('English KJV');
		expect(parsed.abbreviation).toBe('KJV');
		expect(parsed.licenseNote).toBe('Public Domain');
		expect(parsed.books).toHaveLength(1);
		expect(parsed.books[0]?.code).toBe('43');
		expect(parsed.books[0]?.name).toBe('John');
		expect(parsed.books[0]?.chapters[0]?.number).toBe(14);
		expect(parsed.books[0]?.chapters[0]?.verses).toEqual([
			{ number: 15, text: 'If ye love me, keep my commandments.' }
		]);
	});

	test('imports OpenSong-style Bible XML', () => {
		expect.assertions(7);
		const filePath = writeTempXml(
			'opensong.xml',
			`<?xml version="1.0" encoding="UTF-8"?>
			<bible n="World English Bible">
				<b n="John">
					<c n="3">
						<v n="16">For God so loved the world.</v>
					</c>
				</b>
			</bible>`
		);

		const parsed = parseBibleXmlFile(filePath);

		expect(parsed.sourceFormat).toBe('opensong');
		expect(parsed.name).toBe('World English Bible');
		expect(parsed.abbreviation).toBe('WEB');
		expect(parsed.books).toHaveLength(1);
		expect(parsed.books[0]?.name).toBe('John');
		expect(parsed.books[0]?.chapters[0]?.number).toBe(3);
		expect(parsed.books[0]?.chapters[0]?.verses).toEqual([
			{ number: 16, text: 'For God so loved the world.' }
		]);
	});
});
