// Pezzi in comune tra le pagine (Spesa 3): righe delle spese e dei pareggi, il foglio del pareggio,
// i prodotti dei vostri scontrini, le scelte delle persone, il periodo, i dettagli alimentari.

import { h, icona, disco, apriFoglio, messaggio, conferma, bottone, gettoniScelta } from '../dom.js';
import { nomeLeggibile, mesiPresenti, indovinaCategoria, analizzaScontrino, chiPagamento } from '../modello.js';
import { formatMese, formatMeseBreve, formatEuro, formatGiorno, formatOra, cent, iniziali } from '../util.js';

const NB = ' '; // spazio che non va a capo
const GIORNO_MESE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
export const giornoMese = (d) => GIORNO_MESE.format(new Date(`${String(d).slice(0, 10)}T12:00`)).replace('.', '');
const unisci = (t) => t.replace(/(\d{1,2}) ([a-z]{3})\b/g, `$1${NB}$2`);

/** Collegamento a una pagina dell'app (un indirizzo con #/…). */
export function link(ctx, rotta, attributi, ...figli) {
  return h('a', { ...attributi, href: rotta }, ...figli);
}

// ---------- la spesa nei conti tra voi ----------

/**
 * Lo stato di una spesa nei conti: { tipo: 'invalidata' | 'pareggiata' | 'aperta', breve, lungo }.
 * pareggiate = scontriniPareggiati(dati.rimborsi). Le parole sono quelle già in uso: «invalidata», «pareggiata».
 */
export function statoSpesa(s, pareggiate) {
  if (s.invalidato) {
    const g = unisci(giornoMese(s.invalidato));
    return { tipo: 'invalidata', breve: 'Invalidata', lungo: `Invalidata il ${g}: non conta in «Chi deve a chi», ma resta nella spesa.` };
  }
  const r = pareggiate.get(s.id);
  if (r) {
    const g = unisci(giornoMese(r.data));
    return { tipo: 'pareggiata', breve: 'Pareggiata', lungo: `Pareggiata il ${g}.` };
  }
  return { tipo: 'aperta', breve: 'Da pareggiare', lungo: 'Da pareggiare: conta in «Chi deve a chi».' };
}

/** L'etichetta dello stato, con il suo segno (mai solo il colore). Per la spesa aperta solo se richiesta. */
export function etichettaStato(stato, { lunga = false, anche_aperta = false, quieta = false } = {}) {
  if (stato.tipo === 'aperta' && !anche_aperta) return null;
  // quieta: nello storico ogni spesa è pareggiata o invalidata; la pareggiata è la regola e si dice sottovoce
  const classe = stato.tipo === 'pareggiata' ? (quieta ? 'quieta' : 'ok') : stato.tipo === 'invalidata' ? 'neutra' : 'aperta';
  const ic = stato.tipo === 'pareggiata' ? 'pareggiata' : stato.tipo === 'invalidata' ? 'invalidata' : 'conti';
  return h('span', { class: `etichetta ${classe}${lunga ? ' lunga' : ''}` }, icona(ic), h('span', {}, lunga ? stato.lungo : stato.breve));
}

/** Chi ha pagato uno scontrino: una voce per persona, con quanto (lo dice finanze: mai la carta). */
export function pagantiDi(s, metodi) {
  const perChi = new Map();
  for (const p of s.pagamenti) {
    const chi = chiPagamento(p, metodi);
    perChi.set(chi, (perChi.get(chi) || 0) + cent(p.importo));
  }
  return [...perChi.entries()].map(([chi, c]) => ({ chi, cents: c })).sort((a, b) => b.cents - a.cents);
}

/**
 * Chi paga per i conti, come nel modello (modello.js: il saldo è quello che ha pagato lui meno la sua parte, e tutto il
 * resto è di lei): lui quello che risulta nei suoi conti (chiPagamento), lei il resto del totale, mai meno di zero.
 * Così anche uno scontrino salvato con i pagamenti letti male (nessun pagamento, contanti senza il resto, pagamenti che
 * superano il totale) dice quello che i conti contano. Per uno scontrino a zero, senza pagamenti di lui, nessuno.
 */
