// Le modifiche ai dati, come operazioni pure: (contenuto del file, argomenti) -> nuovo contenuto.
// L'app le mette in coda, le applica subito alla copia locale e poi le riapplica
// sull'ultima versione del file su GitHub, così due telefoni non si pestano i piedi.

import { formatEuro, cent } from './util.js';
import { OPERAZIONI_LISTA, FILE_LISTA, listaVuota, messaggioLista, preparaLista } from './modifiche-lista.js';

const anno = (s) => (s.data || s.id || '').slice(0, 4) || 'senza-data';
const dellaLista = (op) => Object.hasOwn(OPERAZIONI_LISTA, op);

/** In quale file va ogni operazione. */
export function fileDi(op, args) {
  if (dellaLista(op)) return FILE_LISTA; // la lista della spesa (3.1): dati/lista.json
  switch (op) {
    case 'regola':
    case 'regolaLidl':
      return 'regole.json';
    case 'prodotto': return 'catalogo.json';
    case 'padroneMetodo':
    case 'rimborso':
    case 'notaRimborso':
    case 'togliRimborso':
      return 'pagamenti.json';
    case 'persona': return 'impostazioni.json';
    case 'aggiungiScontrino': return `scontrini-${anno(args.scontrino)}.json`;
    case 'chiRiga':
    case 'chiPagamento':
    case 'eliminaScontrino':
      return `scontrini-${args.id.slice(0, 4)}.json`;
    default: throw new Error(`operazione sconosciuta: ${op}`);
  }
}

/** Contenuto di un file che ancora non esiste. */
export function fileVuoto(nome) {
  if (nome === FILE_LISTA) return listaVuota();
  if (nome.startsWith('scontrini-')) return { versione: 1, scontrini: [] };
  if (nome === 'regole.json') return { versione: 1, regole: {} };
  if (nome === 'catalogo.json') return { versione: 1, categorie: [], prodotti: {} };
  if (nome === 'pagamenti.json') return { versione: 1, metodi: {} };
  if (nome === 'impostazioni.json') return { versione: 1, persone: { lui: { nome: 'Lui' }, lei: { nome: 'Lei' } } };
  return {};
}

function ordinaOggetto(o) {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
}

function trovaScontrino(d, id) {
  const s = d.scontrini.find((x) => x.id === id);
  if (!s) throw new Error('scontrino non trovato');
  return s;
}

const OPERAZIONI = {
  /** Regola di un prodotto: chi = lui | lei | diviso | null (toglie la regola). */
  regola(d, { nome, chi }) {
    const regole = { ...d.regole };
    if (chi) regole[nome] = chi; else delete regole[nome];
    return { ...d, regole: ordinaOggetto(regole) };
  },
  /**
   * Di chi è un prodotto del sito Lidl non ancora comprato: vale quando comparirà in uno scontrino.
   * chi = lui | lei | diviso | null (toglie la scelta). Si tiene il nome per riconoscerlo anche dopo l'offerta.
   */
  regolaLidl(d, { id, nome, marca = null, chi }) {
    const lidl = { ...(d.lidl || {}) };
    if (chi) lidl[String(id)] = { chi, nome, ...(marca ? { marca } : {}) }; else delete lidl[String(id)];
    return { ...d, lidl: ordinaOggetto(lidl) };
  },
  /** Nome leggibile e categoria di un prodotto. */
  prodotto(d, { nome, info }) {
    const prodotti = { ...d.prodotti, [nome]: { ...(d.prodotti?.[nome] || {}), ...info } };
    const categorie = [...(d.categorie || [])];
    if (info.categoria && !categorie.includes(info.categoria)) categorie.push(info.categoria);
    return { ...d, categorie, prodotti: ordinaOggetto(prodotti) };
  },
  /** Di chi è un metodo di pagamento. */
  padroneMetodo(d, { metodo, chi, nome }) {
    const vecchio = d.metodi?.[metodo] || {};
    const nuovo = { ...vecchio, nome: vecchio.nome || nome || metodo, chi: chi || null };
    return { ...d, metodi: { ...d.metodi, [metodo]: nuovo } };
  },
  /**
   * Pareggio: soldi dati dall'uno all'altra (o conti pareggiati in altro modo).
   * { id, data, da, a, importo (euro), nota?, chiude: [id delle spese aperte quando lo si segna], resto (euro: > 0 lei
   * deve ancora a lui, < 0 il contrario) }. Le spese chiuse non contano più nel saldo (vedi saldoComplessivo).
   */
  rimborso(d, { rimborso }) {
    const rimborsi = d.rimborsi || [];
    if (rimborsi.some((x) => x.id === rimborso.id)) return d;
    return { ...d, rimborsi: [...rimborsi, rimborso].sort((a, b) => a.data.localeCompare(b.data)) };
  },
  /** Nota di un pareggio ("in contanti", "con un bonifico"...); vuota la toglie. Se il pareggio non c'è più, non cambia niente. */
  notaRimborso(d, { id, nota }) {
    const testo = String(nota || '').trim();
    return {
      ...d,
      rimborsi: (d.rimborsi || []).map((x) => {
        if (x.id !== id) return x;
        const { nota: _vecchia, ...resto } = x;
        return testo ? { ...resto, nota: testo } : resto;
      }),
    };
  },
  togliRimborso(d, { id }) {
    return { ...d, rimborsi: (d.rimborsi || []).filter((x) => x.id !== id) };
  },
  /** Nome di una persona. */
  persona(d, { chiave, nome }) {
    return { ...d, persone: { ...d.persone, [chiave]: { ...(d.persone?.[chiave] || {}), nome } } };
  },
  /** Nuovo scontrino (se c'è già con lo stesso id non lo duplica). */
  aggiungiScontrino(d, { scontrino }) {
    if (d.scontrini.some((s) => s.id === scontrino.id)) return d;
    const scontrini = [...d.scontrini, scontrino].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
    return { ...d, scontrini };
  },
  eliminaScontrino(d, { id }) {
    return { ...d, scontrini: d.scontrini.filter((s) => s.id !== id) };
  },
  /** Di chi è una riga solo in questo scontrino (chi null: torna alla regola del prodotto). */
  chiRiga(d, { id, riga, chi }) {
    const s = structuredClone(trovaScontrino(d, id));
    const a = s.articoli.find((x) => x.riga === riga);
    if (!a) throw new Error('riga non trovata');
    if (chi) a.chi = chi; else delete a.chi;
    return { ...d, scontrini: d.scontrini.map((x) => (x.id === id ? s : x)) };
  },
  /** Chi ha pagato un pagamento di questo scontrino (chi null: torna al padrone del metodo). */
  chiPagamento(d, { id, indice, chi }) {
    const s = structuredClone(trovaScontrino(d, id));
    const p = s.pagamenti[indice];
    if (!p) throw new Error('pagamento non trovato');
    if (chi) p.chi = chi; else delete p.chi;
    return { ...d, scontrini: d.scontrini.map((x) => (x.id === id ? s : x)) };
  },
};

