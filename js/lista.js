// La lista della spesa (Spesa 3.1): la logica, senza DOM. La usano la pagina Lista, Prodotti, il nuovo scontrino e le prove.
// I dati stanno in dati/lista.json; le operazioni che lo cambiano sono in modifiche-lista.js.
// Qui: di chi è una voce e quanto costa il giorno della spesa, le offerte di quel giorno, l'ordine del negozio,
// le abitudini (ogni quanto prendete una cosa) e i suggerimenti, l'abbinamento con uno scontrino appena aggiunto.

import { ORDINE_CATEGORIE, abbinaNostri, sconto as scontoLidl, giornoBreve } from './offerte.js';
import { nomeLeggibile, indovinaCategoria } from './modello.js';
import { cent } from './util.js';
import { chiaveVoce, istante } from './modifiche-lista.js';

// istante(adesso, ...istanti visti): l'istante di un'operazione sulla lista, sempre dopo quello che il telefono ha visto
// (orologio logico ibrido). Lo applica l'archivio a ogni operazione della lista quando va in coda (modifiche.prepara):
// vale per tutte le pagine, anche quelle che verranno, senza che ognuna lo debba ricordare.
export { chiaveVoce, istante };

// ---------- giorni (ora italiana) ----------

const GIORNO_ROMA = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' });

/** Il giorno (AAAA-MM-GG, ora italiana) di un istante (Date o ISO). Le date degli scontrini sono già locali: si tagliano. */
export function giornoDi(x) {
  return GIORNO_ROMA.format(x instanceof Date ? x : new Date(x));
}

/** Come giornoDi, per i dati scritti da un altro telefono o a mano: null se non è una data che si legge. */
export function giornoSicuro(x) {
  const d = x instanceof Date ? x : typeof x === 'string' && x ? new Date(x) : null;
  return d && !Number.isNaN(d.getTime()) ? GIORNO_ROMA.format(d) : null;
}

/** AAAA-MM-GG + n giorni. */
export function piuGiorni(giorno, n) {
  const [a, m, g] = giorno.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, g + n, 12)).toISOString().slice(0, 10);
}

/** Giorni da a a b (AAAA-MM-GG). */
export function giorniTra(a, b) {
  const t = (x) => { const [y, m, g] = x.split('-').map(Number); return Date.UTC(y, m - 1, g); };
  return Math.round((t(b) - t(a)) / 864e5);
}

const SETTIMANA = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const giornoSettimana = (giorno) => { const [a, m, g] = giorno.split('-').map(Number); return new Date(Date.UTC(a, m - 1, g, 12)).getUTCDay(); };

/** «oggi», «domani», «sabato» (entro 6 giorni), altrimenti «sabato 12 dicembre». */
export function nomeGiorno(giorno, oggi) {
  const n = giorniTra(oggi, giorno);
  if (n === 0) return 'oggi';
  if (n === 1) return 'domani';
  if (n > 1 && n < 7) return SETTIMANA[giornoSettimana(giorno)];
  const [, m, g] = giorno.split('-').map(Number);
  return `${SETTIMANA[giornoSettimana(giorno)]} ${g} ${MESI[m - 1]}`;
}

