// Nuovo scontrino: dagli screenshot dell'app Lidl Plus (o dal testo incollato). È un flusso a tutto schermo,
// senza la barra delle sezioni: si chiude con la X (e si perde la lettura, dopo una conferma).
// Le immagini si leggono sul telefono; prima di salvare si controlla che tutto torni.
// Nella revisione prima i prodotti nuovi («da scegliere»), poi quelli già assegnati; in basso il conto che cambia a ogni tocco.

import { h, icona, disco, bottone, apriFoglio, conferma, messaggio, sceltaChi } from '../dom.js';
import { leggiScontrino, unisciRighe } from '../lettura.js';
import { allineaNomi, indovinaCategoria, nomeLeggibile, chiPagamento, analizzaScontrino } from '../modello.js';
import { formatEuro, formatGiorno, cent, euro, leggiImporto, formatNumero } from '../util.js';
import { leggibile, opzioniChi, inizialiDi, frasePaganti, pagantiDi, link } from './comuni.js';
import { chiDaLidl } from '../offerte.js';
import { chiDaLista, chiusuraDaScontrino, giornoDi } from '../lista.js';

const NB = ' '; // spazio che non va a capo

/** Per un prodotto mai visto: di chi è secondo la scelta fatta prima sul prodotto Lidl corrispondente, se c'è. */
const sceltaDaLidl = (ctx, a) => (ctx.dati.regole[a.nome] ? null : chiDaLidl(leggibile(ctx, a.nome), ctx.dati.regoleLidl));
/** Per un prodotto mai visto: di chi è secondo una voce scritta a mano della lista con una persona («Hummus», di lei). */
const sceltaDaLista = (ctx, a) => (ctx.dati.regole[a.nome] ? null : chiDaLista(leggibile(ctx, a.nome), ctx.dati.lista?.voci || []));

/** Il campo nascosto per scegliere gli screenshot: lo apre il pulsante «Nuovo scontrino» (un'etichetta per il campo). */
export function campoScreenshot(ctx, id = 'scegli-foto') {
  return h('input', {
    type: 'file', accept: 'image/*', multiple: true, id, class: 'nascosto', tabindex: '-1',
    onChange: (e) => { const files = [...e.target.files]; e.target.value = ''; leggiFoto(ctx, files); },
  });
}

/** Il pulsante grande che apre la scelta degli screenshot (un'etichetta: si apre la galleria del telefono con un tocco solo). */
export function pulsanteScreenshot(ctx, testo = 'Scegli gli screenshot') {
  const input = campoScreenshot(ctx);
  return h('label', {
    for: 'scegli-foto', class: 'bottone primario grande', role: 'button', tabindex: '0',
    onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
  }, icona('foto'), h('span', {}, testo), input);
}

/**
 * Come si fa: i tre passi, il pulsante, l'alternativa del testo incollato. (Primo avvio e pagina #/aggiungi.)
 * La casella aperta e il testo incollato restano in ctx.ui: un ridisegno (un aggiornamento dei dati) non li perde.
 */
export function schedaPrimoScontrino(ctx) {
  // mentre si legge, o con uno scontrino da rivedere, si riprende quello: niente lettura nuova sopra (al primo avvio
  // questa scheda sta nei Conti, al posto del pulsante «Nuovo scontrino»)
  if (letturaInCorso(ctx)) {
    const legge = ctx.app.bozza.fase === 'lettura';
    return h('div', { class: 'sezione' },
      h('section', { class: 'scheda' },
        h('h2', { class: 'titolo-blocco' }, legge ? 'Sto leggendo lo scontrino' : 'Lo scontrino è da rivedere'),
        h('p', { class: 'nota' }, legge ? 'Finita la lettura lo rivedi e lo salvi; poi puoi aggiungerne un altro.' : 'Controllalo e salvalo; poi puoi aggiungerne un altro.'),
        bottone('Riprendi lo scontrino', () => ctx.vai('#/aggiungi'), { tipo: 'primario', icona: 'scontrino', classe: 'grande' })));
  }
  const ui = ctx.ui || {};
  const testo = h('textarea', {
    id: 'testo-incollato', rows: '8', placeholder: 'Incolla qui il testo dello scontrino…', 'aria-label': 'Testo dello scontrino',
    value: ui.testoIncollato || '', onInput: (e) => { ui.testoIncollato = e.target.value; },
  });
  return h('div', { class: 'sezione' },
    h('section', { class: 'scheda' },
      h('h2', { class: 'titolo-blocco' }, 'Dagli screenshot di Lidl Plus'),
      h('ol', { class: 'passi' },
        h('li', {}, 'Nell\'app Lidl Plus apri lo scontrino.'),
        h('li', {}, 'Fai uno screenshot lungo, a scorrimento, oppure più screenshot di seguito, dall\'inizio alla fine.'),
        h('li', {}, 'Sceglili qui: il testo si legge sul telefono, le immagini non vanno da nessuna parte.')),
      pulsanteScreenshot(ctx)),
    h('details', { class: 'piega scheda', open: Boolean(ui.incollaAperto), onToggle: (e) => { ui.incollaAperto = e.currentTarget.open; } },
      h('summary', {}, 'Oppure incolla il testo dello scontrino'),
      h('div', { class: 'modulo' }, testo,
        bottone('Leggi il testo', () => {
          const righe = testo.value.split(/\r?\n/);
          if (righe.filter((r) => r.trim()).length < 5) { messaggio('Incolla tutto il testo dello scontrino', 'errore'); return; }
          ui.testoIncollato = '';
          ui.incollaAperto = false;
          if (ctx.app.bozza?.fase === 'lettura') fermaLettura(ctx); // una lettura in corso si ferma, come con la X
          preparaBozza(ctx, righe, 'testo');
        }, { tipo: 'secondario', icona: 'testo' }))));
}

export function vistaAggiungi(ctx) {
  const b = ctx.app.bozza;
  if (!b || b.fase === 'scelta' || b.fase === 'lettura') misuraPiede(null); // senza piede: la pagina non gli lascia spazio
  if (!b || b.fase === 'scelta') return faseScelta(ctx, b?.errore);
  if (b.fase === 'lettura') return faseLettura(ctx);
  return faseRevisione(ctx);
}

