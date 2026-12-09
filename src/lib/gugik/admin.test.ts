import { describe, expect, it } from 'vitest';
import { WOJEWODZTWA, childPrefix, parseExtent, parseUnits } from './admin';
import { parseSheet } from './request';
import { SHEET_FORMATS, drawingSizeM, paperMM } from './sheet';

describe('Jednostki podziału (PRG, ULDK)', () => {
	it('czyta kody i nazwy z odpowiedzi WFS PRG', () => {
		const xml = `<wfs:FeatureCollection><wfs:member><ms:A05 gml:id="a.1"><ms:JPT_KOD_JE>141802_4</ms:JPT_KOD_JE><ms:JPT_NAZWA_>Konstancin-Jeziorna - miasto</ms:JPT_NAZWA_></ms:A05></wfs:member>
<wfs:member><ms:A05 gml:id="a.2"><ms:JPT_KOD_JE>141801_5</ms:JPT_KOD_JE><ms:JPT_NAZWA_>G&#243;ra &quot;Kalwaria&quot;</ms:JPT_NAZWA_></ms:A05></wfs:member></wfs:FeatureCollection>`;
		expect(parseUnits(xml)).toEqual([
			{ code: '141802_4', name: 'Konstancin-Jeziorna - miasto' },
			{ code: '141801_5', name: 'Góra "Kalwaria"' }
		]);
	});

	it('obręby szuka z kropką po kodzie jednostki ewidencyjnej', () => {
		expect(childPrefix('obreb', '146507_8')).toBe('146507_8.');
		expect(childPrefix('gmina', '1418')).toBe('1418');
	});

	it('czyta zasięg z ULDK i odrzuca błędy', () => {
		expect(parseExtent('0\n20.68,51.88,21.28,52.14\n')).toEqual({ west: 20.68, south: 51.88, east: 21.28, north: 52.14 });
		expect(parseExtent('-1 brak wyników')).toBeNull();
	});

	it('ma 16 województw z dwucyfrowym kodem', () => {
		expect(WOJEWODZTWA).toHaveLength(16);
		expect(WOJEWODZTWA.every((w) => /^\d{2}$/.test(w.code))).toBe(true);
	});
});

describe('Formaty arkuszy A i B', () => {
	it('przyjmuje A0–A4 i B0–B4, odrzuca inne', () => {
		expect(parseSheet('B0-pion')).toEqual({ format: 'B0', orientation: 'pion' });
		expect(parseSheet('A1-poziom')).toEqual({ format: 'A1', orientation: 'poziom' });
		expect(parseSheet('A5-pion')).toBeNull();
		expect(parseSheet('C4-pion')).toBeNull();
	});

	it('wymiary ISO 216 i pole rysunku', () => {
		expect(paperMM({ format: 'A0', orientation: 'poziom' })).toEqual([1189, 841]);
		expect(paperMM({ format: 'B2', orientation: 'pion' })).toEqual([500, 707]);
		// B0 poziomo w 1:2000 mieści się w limicie 3 km
		const [w] = drawingSizeM({ format: 'B0', orientation: 'poziom' }, 2000);
		expect(w).toBeCloseTo((1414 - 20) * 2, 6);
		expect(SHEET_FORMATS).toHaveLength(10);
	});
});
