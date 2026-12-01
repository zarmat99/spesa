# Spesa

App web per dividere la spesa fatta insieme: legge gli scontrini digitali Lidl Plus dagli screenshot e tiene i conti di chi ha preso cosa, di quanto spende ciascuno e di chi deve a chi.

- **Niente server.** Pagine statiche su GitHub Pages, installabili sul telefono.
- **Gli screenshot restano sul telefono.** Il testo si legge nel browser con Tesseract.js e il modello italiano. Poi l'app controlla che articoli, sconti e pagamenti tornino al centesimo con il totale.
- **I dati stanno in un repository privato separato.** L'app li legge e li scrive con l'API di GitHub, con una chiave personale *fine-grained*. La chiave si configura una volta sola e resta salvata solo cifrata con la password della spesa (PBKDF2-SHA256 e AES-GCM, nel browser) in `chiave.json`: sui telefoni basta la password. Sul telefono restano una copia e la coda delle modifiche, per funzionare anche senza rete.

- **Un solo carattere su tutti i telefoni.** Inter, ridotto ai caratteri che servono (41 KB), sta nell'app e nella cache del service worker: niente risorse esterne.

- **Prodotti.** Un elenco solo con i prodotti degli scontrini e quelli pubblicati sul sito lidl.it (prezzi, sconti, prezzi Lidl Plus, date in negozio), con la scelta di chi è su ogni riga (le iniziali dei due nomi, o ½ per il diviso). Ogni 3 ore un'azione di GitHub nel repository dei dati legge le pagine pubbliche del sito, una alla volta; i prodotti della spesa visti nelle settimane passate restano, con l'ultimo prezzo. Le foto arrivano da www.lidl.it e, per i prodotti degli scontrini che sul sito non ci sono, dal negozio Lidl su Everli (solo la foto, per uso personale come permettono le sue condizioni), sempre senza mandare l'indirizzo della pagina (`referrerpolicy="no-referrer"`).

Questo repository contiene solo il codice dell'app, nessun dato.

## Licenze di terze parti

- [Tesseract.js](https://github.com/naptha/tesseract.js) e tesseract.js-core, licenza Apache 2.0: `vendor/tesseract/`
- Modello `ita` di [tessdata_best](https://github.com/tesseract-ocr/tessdata_best), licenza Apache 2.0: `vendor/tesseract/lang/`
- Carattere [Inter](https://github.com/rsms/inter) (The Inter Project Authors), licenza SIL Open Font License 1.1, ridotto e chiamato «Inter Spesa»: `font/` (licenza in `font/OFL.txt`)
- Dettagli alimentari (nei dati, non nel codice): valori nutrizionali, Nutri-Score, ingredienti e allergeni da [Open Food Facts](https://world.openfoodfacts.org), licenza [ODbL](https://opendatacommons.org/licenses/odbl/1-0/); per gli alimenti senza etichetta, valori tipici dalla [tabella Ciqual 2025](https://ciqual.anses.fr/) dell'ANSES, [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/)