/** «Sabato 5 dicembre» */
export function giornoLungo(giorno) {
  const [, m, g] = giorno.split('-').map(Number);
  const s = `${SETTIMANA[giornoSettimana(giorno)]} ${g} ${MESI[m - 1]}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Il giorno a cui si guarda: quello della prossima spesa se è oggi o dopo, altrimenti oggi. */
export function giornoDellaSpesa(lista, oggi) {
  return lista?.quando && lista.quando >= oggi ? lista.quando : oggi;
}

// ---------- voci e prodotti ----------

/** La chiave di una riga di Prodotti (offerte.righeProdotti): la stessa delle voci aggiunte da lì. */
export function chiaveRiga(r) {
  return r.legame.tipo === 'regola' ? `n:${r.legame.nome}` : `l:${r.legame.id}`;
}

/** Righe di Prodotti per chiave: n:<nome sullo scontrino> e l:<id Lidl> (anche per i prodotti Lidl che sono già vostri). */
export function indiceRighe(righe) {
  const m = new Map();
  for (const r of righe) {
    m.set(chiaveRiga(r), r);
    if (r.lidl && !m.has(`l:${r.lidl.id}`)) m.set(`l:${r.lidl.id}`, r);
  }
  return m;
}

/** La riga di Prodotti di una voce (null per una voce scritta a mano o un prodotto che non c'è più). */
export function rigaDi(v, indice) {
  return v.prodotto ? indice.get(chiaveVoce(v)) || null : null;
}

/** Le voci ancora da prendere, per chiave (n:, l:, t:): per sapere se un prodotto è già in lista. */
export function vociPerChiave(voci) {
  const m = new Map();
  for (const v of voci) if (!v.presa) m.set(chiaveVoce(v), v);
  return m;
}

/**
 * Per togliere apposta una voce («Togli dalla lista»): i suoi id come li conosce adesso il telefono, il suo e quelli delle
 * aggiunte unite (alias), anche se sono arrivati dopo che la pagina si è aperta. voci: la lista di adesso.
 * «Annulla» dopo un'aggiunta invece toglie solo l'id di quell'aggiunta (vedi togliVoce in modifiche-lista.js).
 */
export function idsDellaVoce(v, voci = []) {
  const ids = new Set([v.id, ...(Array.isArray(v.alias) ? v.alias : [])]);
  const ora = (Array.isArray(voci) ? voci : []).find((x) => x && (ids.has(x.id) || (Array.isArray(x.alias) && x.alias.some((a) => ids.has(a)))));
  if (ora) for (const x of [ora.id, ...(Array.isArray(ora.alias) ? ora.alias : [])]) ids.add(x);
  return [...ids];
}

/** La voce aperta di una riga di Prodotti (cercata con la sua chiave e con l'id Lidl). */
export function voceDellaRiga(r, perChiave) {
  return perChiave.get(chiaveRiga(r)) || (r.lidl ? perChiave.get(`l:${r.lidl.id}`) : null) || null;
}

const maiuscola = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Una voce nuova da una riga di Prodotti o da un testo scritto a mano.
 * Il nome è quello vostro (dagli scontrini) se c'è, altrimenti quello del sito.
 */
export function nuovaVoce({ id, riga = null, testo = '', quantita = 1, da = null, il, chi = null, categoria = null, catalogo = {} }) {
  if (riga) {
    const nome = riga.nostro ? riga.nostro.nome : riga.lidl.nome;
    const prodotto = riga.legame.tipo === 'regola'
      ? { tipo: 'nostro', chiave: riga.legame.nome }
      : { tipo: 'lidl', id: riga.legame.id, nome: riga.legame.nome, ...(riga.legame.marca ? { marca: riga.legame.marca } : {}) };
    return { id, nome, prodotto, categoria: riga.categoria || 'Altro', quantita, aggiunta: { da, il } };
  }
  const nome = maiuscola(String(testo).trim().replace(/\s+/g, ' ')).slice(0, 80);
  return {
    id, nome, prodotto: null, categoria: categoria || indovinaCategoria(nome, catalogo), quantita,
    ...(chi ? { chi } : {}), aggiunta: { da, il },
  };
}

/** Di chi è una voce: per un prodotto la regola (o la scelta fatta sul prodotto Lidl), per una voce scritta a mano la sua. */
export function chiDi(v, riga, { regole = {}, regoleLidl = {} } = {}) {
  if (!v.prodotto) return v.chi || null;
  if (riga) return riga.chi || null;
  if (v.prodotto.tipo === 'nostro') return regole[v.prodotto.chiave] || null;
  return regoleLidl[String(v.prodotto.id)]?.chi || null;
}

// ---------- offerte e prezzi nel giorno della spesa ----------

/**
 * Un'offerta del sito nel giorno della spesa (AAAA-MM-GG): { stato: 'valida' | 'finita' | 'futura', dal, al, sconto }.
 * finita: finisce prima di quel giorno; futura: comincia dopo. null se non è un'offerta.
 */
export function offertaNelGiorno(p, giorno) {
  if (!p || p.fuori) return null;
  const sconto = scontoLidl(p);
  if (!(sconto > 0)) return null;
  const dal = p.dal ? giornoDi(p.dal) : null;
  const al = p.al ? giornoDi(p.al) : null;
  const stato = al && al < giorno ? 'finita' : dal && dal > giorno ? 'futura' : 'valida';
  return { stato, dal, al, sconto };
}

/**
 * Cosa dire di un'offerta rispetto al giorno della spesa: «−20% sabato», «L'offerta finisce mer 2 dic: sabato non vale più»,
 * «L'offerta comincia gio 3 dic: domani non vale ancora». null se non è un'offerta.
 */
export function fraseOfferta(o, giorno, oggi) {
  if (!o) return null;
  const quale = nomeGiorno(giorno, oggi);
  if (o.stato === 'finita') return `L'offerta finisce ${giornoBreve(`${o.al}T12:00:00`)}: ${quale} non vale più`;
  if (o.stato === 'futura') return `L'offerta comincia ${giornoBreve(`${o.dal}T12:00:00`)}: ${quale} non vale ancora`;
  return `−${o.sconto}% ${quale}`;
}