export function pagantiPerIConti(s, metodi) {
  const lui = s.pagamenti.reduce((t, p) => t + (chiPagamento(p, metodi) === 'lui' ? cent(p.importo) : 0), 0);
  const lei = Math.max(0, cent(s.totale) - lui);
  return [{ chi: 'lui', cents: lui }, { chi: 'lei', cents: lei }].filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents);
}

/** Il disco di chi ha pagato (due dischi sovrapposti se avete pagato in due; nessuno: un disco neutro). */
export function dischiPaganti(ctx, paganti) {
  const ini = inizialiDi(ctx);
  if (!paganti.length) return disco('nessuno', '?');
  if (paganti.length === 1) return disco(paganti[0].chi, ini[paganti[0].chi] || '?');
  return h('span', { class: 'dischi-due', 'aria-hidden': 'true' }, paganti.slice(0, 2).map((p) => disco(p.chi, ini[p.chi] || '?')));
}

/** «<nome> ha pagato» oppure «Hanno pagato <nome> 30,00 € e <nome> 15,40 €»; nessuno: «Totale a zero». */
export function frasePaganti(ctx, paganti) {
  if (!paganti.length) return 'Totale a zero';
  if (paganti.length === 1) return `${ctx.nome(paganti[0].chi)} ha pagato`;
  return `Hanno pagato ${paganti.map((p) => `${ctx.nome(p.chi)} ${formatEuro(p.cents)}`).join(' e ')}`;
}

/**
 * Una spesa in una riga (Conti): il disco di chi ha pagato; giorno e ora; il totale; chi ha pagato;
 * la parte di ciascuno (non per le invalidate, che non si dividono nei conti); lo stato se non è aperta.
 * nuova: da quanti ms la spesa è stata salvata (lampeggia una volta; un ridisegno nel frattempo riprende da lì).
 */
export function rigaSpesa(ctx, s, pareggiate, { nuova = null } = {}) {
  const { regole, metodi } = ctx.dati;
  const a = analizzaScontrino(s, regole, metodi);
  const paganti = pagantiPerIConti(s, metodi);
  const stato = statoSpesa(s, pareggiate);
  const m = ctx.nome('lui'), l = ctx.nome('lei');
  return h('li', { class: nuova != null ? 'appena-aggiunta' : null, style: nuova ? { animationDelay: `-${Math.round(nuova)}ms` } : null },
    link(ctx, `#/scontrino/${encodeURIComponent(s.id)}`, { class: 'riga-spesa' },
      dischiPaganti(ctx, paganti),
      h('span', { class: 'spesa-giorno' }, unisci(formatGiorno(s.data)), h('span', { class: 'ora' }, ` · ${formatOra(s.data)}`)),
      h('span', { class: `importo${s.invalidato ? ' non-conta' : ''}` }, formatEuro(a.totale)),
      h('span', { class: 'spesa-chi' }, frasePaganti(ctx, paganti)),
      h('span', { class: 'spesa-stato' }, etichettaStato(stato, { quieta: true }) || (a.nessuno > 0 ? h('span', { class: 'etichetta attenzione' }, icona('avviso'), h('span', {}, 'da assegnare')) : null)),
      // una spesa invalidata non si divide nei conti: niente parti
      s.invalidato ? null : h('span', { class: 'spesa-parti' },
        'Parte di ', h('b', {}, m), ` ${formatEuro(a.parte.lui)} · di `, h('b', {}, l), ` ${formatEuro(a.parte.lei)}`,
        // quello che manca, perché i conti tornino a occhio
        a.nessuno > 0 ? ` · da assegnare ${formatEuro(a.nessuno)}` : null)));
}

