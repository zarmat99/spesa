// Pezzi in comune tra le pagine.

import { h, scelta, pallino, apriFoglio, messaggio } from '../dom.js';
import { nomeLeggibile, mesiPresenti, indovinaCategoria } from '../modello.js';
import { formatMese, formatMeseBreve, formatEuro, formatGiorno, cent } from '../util.js';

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

/** Un pareggio in una riga: "<chi ha dato> → <chi ha ricevuto>, lun 30 nov", con i vostri nomi. */
export function pareggioBreve(ctx, r) {
  return `${ctx.nome(r.da)} → ${ctx.nome(r.a)}, ${formatGiorno(`${r.data}T00:00`).toLowerCase()}`;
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

/** Opzioni Lui / Diviso / Lei per il controllo a scelta. */
export function opzioniChi(ctx, { diviso = true, brevi = false } = {}) {
  // iniziali; se coincidono ("Lui"/"Lei") servono due lettere
  const uguali = ctx.nome('lui').slice(0, 1).toUpperCase() === ctx.nome('lei').slice(0, 1).toUpperCase();
  const iniziale = (chi) => {
    const n = ctx.nome(chi);
    return uguali ? n.slice(0, 1).toUpperCase() + n.slice(1, 2) : n.slice(0, 1).toUpperCase();
  };
  const voci = [{ valore: 'lui' }, ...(diviso ? [{ valore: 'diviso' }] : []), { valore: 'lei' }];
  return voci.map(({ valore }) => ({
    valore,
    testo: brevi ? (valore === 'diviso' ? '½' : iniziale(valore)) : ctx.nome(valore),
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

/** Stato vuoto con un invito a fare qualcosa. */
export function vuoto(titolo, testo, azione) {
  return h('div', { class: 'vuoto' }, h('h2', {}, titolo), testo ? h('p', {}, testo) : null, azione || null);
}