/**
 * Il prezzo (centesimi, per pezzo) di un prodotto del sito nel giorno della spesa: con l'offerta se vale quel giorno
 * (quello con Lidl Plus, che usate, se è più basso), altrimenti il prezzo di prima se il sito lo dice.
 */
export function prezzoNelGiorno(p, giorno) {
  if (!p) return null;
  const prezzi = [p.prezzo, p.lidlPlus].filter((x) => x && x.euro != null);
  if (!prezzi.length) return null;
  if (p.fuori) return cent(prezzi[0].prima || prezzi[0].euro);
  const migliore = prezzi.sort((a, b) => a.euro - b.euro)[0];
  const o = offertaNelGiorno(p, giorno);
  if (!o || o.stato === 'valida') return cent(migliore.euro);
  const prima = prezzi.map((x) => x.prima).find(Boolean);
  return cent(prima || migliore.euro);
}

/** Dagli scontrini, per ogni prodotto il prezzo dell'ultima volta: per pezzo, oppure per volta se si compra a peso. */
export function prezziDagliScontrini(scontrini) {
  const m = new Map();
  for (const s of [...scontrini].sort((a, b) => a.data.localeCompare(b.data))) {
    for (const a of s.articoli) {
      const netto = cent(a.netto);
      m.set(a.nome, { cents: a.unita === 'kg' ? netto : Math.round(netto / Math.max(1, a.quantita)), aPeso: a.unita === 'kg', giorno: s.data.slice(0, 10) });
    }
  }
  return m;
}

/**
 * Quanto costa una voce, circa: { cents (per la quantità), unitario, fonte: 'offerta' | 'scontrino' | 'sito' | null, aPeso }.
 * Un'offerta del sito che vale quel giorno; altrimenti quello che avete pagato l'ultima volta (il vostro prodotto, la vostra
 * confezione); altrimenti il prezzo del sito. Una voce scritta a mano non ha prezzo.
 */
