import { describe, expect, it } from 'vitest';
import proj4 from 'proj4';
import { PL1992_GRID, pl1992Resolution, pl1992Zoom, overlaysFor, PREVIEW_ONLY, OVERLAYS } from './layers';
import { EXPORT_LAYERS } from '$lib/gugik/types';
import { PL1992 } from '$lib/gugik/crs';

describe('Siatka WMTS PL-1992', () => {
	it('rozdzielczość ⇄ zoom (także ułamkowy)', () => {
		expect(pl1992Resolution(7)).toBeCloseTo(66.146, 2);
		expect(pl1992Resolution(8)).toBeCloseTo(26.458, 2);
		for (const z of [0, 3.5, 7.25, 12, 16, 18]) expect(pl1992Zoom(pl1992Resolution(z))).toBeCloseTo(z, 6);
	});

	it('kafel z centrum Warszawy ma właściwy wiersz i kolumnę', () => {
		// Pałac Kultury ≈ 52.2318 N, 21.0060 E
		const [e, n] = proj4('EPSG:4326', PL1992).forward([21.006, 52.2318]);
		const z = 12;
		const size = pl1992Resolution(z) * 512;
		const col = Math.floor((e - PL1992_GRID.origin[0]) / size);
		const row = Math.floor((PL1992_GRID.origin[1] - n) / size);
		expect([col, row]).toEqual([
			Math.floor((e - 100000) / (1.3229 * 512)),
			Math.floor((850000 - n) / (1.3229 * 512))
		]);
	});
});

describe('Podgląd warstw eksportu', () => {
	it('każda warstwa eksportu ma podgląd na mapie', () => {
		for (const l of EXPORT_LAYERS) expect(overlaysFor([l]).length).toBeGreaterThan(0);
	});
	it('wybór warstw → nakładki w kolejności rysowania', () => {
		expect(overlaysFor(['budynki', 'dzialki'])).toEqual(['dzialki', 'budynki']);
		expect(overlaysFor(['warstwice', 'teren3d'])).toEqual(['teren']);
		expect(overlaysFor([])).toEqual([]);
	});
	it('uzbrojenie i MPZP tylko do podglądu', () => {
		expect(PREVIEW_ONLY.map((o) => o.id).sort()).toEqual(['mpzp', 'uzbrojenie']);
		expect(new Set(OVERLAYS.map((o) => o.id)).size).toBe(OVERLAYS.length);
	});
});
