// Pezzi in comune tra le pagine.

import { h, icona, scelta, pallino, apriFoglio, messaggio } from '../dom.js';
import { nomeLeggibile, mesiPresenti, indovinaCategoria, analizzaScontrino, chiPagamento } from '../modello.js';
import { barraParti } from '../grafici.js';
import { formatMese, formatMeseBreve, formatEuro, formatGiorno, formatOra, cent, iniziali } from '../util.js';

const GIORNO_MESE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const giornoMese = (d) => GIORNO_MESE.format(new Date(`${String(d).slice(0, 10)}T12:00`));

/**
 * La spesa nei conti tra voi: invalidata (non conta mai) o chiusa da un pareggio; altrimenti niente.
 * pareggiate = scontriniPareggiati(dati.rimborsi).
 */
export function statoSpesa(s, pareggiate) {
  if (s.invalidato) return `Invalidata il ${giornoMese(s.invalidato)}: non conta in «Chi deve a chi»`;
  const r = pareggiate.get(s.id);
  return r ? `Pareggiata il ${giornoMese(r.data)}` : null;
}

/**
 * Lo stato di una spesa come etichetta, con il suo segno (mai solo il colore): pareggiata (spunta, verde)
 * o invalidata (cerchio barrato, grigio). Il testo è quello di statoSpesa(). null se non c'è niente da dire.
 */
export function etichettaStato(s, pareggiate, { tag = 'span', classe = '', fine = '' } = {}) {
  const testo = statoSpesa(s, pareggiate);
  if (!testo) return null;
  const invalidata = Boolean(s.invalidato);
  // sullo schermo "30 nov" e «Chi deve a chi» non si spezzano a metà (il testo è sempre quello di statoSpesa)
  const unito = testo.replace(/(\d{1,2}) ([a-z]{3})\b/g, '$1 $2').replace(/«[^»]*»/g, (x) => x.replace(/ /g, ' '));
  return h(tag, { class: `stato-spesa ${invalidata ? 'neutro' : 'ok'}${classe ? ` ${classe}` : ''}` },
    icona(invalidata ? 'invalidata' : 'pareggiata'), h('span', {}, `${unito}${fine}`));
}

/** Chi ha pagato uno scontrino: una voce per persona, con quanto (lo dice finanze: mai la carta). */
export function pagantiDi(s, metodi) {
  const perChi = new Map();
  for (const p of s.pagamenti) {
    const chi = chiPagamento(p, metodi);
    perChi.set(chi, (perChi.get(chi) || 0) + cent(p.importo));
  }
  return [...perChi.entries()].map(([chi, cents]) => ({ chi, cents })).sort((a, b) => b.cents - a.cents);
}

/**
 * Una spesa in una riga, la stessa nel Riepilogo e in Scontrini: giorno, ora e totale; chi ha pagato;
 * (barra: in Scontrini) come si divide; la parte di ciascuno, lo stato nei conti tra voi, se c'è da sistemare.
 */
export function rigaSpesa(ctx, s, pareggiate, { barra = false } = {}) {
  const { regole, metodi } = ctx.dati;
  const a = analizzaScontrino(s, regole, metodi);
  const paganti = pagantiDi(s, metodi);
  const unoSolo = paganti.length === 1;
  return h('li', {},
    h('a', { href: `#/scontrino/${encodeURIComponent(s.id)}`, class: 'riga-scontrino riga-spesa' },
      h('div', { class: 'riga-testa' },
        h('span', { class: 'giorno' }, formatGiorno(s.data)),
        h('span', { class: 'ora' }, formatOra(s.data)),
        // una spesa invalidata non conta nei conti tra voi: il totale resta, smorzato
        h('span', { class: `importo${s.invalidato ? ' non-conta' : ''}` }, formatEuro(a.totale)),
        icona('avanti', 'icona chevron')),
      h('div', { class: 'paganti' }, paganti.map((x) => h('p', { class: 'pagante' },
        pallino(x.chi), h('span', { class: 'nome' }, ctx.nome(x.chi)), ' ',
        h('span', { class: 'nota' }, unoSolo ? 'ha pagato' : formatEuro(x.cents))))),
      // una spesa invalidata non si divide: niente barra né parti
      barra && !s.invalidato ? barraParti([
        { chi: 'lui', cents: a.proprio.lui, nome: ctx.nome('lui') },
        { chi: 'diviso', cents: a.diviso, nome: 'Diviso' },
        { chi: 'lei', cents: a.proprio.lei, nome: ctx.nome('lei') },
        { chi: 'nessuno', cents: a.nessuno, nome: 'Da assegnare' },
      ], { descrizione: 'Divisione' }) : null,
      h('div', { class: 'riga-piede' },
        s.invalidato ? null : h('span', {}, `Parte di ${ctx.nome('lui')} ${formatEuro(a.parte.lui)} · di ${ctx.nome('lei')} ${formatEuro(a.parte.lei)}`),
        etichettaStato(s, pareggiate),
        a.nessuno > 0 ? h('span', { class: 'segnale' }, icona('avviso'), 'da sistemare') : null)));
}