/** «<chi ha dato> → <chi ha ricevuto>», con i nomi */
export const versoPareggio = (ctx, r) => `${ctx.nome(r.da)} → ${ctx.nome(r.a)}`;

/** Un pareggio nell'elenco delle spese: una riga di taglio (le spese sotto sono chiuse da lui). */
export function rigaPareggio(ctx, r) {
  const chiuse = r.chiude?.length || 0;
  return h('li', { class: 'con-taglio' },
    h('button', { type: 'button', class: 'riga-pareggio', onClick: () => apriPareggio(ctx, r) },
      h('span', { class: 'segno-pareggio', 'aria-hidden': 'true' }, icona('forbici')),
      h('span', { class: 'pareggio-titolo' }, `Pareggio · ${unisci(formatGiorno(`${r.data}T00:00`).toLowerCase())}`),
      h('span', { class: 'importo' }, formatEuro(cent(r.importo))),
      h('span', { class: 'pareggio-sotto' },
        `${versoPareggio(ctx, r)}${chiuse ? ` · chiude ${chiuse === 1 ? '1 spesa' : `${chiuse} spese`}` : ''}`,
        r.nota ? [' · ', h('span', { class: 'pareggio-nota' }, `«${r.nota}»`)] : ' · tocca per scrivere una nota')));
}

/**
 * Il foglio di un pareggio: chi ha dato a chi, quanto, quando, cosa ha chiuso; la nota (si scrive e si cambia);
 * «Togli il pareggio» (le spese che aveva chiuso tornano nei conti).
 */
export function apriPareggio(ctx, r) {
  const ini = inizialiDi(ctx);
  apriFoglio({
    titolo: `Pareggio del ${unisci(giornoMese(r.data))}`,
    contenuto: (chiudi) => {
      const nota = h('textarea', { id: 'pareggio-nota', rows: '3', maxlength: '300', value: r.nota || '', placeholder: 'Per esempio: come vi siete pareggiati, o cosa compensa' });
      const chiuse = r.chiude?.length || 0;
      return [
        h('div', { class: 'foglio-sezione' },
          h('p', { class: 'riga-pagante' },
            disco(r.da, ini[r.da]), icona('freccia'), disco(r.a, ini[r.a]),
            h('span', {}, h('b', {}, ctx.nome(r.da)), ` ha dato a `, h('b', {}, ctx.nome(r.a))),
            h('span', { class: 'importo' }, formatEuro(cent(r.importo)))),
          h('p', { class: 'nota' }, chiuse
            ? `Ha chiuso ${chiuse === 1 ? '1 spesa' : `${chiuse} spese`}${Number(r.resto) ? `; restava da dare ${formatEuro(Math.abs(cent(r.resto)))}` : ''}.`
            : 'Segnato prima delle chiusure: toglie il suo importo dal saldo.')),
        h('form', {
          class: 'modulo', id: 'modulo-nota',
          onSubmit: (e) => {
            e.preventDefault();
            const testo = nota.value.trim();
            chiudi();
            if (testo === (r.nota || '')) return;
            ctx.modifica('notaRimborso', { id: r.id, data: r.data, nota: testo });
            messaggio(testo ? 'Nota salvata' : 'Nota tolta', 'ok');
          },
        },
        h('div', { class: 'campo' }, h('label', { for: 'pareggio-nota' }, 'Nota'), nota)),
        h('div', { class: 'azioni' }, bottone('Togli il pareggio', async () => {
          chiudi();
          const ok = await conferma({
            titolo: 'Togliere il pareggio?',
            testo: `${versoPareggio(ctx, r)}, ${formatEuro(cent(r.importo))}.${r.chiude?.length ? ' Le spese che aveva chiuso tornano nei conti.' : ''}`,
            si: 'Togli il pareggio', pericolo: true,
          });
          if (!ok) return;
          ctx.modifica('togliRimborso', { id: r.id });
          messaggio('Pareggio tolto', 'ok');
        }, { tipo: 'testo', icona: 'cestino', classe: 'pericolo-testo' })),
      ];
    },
    piede: () => h('button', { type: 'submit', form: 'modulo-nota', class: 'bottone primario' }, 'Salva la nota'),
  });
}

