// Prodotti Lidl (dati/offerte-lidl.json, preso ogni 3 ore dal sito pubblico lidl.it):
// quando sono in negozio, quanto costano, quali sono quelli che comprate già.
// Niente DOM: le stesse funzioni le usano i collaudi con Node.

import { normalizza } from './util.js';

export const REPARTI = { spesa: 'Spesa', casa: 'Non alimentari' };

const ROMA = 'Europe/Rome';
const GIORNO_BREVE = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: ROMA });
const GIORNO_LUNGO = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ROMA });
const ORA = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: ROMA });
const GIORNO_CHIAVE = new Intl.DateTimeFormat('sv-SE', { timeZone: ROMA });

/** "mer 2 dic" */
export function giornoBreve(iso) {
  return GIORNO_BREVE.format(new Date(iso)).replace(/\./g, '');
}

/** "Giovedì 3 dicembre" */
export function giornoLungo(iso) {
  const s = GIORNO_LUNGO.format(new Date(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "oggi alle 14:03" | "ieri alle 21:23" | "lun 30 nov alle 9:23" */
export function quandoAggiornato(iso, ora = new Date()) {
  if (!iso) return '';
  const d = new Date(iso);
  const giorno = GIORNO_CHIAVE.format(d);
  const oggi = GIORNO_CHIAVE.format(ora);
  const ieri = GIORNO_CHIAVE.format(new Date(ora.getTime() - 86400000));
  const quale = giorno === oggi ? 'oggi' : giorno === ieri ? 'ieri' : giornoBreve(iso);
  return `${quale} alle ${ORA.format(d)}`;
}

/** 'adesso' (in negozio ora), 'presto' (comincia più avanti), 'fisso' (sempre in negozio), 'finito'. */
export function stato(p, ora = new Date()) {
  const t = ora.getTime();
  const dal = p.dal ? Date.parse(p.dal) : null;
  const al = p.al ? Date.parse(p.al) : null;
  if (al != null && al < t) return 'finito';
  if (dal != null && dal > t) return 'presto';
  if (dal == null && al == null) return 'fisso';
  return 'adesso';
}

/** "Fino a mer 2 dic" | "Da gio 3 dic a dom 6 dic" | "Sempre in negozio" */
export function quando(p, ora = new Date()) {
  switch (stato(p, ora)) {
    case 'presto': return p.al ? `Da ${giornoBreve(p.dal)} a ${giornoBreve(p.al)}` : `Da ${giornoBreve(p.dal)}`;
    case 'adesso': return p.al ? `Fino a ${giornoBreve(p.al)}` : 'In negozio';
    case 'fisso': return 'Sempre in negozio';
    default: return 'Finita';
  }
}

/** Lo sconto più alto tra prezzo normale e prezzo con Lidl Plus (0 se nessuno). */
export function sconto(p) {
  return Math.max(p.prezzo?.sconto || 0, p.lidlPlus?.sconto || 0);
}

/** Il prezzo in evidenza: quello per tutti, oppure quello con Lidl Plus se è l'unico. */
export function prezzoPrincipale(p) {
  return p.prezzo || p.lidlPlus || null;
}

// ---------- ricerca e filtri ----------

const testoRicerca = new WeakMap();
function pagliaio(p) {
  let t = testoRicerca.get(p);
  if (!t) {
    t = ` ${normalizza(`${p.marca || ''} ${p.nome} ${p.categoria}`)} `;
    testoRicerca.set(p, t);
  }
  return t;
}

/** Tutte le parole cercate devono comparire (nome, marca o categoria; maiuscole e accenti non contano). */
export function corrisponde(p, cerca) {
  const parole = normalizza(cerca || '').split(' ').filter(Boolean);
  if (!parole.length) return true;
  const t = pagliaio(p);
  return parole.every((w) => t.includes(` ${w}`));
}

/**
 * Prodotti visibili con i filtri: reparto ('spesa' | 'casa' | 'tutti'), categoria ('' = tutte),
 * cerca (testo), soloSconti. Le offerte finite non si vedono mai.
 */
export function filtra(prodotti, { reparto = 'tutti', categoria = '', cerca = '', soloSconti = false } = {}, ora = new Date()) {
  return prodotti.filter((p) => stato(p, ora) !== 'finito'
    && (reparto === 'tutti' || p.reparto === reparto)
    && (!categoria || p.categoria === categoria)
    && (!soloSconti || sconto(p) > 0)
    && corrisponde(p, cerca));
}

/** Categorie di un reparto con quanti prodotti visibili hanno, nell'ordine del sito. */
export function categorie(prodotti, reparto = 'tutti', ora = new Date()) {
  const conta = new Map();
  for (const p of prodotti) {
    if (stato(p, ora) === 'finito' || (reparto !== 'tutti' && p.reparto !== reparto)) continue;
    conta.set(p.categoria, (conta.get(p.categoria) || 0) + 1);
  }
  return [...conta].map(([nome, n]) => ({ nome, n }));
}

const perSconto = (a, b) => sconto(b) - sconto(a)
  || (prezzoPrincipale(a) ? 0 : 1) - (prezzoPrincipale(b) ? 0 : 1)
  || a.nome.localeCompare(b.nome, 'it');

/**
 * Gruppi come nel volantino: in negozio adesso, poi da quando cominciano, poi l'assortimento fisso.
 * Dentro ogni gruppo prima gli sconti più alti.
 */
export function gruppi(prodotti, ora = new Date()) {
  const adesso = [], fissi = [];
  const presto = new Map();
  for (const p of prodotti) {
    const s = stato(p, ora);
    if (s === 'adesso') adesso.push(p);
    else if (s === 'fisso') fissi.push(p);
    else if (s === 'presto') {
      const giorno = GIORNO_CHIAVE.format(new Date(p.dal));
      if (!presto.has(giorno)) presto.set(giorno, { dal: p.dal, prodotti: [] });
      presto.get(giorno).prodotti.push(p);
    }
  }
  const out = [];
  if (adesso.length) out.push({ chiave: 'adesso', titolo: 'In negozio adesso', prodotti: adesso.sort(perSconto) });
  for (const [giorno, g] of [...presto].sort(([a], [b]) => a.localeCompare(b))) {
    out.push({ chiave: `dal-${giorno}`, titolo: `Da ${giornoLungo(g.dal).replace(/^./, (c) => c.toLowerCase())}`, prodotti: g.prodotti.sort(perSconto) });
  }
  if (fissi.length) out.push({ chiave: 'fisso', titolo: 'Sempre in negozio', prodotti: fissi.sort(perSconto) });
  return out;
}

// ---------- "lo comprate": i prodotti degli scontrini che sono anche sul sito Lidl ----------

const VUOTE = new Set('di del della dello dei degli delle al alla allo alle ai agli con e ed in da per a il lo la i gli le un una uno su sul sulla senza tipo gusto'.split(' '));
// parole che non cambiano il prodotto: certificazioni, formati, confezioni
const FACOLTATIVE = new Set(('igp dop docg doc igt bio msc xxl classico classica classiche classici fresco fresca freschi fresche '
  + 'italiano italiana italiani italiane mini maxi grande piccolo extra light zero confezione vassoio lattina bottiglia '
  + 'pezzi pezzo surgelato surgelata surgelati surgelate').split(' '));

const radice = (w) => (w.length >= 4 ? w.replace(/[aeiou]$/, '') : w);

/** Parole che contano di un nome: minuscole, senza accenti, senza quantità né parentesi, al singolare grezzo. */
export function paroleChiave(nome) {
  return String(nome || '')
    .split(',')[0]
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !VUOTE.has(w) && !FACOLTATIVE.has(w) && !/^\d+[a-z]*$/.test(w))
    .map(radice);
}

/**
 * Abbina ai prodotti Lidl quelli che comprate (nostri: [{ chiave, nome, volte, chi }]).
 * Regola: la prima parola (il "che cos'è") deve essere la stessa; poi
 *  - forte: tutte le parole del vostro prodotto stanno nel nome Lidl ("Rucola" ~ "Rucola Bio");
 *  - simile: almeno due terzi ("Riso basmati pronto" ~ "Riso Basmati").
 * Restituisce Map(id Lidl -> { chiave, nome, chi, volte, forte }).
 */
export function abbinaNostri(prodotti, nostri) {
  const vostri = nostri.map((n) => ({ ...n, parole: paroleChiave(n.nome) })).filter((n) => n.parole.length);
  const out = new Map();
  for (const p of prodotti) {
    const titolo = paroleChiave(p.nome);
    const tutte = new Set(paroleChiave(`${p.marca || ''} ${p.nome}`));
    const prima = paroleChiave(`${p.marca || ''} ${p.nome}`)[0];
    let migliore = null;
    for (const n of vostri) {
      if (n.parole[0] !== titolo[0] && n.parole[0] !== prima) continue;
      const comuni = n.parole.filter((w) => tutte.has(w)).length;
      const quota = comuni / n.parole.length;
      const forte = quota === 1;
      if (!forte && (quota < 0.6 || n.parole.length < 3)) continue;
      const candidato = { chiave: n.chiave, nome: n.nome, chi: n.chi || null, volte: n.volte || 0, forte };
      if (!migliore || (forte && !migliore.forte) || (forte === migliore.forte && candidato.volte > migliore.volte)) migliore = candidato;
    }
    if (migliore) out.set(p.id, migliore);
  }
  return out;
}