export function stimaVoce(v, riga, prezzi, giorno) {
  const q = Math.max(1, v.quantita || 1);
  const p = riga?.lidl || null;
  const o = p ? offertaNelGiorno(p, giorno) : null;
  if (p && o?.stato === 'valida') {
    const u = prezzoNelGiorno(p, giorno);
    if (u != null) return { cents: u * q, unitario: u, fonte: 'offerta', aPeso: false };
  }
  const chiave = v.prodotto?.tipo === 'nostro' ? v.prodotto.chiave : riga?.nostro?.chiave;
  const x = chiave ? prezzi.get(chiave) : null;
  if (x) return { cents: x.cents * q, unitario: x.cents, fonte: 'scontrino', aPeso: x.aPeso };
  const u = p ? prezzoNelGiorno(p, giorno) : null;
  if (u != null) return { cents: u * q, unitario: u, fonte: 'sito', aPeso: false };
  return { cents: null, unitario: null, fonte: null, aPeso: false };
}

/**
 * La stima di un gruppo di voci: totale e parte di ciascuno (quello che è solo suo più metà del diviso), quanto è ancora
 * da assegnare, quante voci non hanno un prezzo. perVoce: Map(id -> { cents, unitario, fonte, chi, riga, offerta }).
 */
export function stimaLista(voci, { indice, prezzi, giorno, regole = {}, regoleLidl = {} }) {
  const t = { totale: 0, lui: 0, lei: 0, nessuno: 0, senzaPrezzo: 0, voci: 0, perVoce: new Map() };
  for (const v of voci) {
    const riga = rigaDi(v, indice);
    const chi = chiDi(v, riga, { regole, regoleLidl });
    const s = stimaVoce(v, riga, prezzi, giorno);
    t.perVoce.set(v.id, { ...s, chi, riga, offerta: riga?.lidl ? offertaNelGiorno(riga.lidl, giorno) : null });
    t.voci += 1;
    if (s.cents == null) { t.senzaPrezzo += 1; continue; }
    t.totale += s.cents;
    if (chi === 'lui' || chi === 'lei') t[chi] += s.cents;
    else if (chi === 'diviso') { t.lui += s.cents / 2; t.lei += s.cents / 2; }
    else t.nessuno += s.cents;
  }
  t.lui = Math.round(t.lui);
  t.lei = Math.round(t.lei);
  return t;
}

// ---------- l'ordine del negozio ----------

const posto = (c) => { const i = ORDINE_CATEGORIE.indexOf(c); return i < 0 ? ORDINE_CATEGORIE.length - 1 : i; };

/** Le voci per reparto, nell'ordine di un supermercato (ORDINE_CATEGORIE); dentro il reparto per nome. */
export function perReparto(voci) {
  const m = new Map();
  for (const v of voci) {
    const c = v.categoria || 'Altro';
    if (!m.has(c)) m.set(c, []);
    m.get(c).push(v);
  }
  return [...m]
    .sort(([a], [b]) => posto(a) - posto(b) || a.localeCompare(b, 'it'))
    .map(([categoria, vv]) => ({ categoria, voci: vv.sort((a, b) => a.nome.localeCompare(b.nome, 'it')) }));
}

// ---------- abitudini e suggerimenti ----------

const mediana = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

/**
 * Le abitudini dagli scontrini (anche quelli invalidati: sono spese vere).
 * passo: ogni quanti giorni fate la spesa (mediana delle ultime 12 distanze, tra 3 e 14; 7 se non si sa).
 * prodotti: Map(nome sullo scontrino -> { chiave, volte, ultima, intervallo (giorni, solo con almeno 3 acquisti), quantita (di solito) }).
 * spese: i giorni di spesa, dal più vecchio.
 */