// ---------- prodotti ----------

/** Nome leggibile di un prodotto (dal catalogo, altrimenti ricavato dal nome sullo scontrino). */
export function leggibile(ctx, nome) {
  return ctx.dati.catalogo[nome]?.nome || nomeLeggibile(nome);
}

/** I prodotti dei vostri scontrini: { chiave (nome sullo scontrino), nome, volte (in quante spese), cents, ultima, categoria }. */
export function nostriProdotti(ctx) {
  const { dati } = ctx;
  const mappa = new Map();
  for (const s of dati.scontrini) {
    const visti = new Set();
    for (const a of s.articoli) {
      if (!mappa.has(a.nome)) mappa.set(a.nome, { chiave: a.nome, volte: 0, cents: 0, ultima: '' });
      const p = mappa.get(a.nome);
      if (!visti.has(a.nome)) { p.volte += 1; visti.add(a.nome); }
      p.cents += cent(a.netto);
      if (s.data > p.ultima) p.ultima = s.data;
    }
  }
  return [...mappa.values()].map((p) => ({
    ...p,
    nome: leggibile(ctx, p.chiave),
    categoria: dati.catalogo[p.chiave]?.categoria || indovinaCategoria(p.chiave, dati.catalogo),
  }));
}

/** Le iniziali delle due persone (dai nomi, mai scritte a mano): { lui, lei, diviso: '½' }. */
export function inizialiDi(ctx) {
  return { ...iniziali(ctx.nome('lui'), ctx.nome('lei')), diviso: '½', nessuno: '?' };
}

/** Opzioni Lui / Diviso / Lei: brevi (iniziali e ½, con il nome intero per chi non vede) o con i nomi. */
export function opzioniChi(ctx, { diviso = true, brevi = false } = {}) {
  const ini = inizialiDi(ctx);
  const voci = ['lui', ...(diviso ? ['diviso'] : []), 'lei'];
  return voci.map((valore) => ({
    valore,
    testo: brevi ? ini[valore] : ctx.nome(valore),
    aria: ctx.nome(valore),
    classe: `chi-${valore}`,
    pallino: brevi ? null : valore,
  }));
}

/** «di <nome>», «diviso», «da assegnare» */
export function diChi(ctx, chi) {
  if (chi === 'diviso') return 'diviso';
  if (!chi) return 'da assegnare';
  return `di ${ctx.nome(chi)}`;
}

// ---------- periodo ----------

/** Il periodo: Tutto o un mese (gettoni in una riga). Vale per tutta la pagina Statistiche. */
export function selettorePeriodo(ctx, alCambio) {
  const mesi = mesiPresenti(ctx.dati.scontrini);
  if (mesi.length < 2 && ctx.ui.periodo === 'tutto') return null;
  const opzioni = [{ valore: 'tutto', testo: 'Tutto' }, ...mesi.map((m) => ({ valore: m, testo: formatMeseBreve(m), aria: formatMese(m) }))];
  return gettoniScelta({
    opzioni, valore: ctx.ui.periodo, etichetta: 'Periodo',
    onCambia: (v) => { ctx.ui.periodo = v; alCambio ? alCambio(v) : ctx.ridisegna(); },
  });
}

export function nomePeriodo(ctx) {
  return ctx.ui.periodo === 'tutto' ? 'in tutto' : `di ${formatMese(ctx.ui.periodo).toLowerCase().replace(/ \d{4}$/, '')}`;
}

/** Riga «pallino Nome». */
export function etichettaChi(ctx, chi) {
  return h('span', { class: 'etichetta-chi' }, disco(chi, inizialiDi(ctx)[chi] || '', 'piccolo'), h('span', {}, ctx.nome(chi)));
}