// il piede della revisione è fisso in basso: la sua altezza (che cambia con i nomi e la misura del telefono) va in
// --piede-h, e la pagina lascia sotto di sé quello spazio (style.css, main.vista.flusso)
let osservatorePiede = null;
function misuraPiede(el) {
  osservatorePiede?.disconnect();
  osservatorePiede = null;
  if (!el) { document.documentElement.style.setProperty('--piede-h', '0px'); return; }
  if (typeof ResizeObserver !== 'function') return;
  osservatorePiede = new ResizeObserver(() => {
    if (el.isConnected) document.documentElement.style.setProperty('--piede-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
  });
  osservatorePiede.observe(el);
}

// ---------- 1. scelta (solo da #/aggiungi o dopo un errore di lettura) ----------

function faseScelta(ctx, errore) {
  if (errore) ctx.app.bozza.visto = true; // vista: cambiando pagina non resta
  return h('div', { class: 'contenuto-aggiungi' },
    errore ? h('div', { class: 'fascia errore', role: 'alert' }, icona('avviso'), h('span', {}, errore)) : null,
    schedaPrimoScontrino(ctx));
}

/** C'è una lettura lasciata a metà (in corso o da rivedere): nei Conti il pulsante diventa «Riprendi lo scontrino». */
export const letturaInCorso = (ctx) => ['lettura', 'revisione'].includes(ctx.app?.bozza?.fase);

/**
 * Legge gli screenshot (OCR nel browser, il lettore si carica solo adesso) e prepara la revisione.
 * Ogni lettura è legata alla sua bozza: annullata (Annulla, X) o sostituita da un'altra, quello che arriva dopo
 * (l'avanzamento, il testo letto, un errore) non tocca più niente. Se nel frattempo si è andati altrove, la revisione
 * non si apre da sola: aspetta dietro «Riprendi lo scontrino».
 */
export async function leggiFoto(ctx, files) {
  if (!files.length) return;
  // una lettura ancora in corso si ferma, come con la X: due letture sullo stesso lettore si mescolano
  if (ctx.app.bozza?.fase === 'lettura') await fermaLettura(ctx);
  const bozza = { fase: 'lettura', avanzamento: { fase: 'Preparo il lettore di testo…', quota: 0 } };
  ctx.app.bozza = bozza;
  ctx.vai('#/aggiungi');
  window.scrollTo(0, 0);
  const vale = () => ctx.app.bozza === bozza;
  try {
    const { leggiImmagini } = await import('../ocr.js');
    const righe = unisciRighe(await leggiImmagini(files, (av) => {
      if (!vale()) return;
      bozza.avanzamento = av;
      aggiornaAvanzamento(av);
    }));
    if (!vale()) return;
    preparaBozza(ctx, righe, 'foto', { apri: location.hash === '#/aggiungi' });
  } catch (e) {
    if (!vale()) return;
    console.error(e);
    const errore = `${e.message || 'Non sono riuscito a leggere le immagini.'} Riprova, o incolla il testo.`;
    ctx.app.bozza = { fase: 'scelta', errore };
    // altrove l'errore si vede lo stesso: nei Conti con la fascia, nelle altre pagine con un messaggio. Il ridisegno
    // passa dalla guardia: se intanto si scrive (la ricerca in Prodotti), aspetta
    if (!['#/aggiungi', '#/', ''].includes(location.hash)) messaggio(errore, 'errore', 8000);
    ctx.ridisegnaInSottofondo();
  }
}

/** Ferma la lettura in corso («Annulla», la X): il lettore si chiude, e quello che la lettura manda dopo non conta. */
async function fermaLettura(ctx) {
  ctx.app.bozza = null;
  const { chiudiLettore } = await import('../ocr.js');
  chiudiLettore();
}

// ---------- 2. lettura ----------

function faseLettura(ctx) {
  const av = ctx.app.bozza.avanzamento;
  const pct = Math.round(av.quota * 100);
  return h('div', { class: 'contenuto-aggiungi' },
    h('section', { class: 'lettura' },
      h('div', { class: 'lettura-segno', 'aria-hidden': 'true' }),
      h('h2', { class: 'titolo-blocco' }, 'Leggo lo scontrino'),
      h('div', { id: 'avanzamento', class: 'avanzamento', role: 'progressbar', 'aria-label': 'Lettura', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) },
        h('div', { class: 'avanzamento-pieno', style: { width: `${pct}%` } })),
      h('p', { id: 'avanzamento-testo', 'aria-live': 'polite' }, av.fase),
      h('p', { class: 'nota' }, 'La prima volta scarico il lettore di testo (circa 6 MB): poi resta sul telefono.'),
      bottone('Annulla', async () => {
        await fermaLettura(ctx);
        ctx.esci('#/');
      }, { tipo: 'secondario' })));
}

function aggiornaAvanzamento(av) {
  const barra = document.getElementById('avanzamento');
  if (!barra) return;
  const pct = Math.round(av.quota * 100);
  barra.setAttribute('aria-valuenow', String(pct));
  barra.firstChild.style.width = `${pct}%`;
  const t = document.getElementById('avanzamento-testo');
  if (t) t.textContent = av.fase;
}

// ---------- i pagamenti non si vedono mai ----------
// Chi ha pagato lo dice finanze: sul sito niente carte, circuiti, buoni pasto o contanti (nemmeno le cifre della carta).
// Per gli avvisi e le correzioni di lettura.js conta da dove viene il messaggio, non le parole del testo: sono frasi
// fisse, elencate qui sotto, e quelle sui pagamenti non si mostrano. Così un prodotto come «ROT.CARTA IG.» tiene i suoi
// avvisi. Le righe di testo (non capite, testo letto) e le righe dei pagamenti lette come articoli si riconoscono invece
// con le espressioni precise qui sotto («carta» da sola non conta).

