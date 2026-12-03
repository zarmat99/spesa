# Spesa

App web per dividere la spesa fatta insieme: legge gli scontrini digitali Lidl Plus dagli screenshot e tiene i conti di chi ha preso cosa, di quanto spende ciascuno e di chi deve a chi.

Quattro sezioni, una per ogni lavoro:

- **Conti**: chi deve a chi, in un biglietto con «Segna il pareggio»; sotto, tutte le spese in un elenco solo (prima quelle da pareggiare, poi lo storico per mese, con i pareggi come righe di taglio). Il pulsante «Nuovo scontrino» apre subito la galleria degli screenshot; la lettura, la revisione e il salvataggio sono un flusso a schermo intero.
- **Lista**: la prossima spesa, scritta dai due telefoni (dai vostri prodotti, da quelli del sito, dai suggerimenti presi dagli scontrini o a mano), con il giorno, la stima e la parte di ciascuno. In negozio va in ordine di reparto, a schermo intero, anche senza rete e con lo schermo acceso; le voci prese vanno nel carrello solo col dito fermo, così le righe non si spostano mentre si sta per toccarne una. Lo scontrino aggiunto dopo chiude da solo le voci comprate (una riga dello scontrino, una voce).
- **Prodotti**: un elenco solo con i prodotti degli scontrini e quelli pubblicati sul sito lidl.it, per reparto, con la scelta di chi è su ogni riga (le iniziali dei due nomi, o ½ per il diviso) e il «+» per metterli in lista. Ogni prodotto ha una scheda sola, con il prezzo, i valori alimentari e le azioni.
- **Statistiche**: la spesa di un periodo con la parte di ciascuno, mese per mese, per reparto, e la spesa tipica di ognuno.

Come funziona:

- **Niente server.** Pagine statiche su GitHub Pages, installabili sul telefono.
- **Gli screenshot restano sul telefono.** Il testo si legge nel browser con Tesseract.js e il modello italiano. Poi l'app controlla che articoli, sconti e pagamenti tornino al centesimo con il totale.
- **I dati stanno in un repository privato separato.** L'app li legge e li scrive con l'API di GitHub, con una chiave personale *fine-grained*. La chiave si configura una volta sola e resta salvata solo cifrata con la password della spesa (PBKDF2-SHA256 e AES-GCM, nel browser) in `chiave.json`: sui telefoni basta la password. Sul telefono restano una copia e la coda delle modifiche, per funzionare anche senza rete.
- **Due telefoni insieme.** Ogni modifica della lista è un'operazione piccola che si può riapplicare senza danni (dopo un conflitto o una risposta persa): per ogni campo vale la più recente, con un orologio che viene sempre dopo quello che il telefono ha visto; «Annulla» toglie solo la propria aggiunta, mai quella dell'altro telefono, anche quando il salvataggio era già partito; un «Rimetti» non lo annulla un'operazione più vecchia. L'archivio non torna indietro per un elenco di GitHub in ritardo, e un file rovinato non ferma il salvataggio degli altri. In negozio, con poco segnale, arriva prima la lista: le offerte scendono dopo, e un file lento non ferma gli altri.
- **Un solo carattere su tutti i telefoni.** Figtree, ridotto ai caratteri che servono (19 KB), sta nell'app e nella cache del service worker: niente risorse esterne, anche senza rete.
- **Prodotti del sito.** Ogni 3 ore un'azione di GitHub nel repository dei dati legge le pagine pubbliche di lidl.it, una alla volta (prezzi, sconti, prezzi Lidl Plus, date in negozio); i prodotti della spesa visti nelle settimane passate restano, con l'ultimo prezzo. Le foto arrivano da www.lidl.it e, per i prodotti degli scontrini che sul sito non ci sono, dal negozio Lidl su Everli (solo la foto, per uso personale come permettono le sue condizioni), sempre senza mandare l'indirizzo della pagina (`referrerpolicy="no-referrer"`).

Questo repository contiene solo il codice dell'app, nessun dato.

## Licenze di terze parti

- [Tesseract.js](https://github.com/naptha/tesseract.js) e tesseract.js-core, licenza Apache 2.0: `vendor/tesseract/`
- Modello `ita` di [tessdata_best](https://github.com/tesseract-ocr/tessdata_best), licenza Apache 2.0: `vendor/tesseract/lang/`
- Carattere [Figtree](https://github.com/erikdkennedy/figtree) (The Figtree Project Authors), licenza SIL Open Font License 1.1, ridotto e chiamato «Figtree Spesa»: `font/` (licenza in `font/OFL-Figtree.txt`)
- Dettagli alimentari (nei dati, non nel codice): valori nutrizionali, Nutri-Score, ingredienti e allergeni da [Open Food Facts](https://world.openfoodfacts.org), licenza [ODbL](https://opendatacommons.org/licenses/odbl/1-0/); per gli alimenti senza etichetta, valori tipici dalla [tabella Ciqual 2025](https://ciqual.anses.fr/) dell'ANSES, [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/)
