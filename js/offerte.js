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

/**
 * 'adesso' (in negozio ora), 'presto' (comincia più avanti), 'fisso' (sempre in negozio), 'finito',
 * 'passato' (visto sul sito nelle settimane passate: dallo storico).
 */
export function stato(p, ora = new Date()) {
  if (p.fuori) return 'passato';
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
    case 'passato': return p.visto ? `Sul sito fino al ${giornoBreve(p.visto)}` : 'Visto sul sito';
    default: return 'Finita';
  }
}

/** Lo sconto più alto tra prezzo normale e prezzo con Lidl Plus (0 se nessuno; uno sconto passato non conta). */
export function sconto(p) {
  if (p.fuori) return 0;
  return Math.max(p.prezzo?.sconto || 0, p.lidlPlus?.sconto || 0);
}

/** Per un prodotto dello storico: il prezzo di riferimento (quello normale se si sa, altrimenti l'ultimo visto). */
export function prezzoPassato(p) {
  const base = p.prezzo || p.lidlPlus;
  if (!base) return null;
  return base.prima ? { euro: base.prima, normale: true } : { euro: base.euro, normale: false };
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
 * Di chi è un prodotto nuovo di uno scontrino secondo le scelte fatte sui prodotti Lidl
 * (regoleLidl: { id: { chi, nome, marca } }). Solo se l'abbinamento è forte e senza dubbi.
 */
export function chiDaLidl(nome, regoleLidl) {
  const voci = Object.entries(regoleLidl || {}).filter(([, r]) => r?.chi && r.nome).map(([id, r]) => ({ id, nome: r.nome, marca: r.marca || null, chi: r.chi }));
  if (!voci.length || !nome) return null;
  const chi = new Set();
  for (const [id, a] of abbinaNostri(voci, [{ chiave: 'riga', nome }])) {
    if (a.forte) chi.add(voci.find((v) => v.id === id).chi);
  }
  return chi.size === 1 ? [...chi][0] : null;
}

// ---------- un elenco solo: i prodotti Lidl e quelli dei vostri scontrini ----------

/** Le categorie dell'app (quelle degli scontrini), nell'ordine di un supermercato; poi i reparti non alimentari. */
export const ORDINE_CATEGORIE = [
  'Frutta e verdura', 'Carne, pesce e proteine', 'Latticini e uova', 'Pane e forno', 'Pasta, riso e piatti pronti', 'Surgelati',
  'Dispensa e condimenti', 'Colazione e dolci', 'Bevande', 'Vino e birra', 'Casa e igiene', 'Animali', 'Fiori e piante',
  'Bambini e giocattoli', 'Abbigliamento', 'Cucina', 'Casa e arredo', 'Fai da te e giardino', 'Sport e tempo libero', 'Fuochi d\'artificio', 'Altro',
];

// le categorie del sito Lidl dentro quelle dell'app
const CATEGORIA_APP = {
  'Frutta e verdura': 'Frutta e verdura',
  'Carne e pollame': 'Carne, pesce e proteine',
  'Pesce e frutti di mare': 'Carne, pesce e proteine',
  'Formaggi, latticini e uova': 'Latticini e uova',
  Panetteria: 'Pane e forno',
  'Piatti pronti': 'Pasta, riso e piatti pronti',
  Surgelati: 'Surgelati',
  Dispensa: 'Dispensa e condimenti',
  'Uova e alimenti di base': 'Dispensa e condimenti',
  'Olio, condimenti e salse': 'Dispensa e condimenti',
  'Cereali e creme spalmabili': 'Colazione e dolci',
  'Marmellata, confettura e miele': 'Colazione e dolci',
  'Dolciumi e snack': 'Colazione e dolci',
  'Caffè, tè e cacao': 'Colazione e dolci',
  Bevande: 'Bevande',
  'Vini, birre e liquori': 'Vino e birra',
  'Igiene e bellezza': 'Casa e igiene',
  Casa: 'Casa e igiene',
  'Lavaggio e stiratura': 'Casa e igiene',
  'Pulizia della casa': 'Casa e igiene',
  'Articoli per animali': 'Animali',
  'Prodotti per cani': 'Animali',
  'Articoli per gatti': 'Animali',
  'Fiori e piante': 'Fiori e piante',
  'Fiori, piante e accessori per piante': 'Fiori e piante',
  'Bebè e bambini': 'Bambini e giocattoli',
  Giocattoli: 'Bambini e giocattoli',
  'Attrezzature per neonati e bambini': 'Bambini e giocattoli',
  'Camera per bambini e neonati': 'Bambini e giocattoli',
  'Moda donna': 'Abbigliamento',
  'Abbigliamento maschile': 'Abbigliamento',
  'Abbigliamento per bambini': 'Abbigliamento',
  'Abbigliamento per bambini 2-8 anni': 'Abbigliamento',
  'Abbigliamento per bambini 9-15 anni': 'Abbigliamento',
  'Cucina e cottura': 'Cucina',
  'Griglie e accessori': 'Cucina',
  'Allestimento della tavola e stoviglie': 'Cucina',
  'Elettrodomestici per la cucina': 'Cucina',
  'Cucina e sala da pranzo': 'Cucina',
  'Riscaldamento e raffreddamento': 'Casa e arredo',
  'Multimedia e tecnologia': 'Casa e arredo',
  'Bellezza e cura del corpo': 'Casa e arredo',
  Illuminazione: 'Casa e arredo',
  Decorazione: 'Casa e arredo',
  Soggiorno: 'Casa e arredo',
  'Camera da letto': 'Casa e arredo',
  'Auto e moto': 'Fai da te e giardino',
  'Officina e ferramenta': 'Fai da te e giardino',
  'Abbigliamento da lavoro': 'Fai da te e giardino',
  'Utensili manuali': 'Fai da te e giardino',
  'Attrezzature e utensili da giardino': 'Fai da te e giardino',
  'Utensili a batteria': 'Fai da te e giardino',
  'Utensili elettrici': 'Fai da te e giardino',
  'Giardino e balcone': 'Fai da te e giardino',
  'Salute e benessere': 'Sport e tempo libero',
  Corsa: 'Sport e tempo libero',
  'Abbigliamento sportivo': 'Sport e tempo libero',
  'Campeggio e outdoor': 'Sport e tempo libero',
  'Fuochi d\'artificio': 'Fuochi d\'artificio',
};

/** Categoria dell'app per un prodotto Lidl (una categoria nuova del sito resta col suo nome). */
export function categoriaApp(p) {
  return CATEGORIA_APP[p.categoria] || (p.reparto === 'casa' ? 'Altro' : p.categoria || 'Altro');
}

const STATI = { adesso: 0, presto: 1, fisso: 2, passato: 3 };

/**
 * Tutti i prodotti in un elenco solo. nostri: i prodotti degli scontrini
 * [{ chiave, nome, volte, cents, ultima, categoria }]; lidl: il file offerte-lidl.json.
 * Ogni vostro prodotto compare una volta sola: dentro il prodotto Lidl che gli corrisponde meglio
 * (abbinamento forte), altrimenti da solo. Gli altri prodotti Lidl hanno una scelta tutta loro (regoleLidl),
 * che vale quando li comprerete.
 * Riga: { chiave, lidl, nostro, simile, chi, legame: { tipo: 'regola', nome } | { tipo: 'lidl', id, nome, marca }, categoria, nuovo }
 */
export function righeProdotti({ nostri = [], regole = {}, regoleLidl = {}, lidl = null, storico = [] } = {}, ora = new Date()) {
  // quelli sul sito adesso, poi la spesa vista nelle settimane passate (se non è tornata sul sito)
  const attivi = (lidl?.prodotti || []).filter((p) => stato(p, ora) !== 'finito');
  const idAttivi = new Set(attivi.map((p) => p.id));
  const vivi = [...attivi, ...storico.filter((p) => !idAttivi.has(p.id)).map((p) => (p.fuori ? p : { ...p, fuori: true }))];
  const ab = abbinaNostri(vivi, nostri);
  const perChiave = new Map(nostri.map((n) => [n.chiave, n]));

  // per ogni vostro prodotto, il prodotto Lidl più adatto tra quelli che gli corrispondono del tutto
  const migliore = new Map();
  const peso = (p) => [STATI[stato(p, ora)] ?? 3, -sconto(p), paroleChiave(p.nome).length, p.nome];
  const prima = (a, b) => {
    const x = peso(a), y = peso(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i];
    return false;
  };
  for (const p of vivi) {
    const a = ab.get(p.id);
    if (!a?.forte || !perChiave.has(a.chiave)) continue;
    const finora = migliore.get(a.chiave);
    if (!finora || prima(p, finora)) migliore.set(a.chiave, p);
  }
  const uniti = new Map([...migliore].map(([chiave, p]) => [p.id, chiave]));

  const righe = [];
  for (const p of vivi) {
    const chiave = uniti.get(p.id);
    if (chiave) {
      const n = perChiave.get(chiave);
      righe.push({ chiave: `l:${p.id}`, lidl: p, nostro: n, simile: null, chi: regole[chiave] || null, legame: { tipo: 'regola', nome: chiave }, categoria: n.categoria || categoriaApp(p), nuovo: !regole[chiave] });
    } else {
      const a = ab.get(p.id);
      righe.push({
        chiave: `l:${p.id}`, lidl: p, nostro: null, simile: a ? perChiave.get(a.chiave) || null : null,
        chi: regoleLidl[p.id]?.chi || null, legame: { tipo: 'lidl', id: p.id, nome: p.nome, marca: p.marca || null },
        categoria: categoriaApp(p), nuovo: false,
      });
    }
  }
  for (const n of nostri) {
    if (migliore.has(n.chiave)) continue;
    righe.push({ chiave: `r:${n.chiave}`, lidl: null, nostro: n, simile: null, chi: regole[n.chiave] || null, legame: { tipo: 'regola', nome: n.chiave }, categoria: n.categoria || 'Altro', nuovo: !regole[n.chiave] });
  }
  return righe;
}

const testoRiga = new WeakMap();
function pagliaioRiga(r) {
  let t = testoRiga.get(r);
  if (!t) {
    t = ` ${normalizza([r.lidl?.marca, r.lidl?.nome, r.nostro?.nome, r.nostro?.chiave, r.categoria, r.lidl?.categoria].filter(Boolean).join(' '))} `;
    testoRiga.set(r, t);
  }
  return t;
}

/** Filtri dell'elenco: filtro ('tutti' | 'nessuno' | 'comprati' | 'lui' | 'lei' | 'diviso'), categoria, cerca, soloSconti. */
export function filtraRighe(righe, { filtro = 'tutti', categoria = '', cerca = '', soloSconti = false } = {}) {
  const parole = normalizza(cerca || '').split(' ').filter(Boolean);
  return righe.filter((r) => {
    if (filtro === 'nessuno' && !r.nuovo) return false;
    if (filtro === 'comprati' && !r.nostro) return false;
    if (['lui', 'lei', 'diviso'].includes(filtro) && r.chi !== filtro) return false;
    if (categoria && r.categoria !== categoria) return false;
    if (soloSconti && !(r.lidl && sconto(r.lidl) > 0)) return false;
    if (parole.length) {
      const t = pagliaioRiga(r);
      if (!parole.every((w) => t.includes(` ${w}`))) return false;
    }
    return true;
  });
}

/**
 * Sezioni per categoria, nell'ordine di un supermercato. Dentro: da assegnare, poi le vostre cose in offerta,
 * le altre offerte (sconto più alto prima), le vostre cose, poi il resto (in negozio adesso, dai prossimi giorni,
 * sempre, e in fondo quelli visti sul sito nelle settimane passate).
 */
export function sezioniPerCategoria(righe, ora = new Date()) {
  const gruppo = (r) => {
    if (r.nuovo) return 0;
    const s = r.lidl ? sconto(r.lidl) : 0;
    if (r.nostro && s) return 1;
    if (s) return 2;
    if (r.nostro) return 3;
    return 4 + (STATI[stato(r.lidl, ora)] ?? 3);
  };
  const confronta = (a, b) => gruppo(a) - gruppo(b)
    || (b.lidl ? sconto(b.lidl) : 0) - (a.lidl ? sconto(a.lidl) : 0)
    || (b.nostro?.volte || 0) - (a.nostro?.volte || 0)
    || String(a.lidl?.dal || '').localeCompare(String(b.lidl?.dal || ''))
    || (a.lidl?.nome || a.nostro?.nome || '').localeCompare(b.lidl?.nome || b.nostro?.nome || '', 'it');
  const perCategoria = new Map();
  for (const r of righe) {
    if (!perCategoria.has(r.categoria)) perCategoria.set(r.categoria, []);
    perCategoria.get(r.categoria).push(r);
  }
  const posto = (c) => { const i = ORDINE_CATEGORIE.indexOf(c); return i < 0 ? ORDINE_CATEGORIE.length : i; };
  return [...perCategoria]
    .sort(([a], [b]) => posto(a) - posto(b) || a.localeCompare(b, 'it'))
    .map(([categoria, lista]) => ({ categoria, righe: lista.sort(confronta) }));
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
