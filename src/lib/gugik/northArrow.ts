// Strzałka północy – geometria z pliku „North Arrow.dwg” użytkownika (przekonwertowana do DXF
// i zapisana jako dane). Początek układu = środek okręgu; jednostka = promień okręgu (1).
// Północ wskazuje oś +Y.

import type { XY } from './types';

/** Wysokość strzałki w jednostkach bloku (od dołu osi do wierzchołka paska) */
export const NORTH_ARROW_HEIGHT = 2.8434;

export const NORTH_ARROW = {
	lines: [
		[[-1.1957, 0], [0, 0]],
		[[0, 0], [1.1957, 0]],
		[[-0.0771, 1.3133], [-0.0771, -1.5301]],
		[[0, 1.3133], [-0.0771, 1.3133]],
		[[0, 0], [0, 1.3133]]
	] as [XY, XY][],
	arc: { center: [0, 0] as XY, radius: 1, start: 296.37, end: 185.49 },
	/** wypełnione pole paska wskazującego północ */
	fill: [
		[
			[-0.0771, 0.997],
			[0, 1.0],
			[0, 1.3133],
			[-0.0771, 1.3133]
		],
		[
			[0, 1.0],
			[-0.0771, 0.997],
			[-0.0771, 0],
			[0, 0]
		]
	] as XY[][]
};
