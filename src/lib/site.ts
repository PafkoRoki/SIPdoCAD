// Konfiguracja strony – jedno miejsce do edycji.
// Pola oznaczone UZUPEŁNIJ trzeba wypełnić przed publicznym udostępnieniem (RODO).

export const SITE = {
	name: 'SIP do CAD',
	tagline: 'Działki, budynki, adresy i warstwice z usług GUGiK do DXF',
	/** Publiczny adres strony (bez ukośnika na końcu) – GitHub Pages; przy własnej domenie zmień tutaj */
	url: 'https://pafkoroki.github.io/sip-do-cad',
	/** Repozytorium z kodem źródłowym */
	repo: 'https://github.com/PafkoRoki/sip-do-cad',
	operator: {
		name: '', // UZUPEŁNIJ – imię i nazwisko lub firma
		address: '', // UZUPEŁNIJ
		email: '' // UZUPEŁNIJ
	}
};

export const operatorConfigured = Boolean(SITE.operator.name && SITE.operator.email);