export function abitudini(scontrini) {
  const spese = [...new Set(scontrini.map((s) => s.data.slice(0, 10)))].sort();
  const salti = spese.slice(1).map((g, i) => giorniTra(spese[i], g)).filter((x) => x > 0);
  const passo = Math.min(14, Math.max(3, Math.round(mediana(salti.slice(-12)) || 7)));
  const perProdotto = new Map();
  for (const s of scontrini) {
    const g = s.data.slice(0, 10);
    for (const a of s.articoli) {
      if (!perProdotto.has(a.nome)) perProdotto.set(a.nome, new Map());
      const giorni = perProdotto.get(a.nome);
      giorni.set(g, (giorni.get(g) || 0) + (a.unita === 'kg' ? 1 : a.quantita));
    }
  }
  const prodotti = new Map();
  for (const [chiave, giorni] of perProdotto) {
    const date = [...giorni.keys()].sort();
    const distanze = date.slice(1).map((g, i) => giorniTra(date[i], g));
    prodotti.set(chiave, {
      chiave,
      volte: date.length,
      ultima: date.at(-1),
      date,
      intervallo: date.length >= 3 ? Math.max(3, Math.round(mediana(distanze))) : null,
      quantita: Math.max(1, Math.round(mediana([...giorni.values()]))),
    });
  }
  return { passo, spese, prodotti };
}

/** «ogni settimana», «ogni 2 settimane», «ogni 10 giorni» */
export function ogniQuanto(giorni) {
  if (giorni % 7 === 0) return giorni === 7 ? 'ogni settimana' : `ogni ${giorni / 7} settimane`;
  if (giorni >= 12 && Math.abs(giorni - Math.round(giorni / 7) * 7) <= 1) return `ogni ${Math.round(giorni / 7)} settimane`;
  return `ogni ${giorni} giorni`;
}

/**
 * Suggerimenti per la prossima spesa (giorno: AAAA-MM-GG), senza quello che è già in lista e quello rimandato.
 * - 'ora': lo prendete di solito ogni N giorni (almeno 3 acquisti) e finirebbe prima della spesa dopo questa:
 *   ultima + intervallo <= giorno + passo; troppo in ritardo (più di 3 intervalli) vuol dire che non lo prendete più;
 * - 'soliti': c'è in almeno metà delle ultime 8 spese (almeno 3 volte);
 * - 'offerta': un vostro prodotto (o uno del sito a cui avete già dato una persona) in offerta quel giorno.
 * Ogni prodotto una volta sola, con il motivo più forte; se è anche in offerta, lo si dice. Ordine: ora, soliti, offerta.
 */
export function suggerimenti({ scontrini, indice, voci = [], rimandati = {}, giorno, oggi = giorno }) {
  const ab = abitudini(scontrini);
  const inLista = new Set(voci.map((v) => chiaveVoce(v)));
  const fermo = (k) => rimandati[k] && rimandati[k] >= oggi && giorno <= rimandati[k];
  const visti = new Set();
  const out = [];
  const conRiga = (chiave) => indice.get(`n:${chiave}`) || null;
  const offertaDi = (r) => (r?.lidl ? offertaNelGiorno(r.lidl, giorno) : null);

  const ultime = new Set(ab.spese.slice(-8));
  const quanteUltime = ultime.size;
  for (const p of ab.prodotti.values()) {
    const k = `n:${p.chiave}`;
    if (inLista.has(k) || fermo(k)) continue;
    const r = conRiga(p.chiave);
    if (!r) continue;
    if (p.intervallo) {
      const prossima = piuGiorni(p.ultima, p.intervallo);
      const ritardo = giorniTra(prossima, giorno);
      if (prossima <= piuGiorni(giorno, ab.passo) && ritardo <= 3 * p.intervallo) {
        const o = offertaDi(r);
        out.push({ tipo: 'ora', chiave: k, riga: r, nome: r.nostro?.nome || p.chiave, quantita: p.quantita, intervallo: p.intervallo, ultima: p.ultima, prossima, offerta: o?.stato === 'valida' ? o : null, peso: -ritardo });
        visti.add(k);
        continue;
      }
    }
    const recenti = p.date.filter((g) => ultime.has(g)).length;
    if (quanteUltime >= 3 && recenti >= 3 && recenti / quanteUltime >= 0.5) {
      const o = offertaDi(r);
      out.push({ tipo: 'soliti', chiave: k, riga: r, nome: r.nostro?.nome || p.chiave, quantita: p.quantita, volte: recenti, su: quanteUltime, offerta: o?.stato === 'valida' ? o : null, peso: -recenti });
      visti.add(k);
    }
  }
  // le offerte del giorno sulle vostre cose (e su quelle del sito a cui avete già dato una persona)
  const giaRighe = new Set();
  for (const r of indice.values()) {
    if (giaRighe.has(r)) continue;
    giaRighe.add(r);
    if (!r.lidl || !(r.nostro || r.chi)) continue;
    const k = r.nostro ? `n:${r.nostro.chiave}` : `l:${r.lidl.id}`;
    if (visti.has(k) || inLista.has(k) || inLista.has(`l:${r.lidl.id}`) || fermo(k)) continue;
    const o = offertaDi(r);
    if (o?.stato !== 'valida') continue;
    out.push({ tipo: 'offerta', chiave: k, riga: r, nome: r.nostro?.nome || r.lidl.nome, quantita: r.nostro ? ab.prodotti.get(r.nostro.chiave)?.quantita || 1 : 1, offerta: o, peso: -o.sconto });
    visti.add(k);
  }
  const ordine = { ora: 0, soliti: 1, offerta: 2 };
  return out.sort((a, b) => ordine[a.tipo] - ordine[b.tipo] || a.peso - b.peso || a.nome.localeCompare(b.nome, 'it'));
}