/**
 * Quanti: [−] 2 [+] (bersagli da 44 px). Il numero cambia subito al tocco; onCambia(valore) salva.
 * etichetta: «Quantità di Yogurt greco 0%» (per chi usa un lettore di schermo).
 */
export function contatore({ valore, min = 1, max = 99, onCambia, etichetta }) {
  let v = valore;
  const numero = h('output', { class: 'contatore-numero', 'aria-live': 'polite' }, String(v));
  const meno = h('button', { type: 'button', class: 'contatore-tasto', 'aria-label': 'Uno in meno', disabled: v <= min, onClick: () => cambia(-1) }, icona('meno'));
  const piu = h('button', { type: 'button', class: 'contatore-tasto', 'aria-label': 'Uno in più', disabled: v >= max, onClick: () => cambia(1) }, icona('piu'));
  function cambia(d) {
    const nuovo = Math.min(max, Math.max(min, v + d));
    if (nuovo === v) return;
    v = nuovo;
    numero.textContent = String(v);
    meno.disabled = v <= min;
    piu.disabled = v >= max;
    onCambia(v);
  }
  return h('div', { class: 'contatore', role: 'group', 'aria-label': etichetta }, meno, numero, piu);
}

/** Stato vuoto: un segno, il titolo, due parole e un invito a fare qualcosa. */
export function vuoto(titolo, testo, azione, ic = 'scontrino') {
  return h('div', { class: 'vuoto' },
    h('span', { class: 'vuoto-segno', 'aria-hidden': 'true' }, icona(ic)),
    h('h2', {}, titolo), testo ? h('p', {}, testo) : null, azione || null);
}

// ---------- dettagli alimentari ----------
// Li prepara GitHub Actions in dati/alimentari.json: dall'etichetta su Open Food Facts o, per quello che un'etichetta
// non ce l'ha (frutta e verdura sfuse…), i valori tipici della tabella Ciqual. I testi vengono da fuori: solo testo.

const UNO = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const DUE = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const INTERI = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
const VALORI = [
  ['grassi', 'Grassi'], ['saturi', 'di cui saturi', true],
  ['carboidrati', 'Carboidrati'], ['zuccheri', 'di cui zuccheri', true],
  ['fibre', 'Fibre'], ['proteine', 'Proteine'], ['sale', 'Sale'],
];
const NOVA = { 1: 'non trasformato o poco', 2: 'ingrediente da cucina', 3: 'trasformato', 4: 'ultra-trasformato' };
// le frasi ufficiali del Nutri-Score (qualità nutrizionale), dalla lettera che c'è già nei dati
const NUTRI = { a: 'molto buona', b: 'buona', c: 'media', d: 'scarsa', e: 'cattiva' };

export function voceAlimentare(ctx, { chiave = null, id = null } = {}) {
  const a = ctx.dati.alimentari;
  if (!a) return null;
  return (chiave && a.vostri?.[chiave]) || (id != null && a.lidl?.[String(id)]) || null;
}

function grammi(v, k) {
  const circa = v.circa?.[k];
  if (circa) return circa === 'tracce' ? 'tracce' : `${circa}${NB}g`;
  const x = v.valori[k];
  if (x == null) return '—';
  return `${(k === 'sale' ? DUE : UNO).format(x)}${NB}g`;
}

function fonteAlimentare(v) {
  if (v.fonte === 'ciqual') return `Valori tipici di «${v.tipico}», dalla tabella Ciqual dell'agenzia francese per la sicurezza alimentare (ANSES): non sono quelli di un'etichetta.`;
  const prodotto = [v.nome, v.marca].filter(Boolean).join(', ');
  const pezzi = [`Dall'etichetta su Open Food Facts: ${prodotto || 'prodotto'}${v.quantita ? ` (${v.quantita})` : ''}.`];
  if (v.certezza === 'media') pezzi.push('È lo stesso tipo di prodotto: marca o formato potrebbero essere diversi da quello che comprate.');
  if (v.valoriTipici) pezzi.push(`L'etichetta non ha i valori nutrizionali: questi sono quelli tipici di «${v.valoriTipici.tipico}» (tabella Ciqual).`);
  return pezzi.join(' ');
}