/** Un pareggio in una riga: "<chi ha dato> → <chi ha ricevuto>, lun 30 nov", con i vostri nomi (la data non si spezza). */
export function pareggioBreve(ctx, r) {
  return `${ctx.nome(r.da)} → ${ctx.nome(r.a)}, ${formatGiorno(`${r.data}T00:00`).toLowerCase().replace(/ /g, ' ')}`;
}

/** Nota di un pareggio, per ricordarsi com'è stato fatto ("in contanti", "con un bonifico"...). Vuota: si toglie. */
export function apriNotaPareggio(ctx, r) {
  apriFoglio({
    titolo: 'Nota del pareggio',
    contenuto: (chiudi) => {
      const nota = h('textarea', { id: 'pareggio-nota', class: 'campo-nota', rows: '3', maxlength: '300', value: r.nota || '' });
      return h('form', {
        class: 'modulo',
        onSubmit: (e) => {
          e.preventDefault();
          const testo = nota.value.trim();
          chiudi();
          if (testo === (r.nota || '')) return;
          ctx.modifica('notaRimborso', { id: r.id, data: r.data, nota: testo });
          messaggio(testo ? 'Nota salvata' : 'Nota tolta', 'ok');
        },
      },
      h('p', {}, `${pareggioBreve(ctx, r)}: ${formatEuro(cent(r.importo))}.`),
      h('label', { for: 'pareggio-nota' }, 'Nota'), nota,
      h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Salva')));
    },
  });
}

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

/** Le iniziali delle due persone (dai nomi, mai scritte a mano): { lui, lei }. */
export function inizialiDi(ctx) {
  return iniziali(ctx.nome('lui'), ctx.nome('lei'));
}

/** Opzioni Lui / Diviso / Lei per il controllo a scelta (brevi: le iniziali e ½, con il nome intero per chi non vede). */
export function opzioniChi(ctx, { diviso = true, brevi = false } = {}) {
  const ini = brevi ? inizialiDi(ctx) : null;
  const voci = ['lui', ...(diviso ? ['diviso'] : []), 'lei'];
  return voci.map((valore) => ({
    valore,
    testo: brevi ? (valore === 'diviso' ? '½' : ini[valore]) : ctx.nome(valore),
    aria: ctx.nome(valore),
    classe: `chi-${valore}`,
    pallino: brevi ? null : valore,
  }));
}

/** Scelta del periodo: tutto o un mese. */
export function selettorePeriodo(ctx, alCambio) {
  const mesi = mesiPresenti(ctx.dati.scontrini);
  if (mesi.length < 2 && ctx.ui.periodo === 'tutto') return null;
  const opzioni = [{ valore: 'tutto', testo: 'Tutto' }, ...mesi.map((m) => ({ valore: m, testo: formatMeseBreve(m), aria: formatMese(m) }))];
  return h('div', { class: 'periodo' }, scelta({
    opzioni, valore: ctx.ui.periodo, etichetta: 'Periodo',
    onCambia: (v) => { ctx.ui.periodo = v; alCambio ? alCambio(v) : ctx.ridisegna(); },
  }));
}

export function nomePeriodo(ctx) {
  return ctx.ui.periodo === 'tutto' ? 'in tutto' : `a ${formatMese(ctx.ui.periodo).toLowerCase()}`;
}

/** Riga "pallino Nome". */
export function etichettaChi(ctx, chi) {
  return h('span', { class: 'etichetta-chi' }, pallino(chi), h('span', {}, ctx.nome(chi)));
}

/** Stato vuoto: un segno, il titolo, due parole e un invito a fare qualcosa. */
export function vuoto(titolo, testo, azione, ic = 'scontrini') {
  return h('div', { class: 'vuoto' },
    h('span', { class: 'vuoto-segno', 'aria-hidden': 'true' }, icona(ic)),
    h('h2', {}, titolo), testo ? h('p', {}, testo) : null, azione || null);
}