/** Fino a quando «Non ora» tiene nascosto un suggerimento: il giorno della spesa (o, senza giorno, un giro di spesa). */
export function rimandaFino(lista, oggi, passo = 7) {
  return lista?.quando && lista.quando >= oggi ? lista.quando : piuGiorni(oggi, passo - 1);
}

// ---------- dopo la spesa: lo scontrino chiude le voci ----------

const leggibileRiga = (a, catalogo) => catalogo[a.nome]?.nome || nomeLeggibile(a.nome);

/** Le righe di uno scontrino in cui c'è una voce scritta a mano: tutte le sue parole nel nome della riga (abbinamento forte). */
function righeDelTesto(v, righe) {
  const out = [];
  for (const r of righe) {
    const a = abbinaNostri([{ id: 'riga', nome: r.leggibile }], [{ chiave: v.id, nome: v.nome }]).get('riga');
    if (a?.forte) out.push(r);
  }
  return out;
}

/** Quante voci può chiudere una riga dello scontrino: i pezzi comprati (una pesata conta uno). */
const pezziDi = (a) => (a.unita === 'kg' ? 1 : Math.max(1, Math.round(Number(a.quantita) || 1)));

/** Le voci che si possono abbinare: oggetti con un id, e date che si leggono (una voce scritta male si salta, non rompe). */
function vociLeggibili(voci) {
  return (Array.isArray(voci) ? voci : []).filter((v) => v && typeof v === 'object' && typeof v.id === 'string' && typeof (v.nome ?? '') === 'string'
    && (!v.aggiunta?.il || giornoSicuro(v.aggiunta.il)) && (!v.presa || giornoSicuro(v.presa.il)));
}

/**
 * Le voci che uno scontrino appena aggiunto chiude: { voci: [{ id, come: 'scontrino' | 'spunta', riga? }], comprate, spuntate }.
 * - Solo uno scontrino recente (al più 7 giorni prima di oggi) e solo le voci aggiunte entro il suo giorno: uno scontrino
 *   vecchio aggiunto adesso non tocca la lista.
 * - 'scontrino': la voce è nello scontrino. Un vostro prodotto: lo stesso nome sullo scontrino; un prodotto del sito:
 *   abbinamento forte con il nome della riga (come per «Lo comprate»); una voce scritta a mano: tutte le sue parole nella riga.
 *   Prima i vostri prodotti, poi quelli del sito, poi le voci a mano; per ciascuno prima le voci prese in negozio, poi le più
 *   vecchie. Una riga chiude tante voci quanti sono i pezzi comprati (2 vasetti: due voci da uno, o una da due), poi è usata:
 *   la voce dello yogurt aggiunta la sera resta per la volta dopo, se lo yogurt dello scontrino della mattina l'ha già
 *   chiuso la voce presa in negozio.
 * - 'spunta': non è nello scontrino ma l'avete spuntata in negozio il giorno dello scontrino (o il giorno prima o dopo).
 * Le voci che restano restano per la volta dopo. Una voce scritta male (non un oggetto, una data che non si legge) si salta.
 */