export function applica(contenuto, op, args) {
  const f = Object.hasOwn(OPERAZIONI, op) ? OPERAZIONI[op] : dellaLista(op) ? OPERAZIONI_LISTA[op] : null;
  if (!f) throw new Error(`operazione sconosciuta: ${op}`);
  return f(contenuto, args);
}

/**
 * Questa versione dell'app sa fare l'operazione? Una versione più nuova può averne lasciate in coda di sconosciute (un
 * ritorno indietro, dalla 3.2 alla 3.1): l'archivio le tiene in coda per lei e le salta, senza fermarsi.
 */
export function conosciuta(op) {
  return Object.hasOwn(OPERAZIONI, op) || dellaLista(op);
}

/**
 * Un'operazione prima di andare in coda: per quelle della lista l'istante viene dopo tutto quello che il telefono vede
 * adesso (modifiche-lista.js → preparaLista, l'orologio logico ibrido). leggi(nome): il file come lo vede il telefono.
 */
export function prepara(op, args, leggi) {
  return dellaLista(op) ? preparaLista(leggi(FILE_LISTA), op, args) : args;
}

const NOMI_BASE = { lui: 'Lui', lei: 'Lei', diviso: 'diviso' };

/** Messaggio del commit, in italiano, per una o più operazioni sullo stesso file. */
export function messaggio(ops, chiScrive, nomi = {}) {
  const NOMI_CHI = { ...NOMI_BASE, ...nomi };
  const parti = ops.map(({ op, args }) => {
    switch (op) {
      case 'regola': return `${args.nome} → ${NOMI_CHI[args.chi] || 'da assegnare'}`;
      case 'regolaLidl': return `${args.nome} (Lidl) → ${NOMI_CHI[args.chi] || 'nessuno'}`;
      case 'prodotto': return `${args.nome}: ${[args.info.nome, args.info.categoria].filter(Boolean).join(', ')}`;
      case 'padroneMetodo': return `${args.nome || args.metodo} → ${NOMI_CHI[args.chi] || 'non so'}`;
      case 'persona': return `nome: ${args.nome}`;
      case 'rimborso': return `rimborso di ${formatEuro(cent(args.rimborso.importo))} (${NOMI_CHI[args.rimborso.da]} → ${NOMI_CHI[args.rimborso.a]})`;
      case 'notaRimborso': {
        const del = args.data ? `del ${args.data.split('-').reverse().slice(0, 2).join('/')}` : args.id;
        return String(args.nota || '').trim() ? `nota del pareggio ${del}: ${String(args.nota).trim()}` : `tolta la nota del pareggio ${del}`;
      }
      case 'togliRimborso': return `tolto il rimborso ${args.id}`;
      case 'aggiungiScontrino': return `scontrino del ${args.scontrino.data.slice(0, 10).split('-').reverse().join('/')} (${formatEuro(cent(args.scontrino.totale))})`;
      case 'eliminaScontrino': return `tolto lo scontrino ${args.id}`;
      case 'chiRiga': return `riga ${args.riga} di ${args.id} → ${NOMI_CHI[args.chi] || 'regola'}`;
      case 'chiPagamento': return `pagamento ${args.indice + 1} di ${args.id} → ${NOMI_CHI[args.chi] || 'metodo'}`;
      default: return messaggioLista(op, args, NOMI_CHI) || op;
    }
  });
  const testa = parti.length === 1 ? parti[0] : `${parti.length} modifiche: ${parti.slice(0, 3).join('; ')}${parti.length > 3 ? '…' : ''}`;
  return chiScrive ? `${testa} (da ${chiScrive})` : testa;
}
