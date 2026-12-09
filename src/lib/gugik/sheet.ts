// Arkusz wydruku: format, orientacja, marginesy i pas opisu – w milimetrach papieru,
// przeliczane na metry terenu w wybranej skali.

import type { Rect } from './clip';
import type { Bounds, XY } from './types';

/** Formaty ISO 216: szereg A i B */
export const SHEET_FORMATS = ['A4', 'A3', 'A2', 'A1', 'A0', 'B4', 'B3', 'B2', 'B1', 'B0'] as const;
export type SheetFormat = (typeof SHEET_FORMATS)[number];
export type SheetOrientation = 'pion' | 'poziom';

export interface SheetOptions {
	format: SheetFormat;
	orientation: SheetOrientation;
}

/** Wymiary arkuszy [szerokość, wysokość] w mm (orientacja pionowa) */
export const SHEET_MM: Record<SheetFormat, [number, number]> = {
	A4: [210, 297],
	A3: [297, 420],
	A2: [420, 594],
	A1: [594, 841],
	A0: [841, 1189],
	B4: [250, 353],
	B3: [353, 500],
	B2: [500, 707],
	B1: [707, 1000],
	B0: [1000, 1414]
};
/** Margines wokół ramki i wysokość pasa opisu pod rysunkiem (mm) */
export const MARGIN_MM = 10;
export const LEGEND_MM = 14;

export function paperMM(s: SheetOptions): [number, number] {
	const [w, h] = SHEET_MM[s.format];
	return s.orientation === 'pion' ? [w, h] : [h, w];
}

/** Pole rysunku (wewnątrz ramki, nad pasem opisu) w metrach terenu */
export function drawingSizeM(s: SheetOptions, scale: number): [number, number] {
	const [w, h] = paperMM(s);
	const k = scale / 1000; // mm papieru → m terenu
	return [(w - 2 * MARGIN_MM) * k, (h - 2 * MARGIN_MM - LEGEND_MM) * k];
}

export interface SheetLayout {
	/** krawędź papieru */
	paper: Rect;
	/** ramka (pole rysunku + pas opisu) */
	frame: Rect;
	/** pole rysunku – tu przycinane są dane */
	drawing: Rect;
	/** pas opisu pod rysunkiem */
	legend: Rect;
	/** metry terenu na 1 mm papieru */
	mm: number;
}

/** Układ arkusza w metrach, ze środkiem pola rysunku w punkcie center */
export function sheetLayout(center: XY, s: SheetOptions, scale: number): SheetLayout {
	const mm = scale / 1000;
	const [dw, dh] = drawingSizeM(s, scale);
	const [cx, cy] = center;
	const drawing: Rect = [cx - dw / 2, cy - dh / 2, cx + dw / 2, cy + dh / 2];
	const legend: Rect = [drawing[0], drawing[1] - LEGEND_MM * mm, drawing[2], drawing[1]];
	const frame: Rect = [drawing[0], legend[1], drawing[2], drawing[3]];
	const paper: Rect = [
		frame[0] - MARGIN_MM * mm,
		frame[1] - MARGIN_MM * mm,
		frame[2] + MARGIN_MM * mm,
		frame[3] + MARGIN_MM * mm
	];
	return { paper, frame, drawing, legend, mm };
}

/**
 * Prostokąt WGS84 obejmujący pole rysunku arkusza (do zapytań WFS) – z zapasem 3 %,
 * bo dokładna ramka powstaje dopiero w układzie płaskim.
 */
export function sheetBounds(center: [number, number], s: SheetOptions, scale: number): Bounds {
	const [w, h] = drawingSizeM(s, scale);
	const [lon, lat] = center;
	const dLat = ((h / 2) * 1.03) / 111_320;
	const dLon = ((w / 2) * 1.03) / (111_320 * Math.cos((lat * Math.PI) / 180));
	return { west: lon - dLon, east: lon + dLon, south: lat - dLat, north: lat + dLat };
}

export function sheetLabel(s: SheetOptions): string {
	return `${s.format} ${s.orientation === 'pion' ? 'pionowo' : 'poziomo'}`;
}