export function chiusuraDaScontrino(voci, scontrino, { catalogo = {}, oggi } = {}) {
  const giorno = String(scontrino?.data || '').slice(0, 10);
  const vuoto = { voci: [], comprate: 0, spuntate: 0 };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(giorno) || !Array.isArray(scontrino.articoli)) return vuoto;
  if (oggi && giorniTra(giorno, oggi) > 7) return vuoto;
  const righe = scontrino.articoli.map((a) => ({ riga: a.riga, nome: a.nome, leggibile: leggibileRiga(a, catalogo), resto: pezziDi(a) }));
  const libere = () => righe.filter((r) => r.resto > 0);
  const buone = vociLeggibili(voci);
  const candidate = buone.filter((v) => !v.aggiunta?.il || giornoSicuro(v.aggiunta.il) <= giorno);
  // prima le voci prese in negozio (sono quelle comprate), poi le più vecchie
  const ordine = (a, b) => Number(Boolean(b.presa)) - Number(Boolean(a.presa)) || String(a.aggiunta?.il || '').localeCompare(String(b.aggiunta?.il || ''));
  const fatte = new Map();
  const prendi = (v, r) => {
    fatte.set(v.id, { id: v.id, come: 'scontrino', riga: r.riga });
    r.resto -= Math.min(r.resto, Math.max(1, Math.round(Number(v.quantita) || 1)));
  };

  for (const v of candidate.filter((x) => x.prodotto?.tipo === 'nostro').sort(ordine)) {
    const r = libere().find((x) => x.nome === v.prodotto.chiave);
    if (r) prendi(v, r);
  }
  for (const v of candidate.filter((x) => x.prodotto?.tipo === 'lidl').sort(ordine)) {
    const restano = libere();
    const nostri = restano.map((r) => ({ chiave: String(r.riga), nome: r.leggibile }));
    const a = abbinaNostri([{ id: 'voce', nome: v.prodotto.nome || v.nome, marca: v.prodotto.marca || null }], nostri).get('voce');
    if (a?.forte) prendi(v, restano.find((r) => String(r.riga) === a.chiave));
  }
  for (const v of candidate.filter((x) => !x.prodotto).sort(ordine)) {
    const trovate = righeDelTesto(v, libere());
    if (trovate.length) prendi(v, trovate[0]);
  }
  const comprate = fatte.size;
  for (const v of buone) {
    if (fatte.has(v.id) || !v.presa?.il) continue;
    if (Math.abs(giorniTra(giornoSicuro(v.presa.il), giorno)) <= 1) fatte.set(v.id, { id: v.id, come: 'spunta' });
  }
  return { voci: [...fatte.values()], comprate, spuntate: fatte.size - comprate };
}

/**
 * Per un prodotto nuovo di uno scontrino (nella revisione): di chi è secondo una voce scritta a mano della lista con una
 * persona scelta, se le parole della voce stanno tutte nel nome e non ci sono dubbi. Come la scelta fatta sui prodotti Lidl.
 */
export function chiDaLista(nomeRiga, voci) {
  const chi = new Set();
  for (const v of Array.isArray(voci) ? voci : []) {
    if (!v || typeof v !== 'object' || typeof v.nome !== 'string' || v.prodotto || !v.chi) continue;
    if (righeDelTesto(v, [{ riga: 1, leggibile: nomeRiga }]).length) chi.add(v.chi);
  }
  return chi.size === 1 ? [...chi][0] : null;
}
