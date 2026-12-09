// Eksport w tle przeglądarki: pobranie danych z usług i zapis DXF (interfejs nie zamarza)

import { collect } from './collect';
import { toDxf } from './dxf';
import type { ExportOptions } from './types';

export type ExportResult =
	| {
			ok: true;
			dxf: string;
			stats: ReturnType<typeof toDxf>['stats'];
			crsName: string;
			epsg: number;
			warnings: string[];
			contourInterval: number;
			fetchedAt: string;
	  }
	| { ok: false; error: string };

self.onmessage = async (e: MessageEvent<ExportOptions>) => {
	let result: ExportResult;
	try {
		const data = await collect(e.data);
		const out = toDxf(data, e.data);
		result = {
			ok: true,
			dxf: out.dxf,
			stats: out.stats,
			crsName: data.crsName,
			epsg: data.epsg,
			warnings: data.warnings,
			contourInterval: data.contourInterval,
			fetchedAt: data.fetchedAt
		};
	} catch (err) {
		result = { ok: false, error: `Usługa nie odpowiada: ${(err as Error).message}` };
	}
	postMessage(result);
};