/**
 * I dettagli alimentari, nell'ordine delle app di riferimento: prima il giudizio (Nutri-Score e NOVA, con le parole),
 * poi i valori per 100 g o 100 ml, gli allergeni, gli ingredienti, la fonte. null se non ce ne sono.
 */
export function dettagliAlimentari(ctx, chi) {
  const v = voceAlimentare(ctx, chi);
  if (!v) return null;
  const testa = (per) => h('div', { class: 'alimentare-testa' }, h('h3', {}, 'Valori nutrizionali'), per ? h('span', { class: 'per' }, `per${NB}${per}`) : null);
  if (v.nessuno || !v.valori) {
    return h('section', { class: 'alimentare' }, testa(null), h('p', { class: 'nota' }, `Non trovati${v.nessuno ? `: ${v.nessuno}` : ''}.`));
  }
  const lettere = ['a', 'b', 'c', 'd', 'e'];
  const punteggi = [
    v.nutriscore ? h('p', { class: 'nutriscore' },
      h('span', {}, `Nutri-Score · ${NUTRI[v.nutriscore]}`),
      h('span', { class: 'nutriscore-scala', role: 'img', 'aria-label': `Nutri-Score ${v.nutriscore.toUpperCase()}, qualità nutrizionale ${NUTRI[v.nutriscore]}, su una scala da A a E` },
        lettere.map((x) => h('span', { class: x === v.nutriscore ? 'attiva' : null, 'aria-hidden': 'true' }, x.toUpperCase())))) : null,
    v.nova ? h('p', { class: 'nova' }, h('b', { 'aria-hidden': 'true' }, String(v.nova)), h('span', {}, `NOVA ${v.nova} su 4 · ${NOVA[v.nova]}`)) : null,
  ].filter(Boolean);
  const energia = v.valori.kcal == null ? '—' : `${INTERI.format(v.valori.kcal)}${NB}kcal${v.valori.kj != null ? ` · ${INTERI.format(v.valori.kj)}${NB}kJ` : ''}`;
  return h('section', { class: 'alimentare' },
    testa(v.per),
    punteggi.length ? h('div', { class: 'punteggi' }, punteggi) : null,
    h('div', { class: 'valori', role: 'table', 'aria-label': `Valori nutrizionali per ${v.per}` },
      h('div', { class: 'energia', role: 'row' }, h('span', { role: 'rowheader' }, 'Energia'), h('b', { role: 'cell' }, energia)),
      VALORI.map(([k, nome, diCui]) => h('div', { class: diCui ? 'di-cui' : null, role: 'row' }, h('span', { role: 'rowheader' }, nome), h('b', { role: 'cell' }, grammi(v, k))))),
    ...allergeniEIngredienti(v),
    h('p', { class: 'fonte' }, fonteAlimentare(v)));
}

function allergeniEIngredienti(v) {
  if (v.fonte !== 'off') return [];
  const allergeni = v.allergeni?.length
    ? h('p', { class: 'allergeni' }, h('b', {}, 'Allergeni: '), `${v.allergeni.join(', ')}.`)
    : v.ingredienti ? h('p', { class: 'allergeni' }, h('b', {}, 'Allergeni: '), 'nessuno indicato.') : null;
  return [
    allergeni,
    v.tracce?.length ? h('p', { class: 'allergeni' }, h('b', {}, 'Può contenere: '), `${v.tracce.join(', ')}.`) : null,
    v.ingredienti ? h('details', { class: 'piega' }, h('summary', {}, 'Ingredienti'), h('p', {}, v.ingredienti))
      : h('p', { class: 'nota' }, v.allergeni?.length ? 'Ingredienti: non indicati su Open Food Facts.' : 'Ingredienti e allergeni: non indicati su Open Food Facts, guarda l\'etichetta.'),
  ];
}
