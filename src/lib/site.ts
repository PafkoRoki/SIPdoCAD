// Konfiguracja strony – jedno miejsce do edycji.
// Dane operatora wyświetlane na stronie „Informacje prawne” (RODO).

export const SITE = {
	name: 'SIP do CAD',
	tagline: 'Działki, budynki, adresy i warstwice z usług GUGiK do DXF',
	/** Publiczny adres strony (bez ukośnika na końcu) – GitHub Pages; przy własnej domenie zmień tutaj */
	url: 'https://pafkoroki.github.io/SIPdoCAD',
	/** Repozytorium z kodem źródłowym */
	repo: 'https://github.com/PafkoRoki/SIPdoCAD',
	operator: {
		name: 'Paweł Rokicki',
		address: '', // opcjonalnie – adres pocztowy
		email: 'pafko.roki@gmail.com'
	}
};

export const operatorConfigured = Boolean(SITE.operator.name && SITE.operator.email);
