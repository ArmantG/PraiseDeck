import { describe, expect, it } from 'vitest';
import { normalizeSongTitle, parseSectionHeader, parseSongFile } from './song-import.ts';

describe('parseSectionHeader', () => {
	it('recognises common headers', () => {
		expect(parseSectionHeader('Verse 2')).toEqual({ type: 'verse', label: 'Verse 2' });
		expect(parseSectionHeader('[Chorus]')).toEqual({ type: 'chorus', label: 'Chorus' });
		expect(parseSectionHeader('Pre-Chorus:')?.label).toBe('Pre-Chorus');
		expect(parseSectionHeader('Amazing grace how sweet')).toBeNull();
		expect(parseSectionHeader('Misc')).toEqual({ type: 'custom', label: 'Misc' });
		expect(parseSectionHeader('Interlude 2')).toEqual({ type: 'custom', label: 'Interlude 2' });
	});
});

describe('plain text', () => {
	it('uses a title line then stanzas', () => {
		const { songs } = parseSongFile(
			'x.txt',
			'Amazing Grace\n\nAmazing grace\nhow sweet\n\nChorus\nMy chains are gone\n\nI once was lost'
		);
		expect(songs).toHaveLength(1);
		expect(songs[0].title).toBe('Amazing Grace');
		expect(songs[0].sections.map((s) => s.section_label)).toEqual(['Verse 1', 'Chorus', 'Verse 2']);
	});

	it('falls back to filename title and splits multiple songs', () => {
		const { songs } = parseSongFile(
			'Hymns_one.txt',
			'Line a\nLine b\n---\nLine c\nLine d\n\nLine e'
		);
		expect(songs).toHaveLength(2);
		expect(songs[0].title).toBe('Hymns one 1');
		expect(songs[1].sections).toHaveLength(2);
	});

	it('handles ChordPro and strips chords', () => {
		const { songs } = parseSongFile(
			'a.cho',
			'{title: How Great}\n{key: G}\n{start_of_chorus}\n[G]Sing [C]praise\n{end_of_chorus}\n{start_of_verse: Verse 1}\nHello\n{end_of_verse}'
		);
		expect(songs[0].title).toBe('How Great');
		expect(songs[0].key).toBe('G');
		expect(songs[0].sections[0]).toMatchObject({ section_type: 'chorus', lyrics: 'Sing praise' });
		expect(songs[0].sections[1].section_label).toBe('Verse 1');
	});

	it('reports empty files', () => {
		const r = parseSongFile('e.txt', '   \n');
		expect(r.songs).toHaveLength(0);
		expect(r.errors).toHaveLength(1);
	});
});

describe('OpenLyrics', () => {
	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">
<properties><titles><title>Great &amp; Mighty</title></titles>
<authors><author>A One</author><author>B Two</author></authors>
<copyright>2020 Test</copyright><ccliNo>12345</ccliNo><key>D</key></properties>
<lyrics><verse name="v1"><lines>Line one<br/>Line two</lines></verse>
<verse name="c"><lines>Chorus <chord name="G"/>line</lines></verse></lyrics></song>`;

	it('extracts metadata and sections', () => {
		const { songs, errors } = parseSongFile('s.xml', xml);
		expect(errors).toEqual([]);
		expect(songs[0]).toMatchObject({
			title: 'Great & Mighty',
			author: 'A One, B Two',
			ccli_number: '12345',
			key: 'D'
		});
		expect(songs[0].sections[0]).toMatchObject({
			section_label: 'Verse 1',
			lyrics: 'Line one\nLine two'
		});
		expect(songs[0].sections[1]).toMatchObject({ section_type: 'chorus', lyrics: 'Chorus line' });
	});

	it('rejects non-song xml', () => {
		expect(parseSongFile('b.xml', '<?xml version="1.0"?><bible/>').errors).toHaveLength(1);
	});
});

describe('normalizeSongTitle', () => {
	it('ignores case, accents and punctuation', () => {
		expect(normalizeSongTitle('  Café, Grace! ')).toBe(normalizeSongTitle('cafe grace'));
	});
});

describe('CCLI SongSelect formats', () => {
	const sampleUsr = `[File]
Type=SongSelect Import File
Version=3.0

[S A4768151]
Title=Amazing Grace (My Chains Are Gone)
Author=Chris Tomlin | John Newton | Louie Giglio
Copyright=2006 sixsteps Music | worshiptogether.com songs
Admin=Capitol CMG Publishing
Keys=D | Eb
Fields=Verse 1/tChorus/tBridge/t
Words=Amazing grace how sweet the sound/nThat saved a wretch like me/tMy chains are gone/r/nI've been set free/tThe earth shall soon dissolve/t`;

	it('parses SongSelect .usr files with /t sections and /n line breaks', () => {
		const { songs, errors } = parseSongFile('AmazingGrace.usr', sampleUsr);
		expect(errors).toEqual([]);
		expect(songs).toHaveLength(1);
		expect(songs[0]).toMatchObject({
			title: 'Amazing Grace (My Chains Are Gone)',
			author: 'Chris Tomlin, John Newton, Louie Giglio',
			copyright: '2006 sixsteps Music; worshiptogether.com songs',
			ccli_number: '4768151',
			key: 'D'
		});
		expect(songs[0].sections).toEqual([
			{
				section_type: 'verse',
				section_label: 'Verse 1',
				lyrics: 'Amazing grace how sweet the sound\nThat saved a wretch like me'
			},
			{
				section_type: 'chorus',
				section_label: 'Chorus',
				lyrics: "My chains are gone\nI've been set free"
			},
			{
				section_type: 'bridge',
				section_label: 'Bridge',
				lyrics: 'The earth shall soon dissolve'
			}
		]);
	});

	it('detects pasted .usr content even with a .txt filename and rejects malformed .usr', () => {
		const pasted = parseSongFile('Pasted song.txt', sampleUsr);
		expect(pasted.errors).toEqual([]);
		expect(pasted.songs[0].ccli_number).toBe('4768151');

		const bad = parseSongFile('broken.usr', '[File]\nType=Other\n');
		expect(bad.songs).toHaveLength(0);
		expect(bad.errors).toHaveLength(1);
	});

	it('extracts CCLI SongSelect .txt footer metadata without turning legal text into slides', () => {
		const txt = `How Great Is Our God

Verse 1
The splendor of the King
Clothed in majesty

Chorus
How great is our God

CCLI Song # 4348399
Chris Tomlin | Ed Cash | Jesse Reeves
© 2004 sixsteps Music
For use solely with the SongSelect® Terms of Use. All rights reserved. www.ccli.com
CCLI License # 987654`;
		const { songs, errors } = parseSongFile('HowGreat.txt', txt);
		expect(errors).toEqual([]);
		expect(songs).toHaveLength(1);
		expect(songs[0]).toMatchObject({
			title: 'How Great Is Our God',
			ccli_number: '4348399',
			author: 'Chris Tomlin, Ed Cash, Jesse Reeves',
			copyright: '© 2004 sixsteps Music'
		});
		expect(songs[0].sections).toHaveLength(2);
		expect(songs[0].sections.map((s) => s.section_label)).toEqual(['Verse 1', 'Chorus']);
	});
});