/** Gli avvisi che lettura.js può dare: [modello, riguarda i pagamenti]. La prova di unità controlla che ci siano tutti. */
export const MODELLI_AVVISI = [
  [/^Non ho visto il simbolo % dell'IVA in "/, false], // la riga di un articolo
  [/^Manca l'IVA in "/, false], // la riga di un articolo
  [/^Non ho trovato data e ora dello scontrino$/, false],
  [/^Non ho trovato il numero del documento$/, false],
  [/^Totale complessivo non trovato: uso il subtotale$/, false],
  [/^Non ho trovato il totale$/, false],
  [/^Non ho letto l'importo del pagamento /, true],
  [/^Non ho letto le ultime cifre della carta /, true],
  [/^Pagamento con carta senza ricevuta del POS/, true],
  [/^.+: \S+ x \S+ non fa \S+$/, false], // un articolo: quantità per prezzo
  [/^.+: gli sconti superano il prezzo$/, false],
  [/^Il valore degli sconti è più basso degli sconti in riga$/, false],
  [/^L'IVA calcolata dalle righe \(/, false],
  [/^Il totale non torna di \S+ €: controlla /, false], // elenca articoli, sconti o il totale
];
const modelloDi = (testo) => MODELLI_AVVISI.find(([re]) => re.test(testo));

/** Una correzione di lettura.js sui pagamenti: «pagamento <tipo>», per far tornare i pagamenti. */
export const correzioneDiPagamento = (x) => x.perche === 'pagamenti' || /^pagamento\b/i.test(x.nome || '');

/** Una riga della parte dei pagamenti o della ricevuta del POS (testo letto, righe non capite). */
export const RIGA_PAGAMENTO = new RegExp([
  String.raw`\b(pago\s*bancomat|bancomat|mastercard|maestro|visa|v\s?pay|amex|american\s+express|buon[io]\s*pasto|ticket|edenred)\b`,
  String.raw`\b(contant[ei]|resto|importo\s+pagato|importo\s+eur|pagamento\s+(elettronico|non\s+riscoss)|forme\s+di\s+pagamento)\b`,
  String.raw`\b(carta\s+di\s+(credito|debito)|n\.?\s*carta|contactless|c-?less|ctls|appl|a\.\s?id|a\.?\s?i\.?\s?i\.?\s?c|panseqn|buoni\s+(utilizzati|da)|num\s*tel|cod\.?\s*(auth|upb|commerc)|c\.?\s*abi)\b`,
  // il totale della ricevuta Edenred («TOTALE E038,00») e la data della ricevuta del POS («DATA 28/11/26 ORA 12:57»)
  String.raw`\btotale\s+e\s*\d|^\s*data\s+\d{2}\/\d{2}\/\d{2,4}\s+ora\b`,
  // i codici della ricevuta del POS (sigla e numero, come stampati: «TML 93374916», «AUT. 242527», «CIRC: 009550»)
  String.raw`\b(tml|stan|atc|tcc|tvr|trcc)\s*[.:]?\s*\d|\b(aut|oper|eser|term)\.\s*\d|\b(circ|exp|es)\s*:\s*[\d*]`,
  String.raw`\bPAN\s*[:.]?\s*[*xX•]*\s*\d{4}\b`, // il numero della carta
  String.raw`\*{3,}`, // cifre nascoste con gli asterischi
  String.raw`^\s*acquisto\s*$|transazione\s+(autorizzata|eseguita|negata)|arrivederci`,
  String.raw`^\W*(?=(?:[^\d\n]*\d){6})[0-9A-Z]{10,}\W*$`, // un codice lungo da solo (il numero di una carta)
].join('|'), 'i');

/**
 * Il nome di un «articolo» che è una riga dei pagamenti letta come articolo (gli screenshot hanno saltato i totali):
 * le righe dei pagamenti e quelle della ricevuta Edenred («Euro 38.00», «005 buoni da E7,60», «TOTALE E038,00»).
 * Provata sui nomi dei prodotti veri (sito, storico, catalogo, scontrini): nessuno ci cade.
 */
export const ARTICOLO_PAGAMENTO = new RegExp([
  String.raw`^(\d+\s*X\s+)?(PAGO\s*BANCOMAT|BANCOMAT|MASTERCARD|MAESTRO|VISA|V\s?PAY|AMEX|AMERICAN\s+EXPRESS|BUON[IO]\s*PASTO|TICKET|EDENRED|CONTANT[EI]|RESTO|IMPORTO\s+(PAGATO|EUR)|PAGAMENTO|DETTAGLIO\s+FORME|CARTA\s+DI\s+(CREDITO|DEBITO)|N\.?\s*CARTA)\b`,
  String.raw`^EURO$`, String.raw`^\d+\s+BUONI\s+DA\b`, String.raw`^TOTALE\s+E$`,
].join('|'), 'i');

/**
 * Lo scontrino letto, senza niente dei pagamenti: le righe dei pagamenti lette come articoli (non si mostrano e non si
 * salvano: il controllo dei conti dice da solo che non torna), con i loro avvisi e le loro correzioni; gli avvisi e le
 * correzioni sui pagamenti; le righe non capite dei pagamenti e del POS.
 * Gli articoli hanno _id (il numero di riga della lettura): resta lo stesso anche togliendo righe.
 */
export function senzaPagamenti(esito) {
  const tolti = esito.scontrino.articoli.filter((a) => ARTICOLO_PAGAMENTO.test(a.nome));
  const indici = new Set(tolti.map((a) => a._id - 1)); // negli avvisi la riga conta da 0
  const nomiTolti = tolti.map((a) => a.nome);
  const diUnTolto = (nome) => nomiTolti.some((n) => nome === n || nome.startsWith(`${n} (`));
  const avvisi = esito.avvisi.filter((a) => {
    const m = modelloDi(a.testo);
    if (!m) return !RIGA_PAGAMENTO.test(a.testo); // una frase nuova di lettura.js: per prudenza, come una riga
    if (m[1]) return false;
    if (a.riga != null && indici.has(a.riga)) return false; // l'avviso di una riga dei pagamenti letta come articolo
    if (m[0].source.startsWith('^Il totale non torna') && nomiTolti.some((n) => a.testo.includes(n))) return false;
    return true;
  });
  const correzioni = (esito.controlli.correzioni || []).filter((x) => !correzioneDiPagamento(x)
    && !(x.riga != null && tolti.some((a) => a._id === x.riga)) && !diUnTolto(x.nome || ''));
  return {
    ...esito,
    scontrino: { ...esito.scontrino, articoli: esito.scontrino.articoli.filter((a) => !tolti.includes(a)) },
    controlli: { ...esito.controlli, correzioni },
    avvisi,
    nonCapite: esito.nonCapite.filter((r) => !RIGA_PAGAMENTO.test(r)),
  };
}

// le righe che vengono solo dopo gli articoli: i totali e i pagamenti (come in lettura.js), il dettaglio dei pagamenti,
// e l'inizio delle ricevute (Edenred, POS: il numero di telefono, una riga con il solo nome del circuito, «ACQUISTO»),
// che restano anche quando gli screenshot saltano tutto il tratto dai totali al dettaglio
const FINE_ARTICOLI = /VALORE\s*SCONT|SUBTOTAL|TOTALE\s*COMPLESS/i;
export const DOPO_GLI_ARTICOLI = new RegExp([
  String.raw`^(DI\s*CUI\s*IVA|Buoni\s*Pasto\b|Pagamento\s+elettronico|Contanti\b|Importo\s+pagato|Resto\b|Pagamento\s+non\s+riscoss|Dettaglio\s+forme)`,
  String.raw`^(Bancomat|Carta\s+di\s+(credito|debito))\s*:`,
  String.raw`^(EDENRED\b|Num\s*tel\b|N\.?\s*carta\b|DOCUMENTO\s*N\b)`,
  String.raw`^(BANCOMAT|PAGOBANCOMAT|MASTERCARD|MAESTRO|VISA|V\s?PAY|AMERICAN\s+EXPRESS|AMEX|ACQUISTO)\s*$`,
  String.raw`^\d{2}[-/.]\d{2}[-/.]\d{4}\s+\d{1,2}[:.]\d{2}`, // la data dello scontrino, o quella della ricevuta Edenred
].join('|'), 'i');

/**
 * Le righe da dare a lettura.js. Se gli screenshot hanno saltato i totali (nessuna riga «TOTALE COMPLESSIVO», «SUBTOTALE»
 * o «VALORE SCONTI»), lettura.js prenderebbe come articoli tutto quello che segue: i pagamenti e la ricevuta del POS.
 * Allora un «SUBTOTALE» senza importo, messo prima della prima riga che viene solo dopo gli articoli, chiude gli articoli
 * lì: il resto si legge come totali e pagamenti (il totale manca, e la revisione lo chiede).
 */
export function righePerLaLettura(righe) {
  const pulite = righe.map((r) => String(r).replace(/\s+/g, ' ').trim());
  if (pulite.some((r) => FINE_ARTICOLI.test(r))) return righe;
  const inizio = pulite.findIndex((r) => /DESCRIZ|PREZZO\s*\(/i.test(r) && /IVA/i.test(r));
  const dopo = pulite.findIndex((r, i) => i > inizio && DOPO_GLI_ARTICOLI.test(r));
  return dopo < 0 ? righe : [...righe.slice(0, dopo), 'SUBTOTALE', ...righe.slice(dopo)];
}

// ---------- preparazione della bozza ----------

/**
 * Dal testo letto alla bozza della revisione. apri: si va alla revisione (falso se la lettura è finita mentre si era
 * altrove: allora la bozza aspetta dietro «Riprendi lo scontrino»).
 */
export function preparaBozza(ctx, righe, fonte, { apri = true } = {}) {
  const { dati } = ctx;
  const prezziNoti = {};
  for (const s of dati.scontrini) for (const a of s.articoli) (prezziNoti[a.nome] ||= []).push(cent(a.prezzo_unitario));
  const carteNote = Object.keys(dati.metodi).map((k) => k.split(':')[1]).filter(Boolean);
  const letto = leggiScontrino(righePerLaLettura(righe), { prezziNoti, carteNote, fonte });
  // ogni riga ha un numero suo (_id) per tutta la revisione: le scelte, i prodotti nuovi e le correzioni lo seguono
  // anche quando si toglie o si aggiunge una riga (il numero di riga «riga» invece si rifà, ed è quello che si salva)
  for (const a of letto.scontrino.articoli) a._id = a.riga;
  const esito = senzaPagamenti(letto);
  const articoli = esito.scontrino.articoli;
  // gli importi che la lettura ha corretto da sola (si sottolineano): per numero di riga, o per nome (come letto)
  const corretti = new Set(articoli.filter((a) => (esito.controlli.correzioni || []).some((x) => x.riga === a._id
    || x.nome === a.nome || (x.nome || '').startsWith(`${a.nome} (`))).map((a) => a._id));
  const noti = [...new Set([...Object.keys(dati.regole), ...Object.keys(dati.catalogo), ...dati.scontrini.flatMap((s) => s.articoli.map((a) => a.nome))])];
  const scontiNoti = dati.scontrini.flatMap((s) => s.articoli.flatMap((a) => a.sconti.map((x) => x.descrizione)));
  const cambi = allineaNomi(esito.scontrino, noti, scontiNoti);
  const documenti = new Set(righe.map((r) => (String(r).match(/DOCUMENTO\s*N\D{0,3}(\d{4})\s*-\s*(\d{4})/i) || []).slice(1, 3).join('-')).filter((x) => x.length === 9));
  const b = {
    fase: 'revisione', fonte, ...esito, cambi, righe, documentiDiversi: documenti.size > 1,
    scelte: { righe: {} }, // _id -> chi
    prossimoId: Math.max(0, ...articoli.map((a) => a._id)) + 1,
    corretti,
  };
  ricontrolla(b);
  // i prodotti nuovi restano nel gruppo «da scegliere» anche dopo la scelta (niente righe che saltano)
  b.nuove = new Set(articoli.filter((a) => !dati.regole[a.nome] && !sceltaDaLidl(ctx, a) && !sceltaDaLista(ctx, a)).map((a) => a._id));
  ctx.app.bozza = b;
  // finita mentre si era altrove: nei Conti il pulsante diventa «Riprendi lo scontrino»; il ridisegno passa dalla
  // guardia (se intanto si scrive nella ricerca di Prodotti, aspetta)
  if (!apri) { ctx.ridisegnaInSottofondo(); return; }
  ctx.vai('#/aggiungi');
  window.scrollTo(0, 0);
}

/** Ricalcola netti, totali e controlli dopo ogni modifica a mano. */
function ricontrolla(b) {
  const s = b.scontrino;
  s.articoli.forEach((a, i) => {
    a.riga = i + 1;
    a.netto = euro(cent(a.importo) + a.sconti.reduce((t, x) => t + cent(x.importo), 0));
  });
  const somma = s.articoli.reduce((t, a) => t + cent(a.netto), 0);
  const pagato = s.pagamenti.reduce((t, p) => t + cent(p.importo), 0);
  const totale = s.totale == null ? null : cent(s.totale);
  b.controlli = {
    ...b.controlli, somma, pagato, totale,
    differenza: totale == null ? null : somma - totale,
    differenzaPagamenti: totale == null ? null : pagato - totale,
  };
  b.controlli.torna = b.controlli.differenza === 0;
  b.controlli.tornanoPagamenti = b.controlli.differenzaPagamenti === 0;
  const giorno = (s.data || '').slice(0, 10);
  s.id = `${giorno || 'senza-data'}_${s.documento || (totale != null ? `tot${totale}` : 'x')}`;
}

// ---------- 3. revisione ----------

/** Di chi è ogni riga adesso: la scelta fatta qui, la regola, la scelta fatta nei prodotti Lidl o nella lista. */
const sceltoPer = (ctx, b, a) => b.scelte.righe[a._id] || ctx.dati.regole[a.nome] || sceltaDaLidl(ctx, a) || sceltaDaLista(ctx, a) || null;

function faseRevisione(ctx) {
  const b = ctx.app.bozza;
  const s = b.scontrino;
  const { dati } = ctx;
  const c = b.controlli;
  const esistente = dati.scontrini.find((x) => x.id === s.id);

  let fascia;
  if (b.documentiDiversi) {
    fascia = h('div', { class: 'fascia errore', role: 'alert' }, icona('avviso'), h('span', {}, 'Sembrano screenshot di scontrini diversi: aggiungine uno alla volta.'));
  } else if (esistente) {
    fascia = h('div', { class: 'fascia attenzione', role: 'alert' }, icona('avviso'), h('span', {}, `Questo scontrino c'è già (${formatGiorno(esistente.data, true)}). `,
      link(ctx, `#/scontrino/${encodeURIComponent(esistente.id)}`, { class: 'collegamento-ampio' }, 'Aprilo')));
  } else if (c.torna && c.tornanoPagamenti) {
    fascia = h('div', { class: 'fascia ok', role: 'status' }, icona('ok'), h('span', {}, `Torna al centesimo: ${s.articoli.length} articoli, ${formatEuro(c.totale)}.`));
  } else {
    const parti = [];
    if (c.totale == null) parti.push('Non ho trovato il totale: scrivilo con «Correggi».');
    else {
      if (!c.torna) parti.push(`Gli articoli fanno ${formatEuro(c.somma)}, ma il totale stampato è ${formatEuro(c.totale)}.`);
      if (!c.tornanoPagamenti) parti.push(`I pagamenti fanno ${formatEuro(c.pagato)}.`);
      parti.push('Tocca una riga per correggerla.');
    }
    fascia = h('div', { class: 'fascia attenzione', role: 'alert' }, icona('avviso'), h('span', {}, parti.join(' ')));
  }

  // correzioni e avvisi sono già senza i pagamenti (senzaPagamenti: per modello, non per parole)
  const note = [
    ...(c.correzioni || []).map((x) => `Corretto ${x.nome}: ${formatNumero(x.da)} → ${formatNumero(x.a)} (${x.perche === 'totale' ? 'per far tornare il totale' : x.perche}).`),
    ...b.cambi.map((x) => `Letto "${x.letto}": è ${x.nome}.`),
    ...b.avvisi.map((a) => a.testo),
  ];

  const nuove = s.articoli.filter((a) => b.nuove?.has(a._id));
  const altre = s.articoli.filter((a) => !b.nuove?.has(a._id));
  const mancano = s.articoli.filter((a) => !sceltoPer(ctx, b, a)).length;
  const salvabile = !esistente && !b.documentiDiversi && s.data && s.articoli.length && s.totale != null;

  return h('div', { class: 'contenuto-aggiungi' },
    fascia,
    rigaDati(ctx, b),
    note.length ? h('details', { class: 'piega scheda', open: !c.torna },
      h('summary', {}, `Cosa ho sistemato e cosa controllare${NB}(${note.length})`),
      h('ul', { class: 'punti' }, note.map((n) => h('li', {}, n)))) : null,
    nuove.length ? h('section', { class: 'gruppo-scegliere', 'aria-labelledby': 't-nuove' },
      h('h2', { class: 'sezione-titolo', id: 't-nuove' }, h('span', {}, nuove.length === 1 ? 'Nuovo: di chi è?' : 'Nuovi: di chi sono?'), h('span', { class: 'conta' }, String(nuove.length))),
      h('ul', { class: 'elenco articoli revisione' }, nuove.map((a) => rigaArticolo(ctx, b, a)))) : null,
    altre.length ? h('section', { class: 'sezione', 'aria-labelledby': 't-altre' },
      h('h2', { class: 'sezione-titolo', id: 't-altre' }, h('span', {}, nuove.length ? 'Già assegnati' : 'Articoli'), h('span', { class: 'conta' }, String(altre.length))),
      h('ul', { class: 'elenco articoli revisione' }, altre.map((a) => rigaArticolo(ctx, b, a)))) : null,
    h('div', { class: 'azioni' }, bottone('Aggiungi una riga', () => modificaArticolo(ctx, b, null), { tipo: 'testo', icona: 'piu' })),
    b.nonCapite?.length ? h('details', { class: 'piega scheda' },
      h('summary', {}, `Righe che non ho capito${NB}(${b.nonCapite.length})`),
      h('ul', { class: 'cassa' }, b.nonCapite.map((r) => h('li', {}, r)))) : null,
    b.righe?.length ? h('details', { class: 'piega scheda' }, h('summary', {}, 'Testo letto'), h('pre', { class: 'cassa testo-grezzo' }, testoFinoAlTotale(b.righe))) : null,
    piede(ctx, b, mancano, salvabile));
}

/**
 * Il testo letto, fino alla riga «TOTALE COMPLESSIVO» compresa: dopo vengono i pagamenti (anche «Contanti», che in
 * uno scontrino pagato in contanti sta prima di «Importo pagato») e la ricevuta del POS, che sul sito non si mostrano.
 * Se la lettura non ha trovato quella riga ci si ferma alla prima riga dei pagamenti; in ogni caso le righe che
 * parlano di pagamenti si tolgono.
 */
export function testoFinoAlTotale(righe) {
  const testo = righe.map(String);
  let fine = testo.findIndex((r) => /TOTALE\s*COMPLESS/i.test(r));
  if (fine >= 0) fine += 1;
  else fine = testo.findIndex((r) => /^\s*(DI\s*CUI\s*IVA|Pagamento\s+elettronico|Importo\s+pagato|Dettaglio\s+forme|Pagamento\s+non\s+riscosso)/i.test(r) || RIGA_PAGAMENTO.test(r));
  return (fine > 0 ? testo.slice(0, fine) : testo).filter((r) => !RIGA_PAGAMENTO.test(r)).join('\n');
}

/** I dati dello scontrino in una riga (giorno e ora; documento, totale, chi ha pagato): si cambiano di rado, con «Correggi». */
function rigaDati(ctx, b) {
  const s = b.scontrino;
  const ora = (s.data || '').slice(11, 16);
  const paganti = pagantiDi(s, ctx.dati.metodi);
  return h('section', { class: 'riepilogo-bozza', 'aria-label': 'Scontrino letto' },
    h('p', { class: 'forte' }, s.data ? `${formatGiorno(s.data, true)}${ora ? `, ${ora}` : ''}` : h('span', { class: 'manca' }, 'Data da scrivere')),
    h('p', { class: 'nota' },
      s.documento ? [`Documento${NB}`, h('span', { class: 'senza-a-capo' }, s.documento), ' · '] : null,
      s.totale == null ? h('span', { class: 'manca' }, 'totale da scrivere') : `totale${NB}${formatEuro(cent(s.totale))}`,
      paganti.length ? ` · ${frasePaganti(ctx, paganti)}` : [' · ', h('span', { class: 'manca' }, 'pagamento non trovato')]),
    bottone('Correggi', () => correggiDati(ctx, b), { tipo: 'testo', icona: 'matita' }));
}

/** Il piede che resta in basso: quanto è di ciascuno con le scelte di adesso, e «Salva». */
function piede(ctx, b, mancano, salvabile) {
  const s = b.scontrino;
  const regoleProvvisorie = { ...ctx.dati.regole };
  const conScelte = { ...s, articoli: s.articoli.map((a) => ({ ...a, chi: sceltoPer(ctx, b, a) || undefined })) };
  const a = analizzaScontrino(conScelte, regoleProvvisorie, ctx.dati.metodi);
  const ini = inizialiDi(ctx);
  const el = h('div', { class: 'piede', role: 'region', 'aria-label': 'Conto dello scontrino' },
    h('p', { class: 'piede-conto', 'aria-live': 'polite' },
      h('span', { class: 'chi' }, disco('lui', ini.lui, 'piccolo'), h('span', {}, ctx.nome('lui'), ' ', h('b', {}, formatEuro(a.parte.lui)))),
      h('span', { class: 'chi' }, disco('lei', ini.lei, 'piccolo'), h('span', {}, ctx.nome('lei'), ' ', h('b', {}, formatEuro(a.parte.lei)))),
      mancano ? h('span', { class: 'chi' }, disco('nessuno', '?', 'piccolo'), h('b', {}, formatEuro(a.nessuno))) : null),
    bottone(mancano ? `Salva (${mancano} da assegnare dopo)` : 'Salva lo scontrino', () => salvaDalPulsante(ctx), { tipo: 'chiaro', icona: 'ok', classe: 'grande', disabilitato: !salvabile, id: 'salva-scontrino' }));
  misuraPiede(el);
  return el;
}

function rigaArticolo(ctx, b, a) {
  const i = b.scontrino.articoli.indexOf(a);
  const regola = ctx.dati.regole[a.nome] || null;
  const daLidl = sceltaDaLidl(ctx, a);
  const daLista = daLidl ? null : sceltaDaLista(ctx, a);
  const scelto = sceltoPer(ctx, b, a);
  const sconto = a.sconti.reduce((t, x) => t + cent(x.importo), 0);
  const nuova = b.nuove?.has(a._id);
  // un importo che la lettura ha corretto da sola si vede (sottolineato ondulato), come nella 2.x
  const corretto = Boolean(b.corretti?.has(a._id));
  const dettagli = [
    a.nome,
    a.quantita !== 1 || a.unita === 'kg' ? `${a.unita === 'kg' ? `${a.quantita.toLocaleString('it-IT')}${NB}kg` : `${a.quantita}${NB}pz`} ×${NB}${formatNumero(cent(a.prezzo_unitario))}` : null,
    sconto ? `sconto${NB}${formatNumero(sconto).replace('-', '−')}` : null,
  ].filter(Boolean).join(' · ');
  const scelta = sceltaChi({
    opzioni: opzioniChi(ctx, { brevi: true }), valore: scelto, etichetta: `Di chi è ${leggibile(ctx, a.nome)}`, daScegliere: !regola,
    onCambia: (chi) => { b.scelte.righe[a._id] = chi; ctx.ridisegna(); },
  });
  return h('li', { class: `riga-articolo${nuova && scelto ? ' fatto' : ''}${corretto ? ' corretto' : ''}` },
    h('button', { type: 'button', class: 'articolo-apri', onClick: () => modificaArticolo(ctx, b, i) },
      h('span', { class: 'a-nome' }, leggibile(ctx, a.nome)),
      h('span', { class: 'a-importo', title: corretto ? 'Importo corretto dalla lettura: controllalo' : null }, formatEuro(cent(a.netto))),
      h('span', { class: 'a-dettagli' }, h('span', { class: 'cassa' }, dettagli),
        daLidl && !b.scelte.righe[a._id] ? [h('br'), 'scelto nei prodotti Lidl'] : null,
        daLista && !b.scelte.righe[a._id] ? [h('br'), 'scelto nella lista'] : null)),
    scelta);
}

/** «Dati dello scontrino»: data, ora, documento, totale e l'importo di ogni pagamento. Ogni cambio vale subito; «Fatto» chiude. */
function correggiDati(ctx, b) {
  const s = b.scontrino;
  apriFoglio({
    titolo: 'Dati dello scontrino',
    contenuto: (chiudi) => {
      const applica = () => {
        const giorno = data.value;
        s.data = giorno ? `${giorno}T${ora.value || '00:00'}` : null;
        s.documento = documento.value.trim() || null;
        const v = leggiImporto(totale.value);
        s.totale = v == null ? null : euro(v);
        pagamenti.forEach((campo, k) => { const x = leggiImporto(campo.value); if (x != null) s.pagamenti[k].importo = euro(x); });
        ricontrolla(b);
        ctx.ridisegna();
      };
      const data = h('input', { id: 'bozza-data', type: 'date', value: (s.data || '').slice(0, 10), onChange: applica, onInput: applica });
      const ora = h('input', { id: 'bozza-ora', type: 'time', value: (s.data || '').slice(11, 16), onChange: applica, onInput: applica });
      const documento = h('input', { id: 'bozza-doc', type: 'text', value: s.documento || '', placeholder: '0000-0000', autocomplete: 'off', onChange: applica });
      const totale = h('input', { id: 'bozza-totale', type: 'text', inputmode: 'decimal', value: s.totale == null ? '' : formatNumero(cent(s.totale)), autocomplete: 'off', onChange: applica });
      const pagamenti = s.pagamenti.map((p, k) => h('input', { id: `pagamento-importo-${k}`, type: 'text', inputmode: 'decimal', value: formatNumero(cent(p.importo)), onChange: applica }));
      return h('form', { class: 'modulo', id: 'modulo-dati', onSubmit: (e) => { e.preventDefault(); applica(); chiudi(); } },
        h('div', { class: 'griglia-2' },
          h('div', { class: 'campo' }, h('label', { for: 'bozza-data' }, 'Data'), data),
          h('div', { class: 'campo' }, h('label', { for: 'bozza-ora' }, 'Ora'), ora),
          h('div', { class: 'campo' }, h('label', { for: 'bozza-doc' }, 'Documento'), documento),
          h('div', { class: 'campo' }, h('label', { for: 'bozza-totale' }, 'Totale'), h('div', { class: 'campo-euro' }, totale))),
        s.pagamenti.map((p, k) => h('div', { class: 'campo' },
          h('label', { for: `pagamento-importo-${k}` }, `Pagato da ${ctx.nome(chiPagamento(p, ctx.dati.metodi))}${s.pagamenti.length > 1 ? ` (${k + 1})` : ''}`),
          h('div', { class: 'campo-euro' }, pagamenti[k]))),
        h('p', { class: 'aiuto' }, 'Chi ha pagato si sa dai conti: qui si corregge solo l\'importo letto.'));
    },
    piede: () => h('button', { type: 'submit', form: 'modulo-dati', class: 'bottone primario' }, 'Fatto'),
  });
}

/** Modifica (o aggiunge, se i è null) una riga dello scontrino. */
function modificaArticolo(ctx, b, i) {
  const s = b.scontrino;
  const a = i == null ? { _id: null, riga: s.articoli.length + 1, nome: '', iva: null, quantita: 1, unita: 'pz', prezzo_unitario: 0, importo: 0, sconti: [], netto: 0 } : s.articoli[i];
  apriFoglio({
    titolo: i == null ? 'Nuova riga' : leggibile(ctx, a.nome),
    contenuto: (chiudi) => {
      const nome = h('input', { id: 'riga-nome', type: 'text', value: a.nome, autocomplete: 'off', autocapitalize: 'characters' });
      const importo = h('input', { id: 'riga-importo', type: 'text', inputmode: 'decimal', value: a.importo ? formatNumero(cent(a.importo)) : '' });
      const quantita = h('input', { id: 'riga-quantita', type: 'text', inputmode: 'decimal', value: String(a.quantita).replace('.', ',') });
      const sconti = a.sconti.map((x, k) => ({ descrizione: x.descrizione, campo: h('input', { id: `riga-sconto-${k}`, type: 'text', inputmode: 'decimal', value: formatNumero(cent(x.importo)) }) }));
      return h('form', {
        class: 'modulo', id: 'modulo-riga',
        onSubmit: (e) => {
          e.preventDefault();
          const v = leggiImporto(importo.value);
          if (!nome.value.trim() || v == null) { messaggio('Servono nome e importo', 'errore'); return; }
          const q = Number(quantita.value.replace(',', '.')) || 1;
          const nuovo = {
            ...a, nome: nome.value.trim().toUpperCase(), quantita: q, importo: euro(v), prezzo_unitario: euro(Math.round(v / q)),
            sconti: sconti.map((x) => ({ descrizione: x.descrizione, importo: euro(-Math.abs(leggiImporto(x.campo.value) || 0)) })).filter((x) => x.importo),
          };
          if (a.unita === 'kg') nuovo.prezzo_unitario = a.prezzo_unitario;
          if (i == null) {
            nuovo._id = b.prossimoId++;
            s.articoli.push(nuovo);
            b.nuove?.add(nuovo._id);
          } else {
            s.articoli[i] = nuovo; // lo stesso _id: la scelta fatta sulla riga resta sua
            b.corretti?.delete(a._id); // l'importo l'ha guardato chi corregge: non è più quello corretto dalla lettura
          }
          ricontrolla(b);
          chiudi();
          ctx.ridisegna();
        },
      },
      h('div', { class: 'campo' }, h('label', { for: 'riga-nome' }, 'Nome sullo scontrino'), nome),
      h('div', { class: 'griglia-2' },
        h('div', { class: 'campo' }, h('label', { for: 'riga-importo' }, 'Importo'), h('div', { class: 'campo-euro' }, importo)),
        h('div', { class: 'campo' }, h('label', { for: 'riga-quantita' }, a.unita === 'kg' ? 'Chili' : 'Pezzi'), quantita)),
      sconti.map((x) => h('div', { class: 'campo' }, h('label', { for: x.campo.id }, `Sconto: ${x.descrizione}`), h('div', { class: 'campo-euro' }, x.campo))),
      i == null ? null : h('div', { class: 'azioni' }, bottone('Togli la riga', () => {
        // le altre righe tengono le loro scelte: sono legate al loro _id, non al numero di riga che si rifà
        s.articoli.splice(i, 1);
        delete b.scelte.righe[a._id];
        b.nuove?.delete(a._id);
        b.corretti?.delete(a._id);
        ricontrolla(b);
        chiudi();
        ctx.ridisegna();
      }, { tipo: 'testo', icona: 'cestino', classe: 'pericolo-testo' })));
    },
    piede: () => h('button', { type: 'submit', form: 'modulo-riga', class: 'bottone primario' }, 'Fatto'),
  });
}

/**
 * La X della testata: si chiude il flusso. Con una lettura fatta, prima si chiede; con una lettura in corso la si ferma,
 * come con «Annulla» (altrimenti continuerebbe sullo stesso lettore, e una lettura nuova ci finirebbe in mezzo).
 */
export async function chiudiFlusso(ctx) {
  const b = ctx.app.bozza;
  if (b && b.fase === 'revisione') {
    const ok = await conferma({ titolo: 'Lasciare questo scontrino?', testo: 'La lettura si perde: per aggiungerlo dovrai scegliere di nuovo gli screenshot.', si: 'Lascia', no: 'Continua', pericolo: true });
    if (!ok) return;
  }
  if (b && b.fase === 'lettura') await fermaLettura(ctx);
  ctx.app.bozza = null;
  ctx.esci('#/');
}

// ---------- salvataggio ----------

async function salva(ctx) {
  const b = ctx.app.bozza;
  const { dati } = ctx;
  const c = b.controlli;
  if (!c.torna || !c.tornanoPagamenti) {
    const diff = !c.torna ? c.differenza : c.differenzaPagamenti;
    const ok = await conferma({
      titolo: 'I conti non tornano',
      testo: `C'è una differenza di ${formatEuro(Math.abs(diff))}. Puoi salvare lo stesso, oppure controllare ancora le righe: uno scontrino salvato non si corregge più.`,
      si: 'Salva lo stesso', no: 'Controllo',
    });
    if (!ok) return;
  }
  const s = structuredClone(b.scontrino);
  s.fonte = b.fonte === 'testo' ? 'testo' : 'foto';
  s.aggiunto = new Date().toISOString();
  const regoleNuove = new Map();
  for (const a of s.articoli) {
    const regola = dati.regole[a.nome];
    const scelto = b.scelte.righe[a._id] || (regola ? null : sceltaDaLidl(ctx, a) || sceltaDaLista(ctx, a));
    if (!regola) { if (scelto) regoleNuove.set(a.nome, scelto); } else if (scelto && scelto !== regola) a.chi = scelto;
    delete a._id; // solo della revisione: lo scontrino si salva come prima
  }
  // prima lo scontrino, le regole e i prodotti: sono loro che contano, e non devono dipendere dalla lista
  await ctx.modifica('aggiungiScontrino', { scontrino: s });
  for (const [nome, chi] of regoleNuove) await ctx.modifica('regola', { nome, chi });
  const giaNelCatalogo = new Set(Object.keys(dati.catalogo));
  for (const a of s.articoli) {
    if (giaNelCatalogo.has(a.nome)) continue;
    giaNelCatalogo.add(a.nome);
    await ctx.modifica('prodotto', { nome: a.nome, info: { nome: nomeLeggibile(a.nome), categoria: indovinaCategoria(a.nome, dati.catalogo) } });
  }
  // poi la lista: le voci che sono nello scontrino (e quelle spuntate in negozio quel giorno) sono fatte; il resto resta.
  // Contano solo uno scontrino recente e le voci aggiunte entro il suo giorno (vedi lista.chiusuraDaScontrino). Se qui
  // qualcosa va storto (una lista scritta male), lo scontrino è salvato lo stesso: la lista resta com'era
  let n = 0;
  let listaFerma = false;
  try {
    const ora = ctx.ora ? ctx.ora() : new Date();
    const chiusura = s.data ? chiusuraDaScontrino(dati.lista?.voci || [], s, { catalogo: dati.catalogo, oggi: giornoDi(ora) }) : { voci: [] };
    if (chiusura.voci.length) await ctx.modifica('chiudiVoci', { voci: chiusura.voci, scontrino: { id: s.id, data: s.data }, il: ora.toISOString() });
    n = chiusura.voci.length;
  } catch (e) {
    console.error('lista non aggiornata dallo scontrino', e);
    listaFerma = true;
  }
  ctx.app.bozza = null;
  ctx.app.ultimaAggiunta = { id: s.id, quando: Date.now() };
  // ai Conti, in cima: la spesa nuova è in «Da pareggiare» e il saldo è già aggiornato
  ctx.esci('#/', { inCima: true });
  if (n) messaggio(`Scontrino salvato · ${n === 1 ? '1 voce fatta' : `${n} voci fatte`}`, 'ok', 5000, { testo: 'Lista', fai: () => ctx.vai('#/lista') });
  else if (listaFerma) messaggio('Scontrino salvato. La lista non si è aggiornata: togliete a mano le voci fatte.', 'info', 6000, { testo: 'Lista', fai: () => ctx.vai('#/lista') });
  else messaggio('Scontrino salvato', 'ok');
}

/**
 * Il pulsante «Salva»: se il salvataggio non riesce, lo si dice (mai un tocco che non fa niente). Un salvataggio alla volta:
 * il segno si guarda prima di ogni altra cosa, così un doppio tocco (il secondo arriva mentre il primo aspetta la coda)
 * non salva due volte, non dice due messaggi e non fa due «indietro» (che porterebbero fuori dall'app).
 */
let salvando = false;
function salvaDalPulsante(ctx) {
  if (salvando) return;
  salvando = true;
  salva(ctx).catch((e) => {
    console.error('scontrino non salvato', e);
    messaggio(`Lo scontrino non si è salvato: ${e?.message || 'errore inatteso'}. Riprova.`, 'errore', 8000);
  }).finally(() => { salvando = false; });
}
