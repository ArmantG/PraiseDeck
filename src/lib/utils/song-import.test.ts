import { describe, expect, it } from 'vitest';
import { normalizeSongTitle, parseSectionHeader, parseSongFile } from './song-import.ts';

describe('parseSectionHeader', () => {
	it('recognises common headers', () => {
		expect(parseSectionHeader('Verse 2')).toEqual({ type: 'verse', label: 'Verse 2' });
		expect(parseSectionHeader('[Chorus]')).toEqual({ type: 'chorus', label: 'Chorus' });
		expect(parseSectionHeader('Pre-Chorus:')?.label).toBe('Pre-Chorus');
		expect(parseSectionHeader('Amazing grace how sweet')).toBeNull();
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
