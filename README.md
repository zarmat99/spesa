# Spesa

App web per dividere la spesa fatta insieme: legge gli scontrini digitali Lidl Plus dagli screenshot e tiene i conti di chi ha preso cosa, di quanto spende ciascuno e di chi deve a chi.

- **Niente server.** Pagine statiche su GitHub Pages, installabili sul telefono.
- **Gli screenshot restano sul telefono.** Il testo si legge nel browser con Tesseract.js e il modello italiano. Poi l'app controlla che articoli, sconti e pagamenti tornino al centesimo con il totale.
- **I dati stanno in un repository privato separato.** L'app li legge e li scrive con l'API di GitHub, con una chiave personale *fine-grained*. La chiave si configura una volta sola e resta salvata solo cifrata con la password della spesa (PBKDF2-SHA256 e AES-GCM, nel browser) in `chiave.json`: sui telefoni basta la password. Sul telefono restano una copia e la coda delle modifiche, per funzionare anche senza rete.

- **Prodotti Lidl.** In Prodotti → Lidl ci sono i prodotti pubblicati sul sito lidl.it: prezzi, sconti, prezzi Lidl Plus e date in negozio, divisi come nel volantino. Ogni 3 ore un'azione di GitHub nel repository dei dati legge le pagine pubbliche del sito, una alla volta. In evidenza ci sono i prodotti che compaiono anche negli scontrini. Le foto arrivano da www.lidl.it senza mandare l'indirizzo della pagina (`referrerpolicy="no-referrer"`).

Questo repository contiene solo il codice dell'app, nessun dato.

## Licenze di terze parti

- [Tesseract.js](https://github.com/naptha/tesseract.js) e tesseract.js-core, licenza Apache 2.0: `vendor/tesseract/`
- Modello `ita` di [tessdata_best](https://github.com/tesseract-ocr/tessdata_best), licenza Apache 2.0: `vendor/tesseract/lang/`
