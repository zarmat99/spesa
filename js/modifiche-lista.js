// Le operazioni della lista della spesa (dati/lista.json), pure come quelle di modifiche.js: (contenuto, argomenti) -> nuovo
// contenuto. Si uniscono a modifiche.js con quattro righe (vedi design/v3-lista/progetto-lista.md, capitolo 8).
//
// Sono fatte per due telefoni che scrivono insieme, anche senza rete per un po':
// - ogni operazione si può applicare due volte senza effetti in più (dopo un 409, o dopo una risposta persa a un commit
//   già fatto, l'archivio la riapplica sul file nuovo);
// - le voci hanno un id scelto dal telefono che le aggiunge; due aggiunte dello stesso prodotto diventano una voce sola
//   (la quantità più alta), e l'id dell'altra resta come alias, così le modifiche che la nominano la ritrovano;
// - togliere vuol dire togliere quello che si è visto (come in un OR-Set): togliVoce dice quali id toglie, e una voce resta
//   finché ha un id (suo o alias) non tolto. «Annulla» toglie solo la propria aggiunta, mai quella dell'altro telefono;
// - quantità, persona, nome, reparto, nota e spunta valgono per l'ultima modifica in ordine di tempo (campo t), non per
//   l'ordine in cui arrivano i commit: due telefoni che spuntano insieme non perdono niente. L'istante di un'operazione
//   viene sempre dopo tutto quello che il telefono ha visto su quella voce (istante(): un orologio logico ibrido), così un
//   telefono con l'orologio indietro non perde i suoi tocchi;
// - una voce rimessa in lista (rimettiVoce) ha t.esiste: le operazioni più vecchie (una chiusura o una spunta riapplicate
//   dopo una risposta persa) non la toccano più;
// - una voce tolta o chiusa lascia una traccia (tolte) per 90 giorni: un'aggiunta ripetuta non la fa tornare.
// Il file si legge con tolleranza (normale): voci rovinate o scritte a mano male si saltano, i campi sconosciuti (di una
// versione più nuova) restano. La versione 2.1 dell'app non conosce questo file e non lo legge né lo scrive.

import { normalizza } from './util.js';

export const FILE_LISTA = 'lista.json';
const MAX_QUANTITA = 99;
const GIORNI_TRACCE = 90;
const GIORNI_FATTE = 60;
const MAX_FATTE = 200;

/** Il file quando ancora non c'è. */
export function listaVuota() {
  return { versione: 1, quando: null, voci: [], fatte: [], tolte: {}, rimandati: {} };
}

/** La chiave che dice «lo stesso prodotto»: il nome sullo scontrino, l'id del sito Lidl, oppure il testo scritto a mano. */
export function chiaveVoce(v) {
  const p = v?.prodotto;
  if (p?.tipo === 'nostro') return `n:${p.chiave}`;
  if (p?.tipo === 'lidl') return `l:${p.id}`;
  return `t:${normalizza(v?.nome || '')}`;
}

const giorno = (iso) => String(iso || '').slice(0, 10);
const giorniPrima = (iso, n) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t - n * 864e5).toISOString().slice(0, 10);
};

// ---------- leggere il file con tolleranza ----------

const oggetto = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const conId = (x) => oggetto(x) && typeof x.id === 'string' && x.id !== '';
const soloStringhe = (o) => Object.values(o).every((g) => typeof g === 'string');
/** Un id come testo: un numero (scritto a mano nel file) diventa testo; il resto (vuoto, vero, un oggetto) no. */
const idTesto = (x) => (typeof x === 'string' && x !== '' ? x : typeof x === 'number' && Number.isFinite(x) ? String(x) : null);
/** Una voce o una fatta con un id numero: lo stesso oggetto con l'id come testo (le altre come sono). */
const conIdTesto = (x) => (oggetto(x) && typeof x.id === 'number' && idTesto(x.id) ? { ...x, id: idTesto(x.id) } : x);

/** Una voce che le pagine e le operazioni sanno usare: nome e reparto testi, alias un elenco di id, t un oggetto. */
function voceSana(v) {
  return typeof v.nome === 'string' && (v.categoria == null || typeof v.categoria === 'string')
    && (v.alias == null || (Array.isArray(v.alias) && v.alias.every((a) => typeof a === 'string')))
    && (v.t == null || oggetto(v.t)) && (v.presa == null || oggetto(v.presa)) && (v.aggiunta == null || oggetto(v.aggiunta))
    && (v.quantita == null || typeof v.quantita === 'number');
}
function sanaVoce(v) {
  if (voceSana(v)) return v;
  const out = { ...v, nome: String(v.nome ?? '').trim() || 'Voce' };
  if (out.categoria != null && typeof out.categoria !== 'string') out.categoria = 'Altro';
  if (out.alias != null) out.alias = Array.isArray(out.alias) ? out.alias.map(idTesto).filter(Boolean) : [];
  if (out.t != null && !oggetto(out.t)) delete out.t;
  if (out.presa != null && !oggetto(out.presa)) delete out.presa;
  if (out.aggiunta != null && !oggetto(out.aggiunta)) delete out.aggiunta;
  if (out.quantita != null && typeof out.quantita !== 'number') out.quantita = quantita(out.quantita);
  return out;
}

/** Il file è già come lo vogliono le pagine (allora si usa così com'è, senza copie)? */
function giaNormale(x) {
  return oggetto(x) && Array.isArray(x.voci) && Array.isArray(x.fatte) && oggetto(x.tolte) && oggetto(x.rimandati)
    && x.voci.every((v) => conId(v) && voceSana(v)) && x.fatte.every(conId) && soloStringhe(x.tolte) && soloStringhe(x.rimandati);
}

/**
 * Il file con tutti i suoi campi, anche se scritto da una versione più vecchia, a mano o rovinato: in voci e fatte solo
 * oggetti con un id (testo; un numero scritto a mano diventa testo), in tolte e rimandati solo giorni; il resto resta
 * com'è (anche i campi che non si conoscono).
 */
function normale(d) {
  const x = oggetto(d) ? d : {};
  const giorni = (o) => (oggetto(o) ? Object.fromEntries(Object.entries(o).filter(([, g]) => typeof g === 'string')) : {});
  return {
    ...listaVuota(),
    ...x,
    voci: Array.isArray(x.voci) ? x.voci.map(conIdTesto).filter(conId).map(sanaVoce) : [],
    fatte: Array.isArray(x.fatte) ? x.fatte.map(conIdTesto).filter(conId) : [],
    tolte: giorni(x.tolte),
    rimandati: giorni(x.rimandati),
  };
}

/** Per le pagine (app.js → datiCorrenti): la lista come la leggono, la stessa se è già a posto. */
export function listaNormale(d) {
  return giaNormale(d) ? d : normale(d);
}

const idsDi = (v) => [v.id, ...(v.alias || [])];
const trova = (voci, id) => voci.findIndex((v) => v.id === id || (v.alias || []).includes(id));
const quantita = (q) => Math.min(MAX_QUANTITA, Math.max(1, Math.round(Number(q) || 1)));
const CHI = new Set(['lui', 'lei', 'diviso']);

// ---------- quale istante viene dopo ----------

const DERIVA_MASSIMA = 864e5; // un istante più di un giorno avanti è un orologio guasto: non si insegue e non vince

/**
 * L'istante t (scritto nel file) viene dopo il (l'istante di un'operazione), e quindi l'operazione è più vecchia? Solo se t
 * si legge e non è più di un giorno avanti rispetto sia a il sia all'ora di adesso: un istante illeggibile («zzz», scritto a
 * mano) o di un orologio guasto (due giorni avanti) non vince mai, e non blocca né «rimetti da prendere» né la chiusura.
 * Con l'ora di adesso un'operazione di giorni fa (ripartita dopo tanto senza rete) perde ancora contro una vera di oggi.
 */
function dopoDi(t, il) {
  if (typeof t !== 'string' || !(t > il)) return false;
  const x = Date.parse(t);
  return !Number.isNaN(x) && x - Math.max(Date.parse(il) || 0, Date.now()) <= DERIVA_MASSIMA;
}

/** Un'operazione con istante il è più vecchia del «Rimetti» della voce (t.esiste): non la tocca. */
const rimessaDopo = (v, il) => dopoDi(v.t?.esiste, il);

/** Tiene solo le tracce recenti (90 giorni prima di il). */
function potaTracce(tolte, il) {
  const limite = giorniPrima(il, GIORNI_TRACCE);
  return Object.fromEntries(Object.entries(tolte).filter(([, g]) => g >= limite).sort(([a], [b]) => a.localeCompare(b)));
}

/** I campi di o che non sono in noti (di una versione più nuova dell'app): restano, dopo quelli noti. */
function altriCampi(o, noti) {
  return oggetto(o) ? Object.fromEntries(Object.entries(o).filter(([k, x]) => !noti.includes(k) && x !== undefined)) : {};
}
const NOTI_VOCE = ['id', 'nome', 'prodotto', 'categoria', 'quantita', 'chi', 'nota', 'aggiunta', 'presa', 'alias', 't'];

/**
 * Una voce come si salva: i campi noti nell'ordine di sempre (file leggibile e diff piccoli), poi quelli che questa versione
 * non conosce, così come sono (una 3.2 che ne aggiunge uno non lo perde quando la 3.1 tocca la voce).
 */
function pulita(v) {
  const p = v.prodotto;
  const out = {
    id: String(v.id),
    nome: String(v.nome || '').trim().slice(0, 80) || 'Voce',
    prodotto: p
      ? (p.tipo === 'nostro'
        ? { tipo: 'nostro', chiave: String(p.chiave), ...altriCampi(p, ['tipo', 'chiave']) }
        : { tipo: 'lidl', id: p.id, nome: String(p.nome || ''), ...(p.marca ? { marca: String(p.marca) } : {}), ...altriCampi(p, ['tipo', 'id', 'nome', 'marca']) })
      : null,
    categoria: String(v.categoria || 'Altro'),
    quantita: quantita(v.quantita),
  };
  if (!out.prodotto && CHI.has(v.chi)) out.chi = v.chi;
  if (v.nota && String(v.nota).trim()) out.nota = String(v.nota).trim().slice(0, 200);
  out.aggiunta = { da: v.aggiunta?.da || null, il: String(v.aggiunta?.il || ''), ...altriCampi(v.aggiunta, ['da', 'il']) };
  if (v.presa) out.presa = { da: v.presa.da || null, il: String(v.presa.il), ...altriCampi(v.presa, ['da', 'il']) };
  if (v.alias?.length) out.alias = [...new Set(v.alias.map(String))];
  if (v.t && Object.keys(v.t).length) out.t = { ...v.t };
  return { ...out, ...altriCampi(v, NOTI_VOCE) };
}

// ---------- l'istante delle operazioni (orologio logico ibrido) ----------

/**
 * L'istante di un'operazione: adesso, ma sempre dopo (di 1 ms) l'istante più recente visto su quello che tocca. Così un
 * telefono con l'orologio indietro (di qualche minuto) non perde il suo tocco contro quello dell'altro, che ha già visto.
 * adesso: Date o testo ISO; visti: istanti (testi ISO; quelli che non si leggono o più di un giorno avanti, un orologio
 * guasto, non contano). Restituisce un testo ISO.
 */
export function istante(adesso, ...visti) {
  const a = adesso instanceof Date ? adesso.getTime() : Date.parse(adesso);
  const testo = typeof adesso === 'string' ? adesso : new Date(a).toISOString();
  if (Number.isNaN(a)) return testo;
  let massimo = -Infinity;
  for (const x of visti) {
    const t = typeof x === 'string' ? Date.parse(x) : NaN;
    if (t > massimo && t - a <= DERIVA_MASSIMA) massimo = t;
  }
  return massimo >= a ? new Date(massimo + 1).toISOString() : testo;
}

/** Gli istanti di una voce: aggiunta, spunta, l'ultima modifica di ogni campo, il «Rimetti». */
const istantiDi = (v) => [v.aggiunta?.il, v.presa?.il, ...Object.values(v.t || {})];

/**
 * Prima che un'operazione della lista vada in coda (archivio.modifica → modifiche.prepara): il suo istante viene dopo tutto
 * quello che questo telefono vede adesso sulla voce (o sulle voci, sulla voce fatta, sul giorno della spesa). Un aiuto solo
 * per tutte le pagine che creano operazioni. Un togliVoce senza ids prende quelli della voce come la vede il telefono.
 * d: la lista come la vede il telefono (file più coda).
 */
export function preparaLista(d, op, args) {
  if (!oggetto(args) || typeof args.il !== 'string') return args;
  const L = normale(d);
  const voce = (id) => { const i = trova(L.voci, id); return i >= 0 ? L.voci[i] : null; };
  let visti = [];
  let pronti = args;
  switch (op) {
    case 'togliVoce':
      // chi toglie senza dire quali id: quelli della voce come la vede questo telefono adesso (il suo e gli alias, tutti
      // visti). Le pagine li dicono sempre: «Annulla» solo il suo, «Togli dalla lista» tutti
      if (!Array.isArray(args.ids)) { const v = voce(args.id); pronti = { ...args, ids: v ? idsDi(v) : [args.id] }; }
      // falls through
    case 'modificaVoce':
    case 'spuntaVoce':
      for (const id of [args.id, ...(Array.isArray(pronti.ids) ? pronti.ids : [])]) { const v = voce(id); if (v) visti.push(...istantiDi(v)); }
      break;
    case 'chiudiVoci':
      for (const x of Array.isArray(args.voci) ? args.voci : []) { const v = voce(x?.id); if (v) visti.push(...istantiDi(v)); }
      break;
    case 'rimettiVoce':
      visti = L.fatte.filter((f) => f.id === args.id).map((f) => f.il);
      break;
    case 'giornoSpesa':
      visti = [L.quandoIl];
      break;
    default:
      return args;
  }
  const il = istante(args.il, ...visti);
  return il === args.il ? pronti : { ...pronti, il };
}

export const OPERAZIONI_LISTA = {
  /**
   * Una voce nuova: { voce: { id, nome, prodotto|null, categoria, quantita, chi? (solo per le voci scritte a mano), nota?,
   * aggiunta: { da, il } } }. Se la stessa voce c'è già (stesso id o alias) non cambia niente; se c'è già lo stesso prodotto,
   * ancora da prendere, diventano una voce sola con la quantità più alta (due telefoni che aggiungono il latte insieme).
   */
  aggiungiVoce(d, { voce } = {}) {
    if (!conId(voce)) return d;
    const L = normale(d);
    if (L.tolte[voce.id] || trova(L.voci, voce.id) >= 0) return d;
    const k = chiaveVoce(voce);
    const i = L.voci.findIndex((v) => !v.presa && chiaveVoce(v) === k);
    if (i >= 0) {
      const v = L.voci[i];
      const unita = pulita({
        ...v,
        quantita: Math.max(v.quantita || 1, voce.quantita || 1),
        nota: v.nota || voce.nota,
        chi: v.chi || voce.chi,
        alias: [...(v.alias || []), voce.id],
      });
      return { ...L, voci: L.voci.map((x, j) => (j === i ? unita : x)) };
    }
    return { ...L, voci: [...L.voci, pulita({ ...voce, presa: null, alias: [], t: {} })] };
  },

  /**
   * Cambia una voce: { id, campi: { quantita?, chi?, nome?, categoria?, nota? }, il }. Ogni campo vale se la modifica è la
   * più recente per quel campo (t[campo] <= il); una voce che non c'è più non cambia niente. Due «+1» insieme dai due
   * telefoni danno +1, non +2: vale l'ultima per campo (la quantità scritta), come per gli altri campi.
   */
  modificaVoce(d, { id, campi = {}, il } = {}) {
    const L = normale(d);
    const i = trova(L.voci, id);
    if (i < 0 || !oggetto(campi)) return d;
    const v = { ...L.voci[i], t: { ...(L.voci[i].t || {}) } };
    if (rimessaDopo(v, il)) return d; // fatta prima di un «Rimetti» (e riapplicata dopo una risposta persa)
    for (const [campo, valore] of Object.entries(campi)) {
      if (!['quantita', 'chi', 'nome', 'categoria', 'nota'].includes(campo)) continue;
      if (dopoDi(v.t[campo], il)) continue; // una modifica più recente ha già deciso
      if (campo === 'chi' && v.prodotto) continue; // per i prodotti vale la regola (si cambia con l'operazione regola)
      if (campo === 'quantita') v.quantita = quantita(valore);
      else if (campo === 'chi') { if (CHI.has(valore)) v.chi = valore; else delete v.chi; }
      else if (campo === 'nota') { if (String(valore || '').trim()) v.nota = String(valore).trim(); else delete v.nota; }
      else if (String(valore || '').trim()) v[campo] = String(valore).trim();
      v.t[campo] = il;
    }
    return { ...L, voci: L.voci.map((x, j) => (j === i ? pulita(v) : x)) };
  },

  /** Spunta (presa: true) o toglie la spunta: { id, presa, da, il }. Vale la più recente (t.presa). */
  spuntaVoce(d, { id, presa, da = null, il } = {}) {
    const L = normale(d);
    const i = trova(L.voci, id);
    if (i < 0) return d;
    const v = { ...L.voci[i], t: { ...(L.voci[i].t || {}) } };
    // una spunta più recente ha già deciso; con il «Rimetti» t.presa è l'istante del «Rimetti»: una spunta di prima,
    // riapplicata dopo una risposta persa, non vale più. Un istante guasto (illeggibile, giorni avanti) non decide niente
    if (dopoDi(v.t.presa, il) || rimessaDopo(v, il)) return d;
    if (presa) v.presa = { da, il }; else delete v.presa;
    v.t.presa = il;
    return { ...L, voci: L.voci.map((x, j) => (j === i ? pulita(v) : x)) };
  },

  /**
   * Toglie dalla lista quello che chi toglie ha visto: { id, ids?, il }. ids sono gli id della voce come li vedeva lui (il suo
   * id e gli alias della sua vista; se una pagina non li dice, l'archivio li prende dalla vista del telefono quando
   * l'operazione va in coda); un'operazione senza ids vale [id]: mai togliere un'aggiunta non vista.
   * - «Annulla» dopo un'aggiunta passa solo l'id di quell'aggiunta: se intanto l'altro telefono ha aggiunto lo stesso
   *   prodotto (unito come alias), la sua aggiunta resta, e con lei la voce;
   * - «Togli dalla lista» passa tutti gli id che quella pagina conosce.
   * Gli id tolti vanno in tolte (un'aggiunta ripetuta non torna) e restano nella voce: una spunta dell'altro che li nomina
   * ritrova ancora la voce. Esce ogni voce che ha uno degli id e ha tutti i suoi id tolti: due voci unite nella vista di
   * chi toglie possono essere separate nel file (l'altro aveva già preso la prima). Se resta, la quantità resta quella unita
   * (la più alta delle due aggiunte): non si sa quanta ne voleva chi ha annullato, e l'altro la vede com'era.
   * Una voce rimessa in lista dopo l'istante dell'operazione (t.esiste) non si tocca, né i suoi id vanno nelle tracce.
   */
  togliVoce(d, { id, ids, il } = {}) {
    const L = normale(d);
    const tolti = [...new Set([id, ...(Array.isArray(ids) ? ids : [])].filter((x) => typeof x === 'string' && x))];
    if (!tolti.length) return d;
    const toccate = L.voci.filter((v) => idsDi(v).some((x) => tolti.includes(x)));
    const rimesse = toccate.filter((v) => rimessaDopo(v, il));
    if (toccate.length && rimesse.length === toccate.length) return d; // rimesse dopo: l'operazione è più vecchia
    const ferme = new Set(rimesse.flatMap(idsDi));
    const tolte = { ...L.tolte };
    for (const x of tolti) if (!ferme.has(x)) tolte[x] = giorno(il);
    const esce = (v) => toccate.includes(v) && !rimesse.includes(v) && idsDi(v).every((x) => tolte[x]);
    return { ...L, voci: L.voci.filter((v) => !esce(v)), tolte: potaTracce(tolte, il) };
  },

  /** Il giorno della prossima spesa (AAAA-MM-GG, o null): { quando, il }. Vale il più recente. */
  giornoSpesa(d, { quando, il } = {}) {
    const L = normale(d);
    if (dopoDi(L.quandoIl, il)) return d;
    return { ...L, quando: quando || null, quandoIl: il };
  },

  /**
   * Chiude le voci fatte: { voci: [{ id, come: 'scontrino' | 'spunta', riga? }], scontrino?: { id, data }, il }.
   * Escono dalla lista (con tutti i loro id, alias compresi, nelle tracce) e restano tra le fatte (60 giorni, per
   * «Rimetti»); con uno scontrino, il giorno della spesa passato si toglie. Applicata due volte non cambia altro.
   * - come 'spunta': solo se la voce è ancora presa, con una spunta di prima (presa.il <= il): «Togli le voci prese» fatto su
   *   una pagina vecchia non chiude una voce che intanto l'altro ha rimesso da prendere;
   * - come 'scontrino': la voce è nello scontrino, si chiude comunque;
   * - una voce rimessa in lista dopo l'istante dell'operazione (t.esiste > il) non si tocca.
   * Due chiusure con lo stesso scontrino (dai due telefoni) si sommano: «Vedi» mostra le voci di tutte e due.
   */
  chiudiVoci(d, { voci = [], scontrino = null, il } = {}) {
    const L = normale(d);
    const chiuse = [];
    const tolte = { ...L.tolte };
    let restano = L.voci;
    for (const x of Array.isArray(voci) ? voci : []) {
      const i = trova(restano, x?.id);
      if (i < 0) continue;
      const v = restano[i];
      if (rimessaDopo(v, il)) continue;
      const spunta = x.come === 'spunta';
      // ancora presa, con una spunta di prima (una spunta con un istante guasto conta come di prima)
      if (spunta && !(v.presa && !dopoDi(String(v.presa.il || ''), il))) continue;
      // i campi della voce che questa versione non conosce restano anche tra le fatte (e tornano con «Rimetti»)
      chiuse.push({
        id: v.id, nome: v.nome, prodotto: v.prodotto, categoria: v.categoria, quantita: v.quantita,
        ...(v.chi ? { chi: v.chi } : {}), ...(v.nota ? { nota: v.nota } : {}), ...altriCampi(v, NOTI_VOCE),
        come: spunta ? 'spunta' : 'scontrino', ...(scontrino ? { scontrino: scontrino.id } : {}), il,
      });
      for (const a of idsDi(v)) tolte[a] = giorno(il);
      restano = restano.filter((_, j) => j !== i);
    }
    if (!chiuse.length) return d;
    const limite = giorniPrima(il, GIORNI_FATTE);
    const fatte = [...L.fatte.filter((f) => giorno(f.il) >= limite), ...chiuse].slice(-MAX_FATTE);
    const stesso = scontrino && L.chiusura?.scontrino === scontrino.id;
    const n = stesso ? fatte.filter((f) => f.scontrino === scontrino.id).length : chiuse.length;
    const out = { ...L, voci: restano, fatte, tolte: potaTracce(tolte, il), chiusura: { il, ...(scontrino ? { scontrino: scontrino.id, giorno: giorno(scontrino.data) } : {}), n } };
    if (scontrino && L.quando && L.quando <= giorno(scontrino.data)) { out.quando = null; out.quandoIl = il; }
    return out;
  },

  /**
   * Rimette in lista una voce fatta (per sbaglio): { id, il }. La voce torna da prendere, con t.esiste e t.presa uguali a
   * il: una chiusura, una spunta o una modifica di prima, riapplicate dopo una risposta persa, non la toccano più. Un
   * «Rimetti» più vecchio della chiusura che c'è adesso (la voce rimessa e poi chiusa di nuovo) non fa niente.
   */
  rimettiVoce(d, { id, il } = {}) {
    const L = normale(d);
    const f = L.fatte.find((x) => x.id === id);
    if (!f || trova(L.voci, id) >= 0 || dopoDi(String(f.il || ''), il)) return d;
    const { come: _c, scontrino: _s, il: _il, ...voce } = f;
    const tolte = { ...L.tolte };
    delete tolte[id];
    return {
      ...L,
      voci: [...L.voci, pulita({ ...voce, aggiunta: { da: null, il }, t: { esiste: il, presa: il } })],
      fatte: L.fatte.filter((x) => x.id !== id),
      tolte,
    };
  },

  /** «Non ora» su un suggerimento: { chiave, fino (AAAA-MM-GG), il }. Non si suggerisce fino a quel giorno compreso. */
  rimandaSuggerimento(d, { chiave, fino, il } = {}) {
    if (typeof chiave !== 'string' || typeof fino !== 'string') return d;
    const L = normale(d);
    const oggi = giorno(il);
    const rimandati = Object.fromEntries(Object.entries(L.rimandati).filter(([, g]) => g >= oggi));
    rimandati[chiave] = [rimandati[chiave] || '', fino].sort().at(-1);
    return { ...L, rimandati: Object.fromEntries(Object.entries(rimandati).sort(([a], [b]) => a.localeCompare(b))) };
  },
};

/** Per le prove e il prototipo: applica un'operazione della lista (nell'app passa da applica() di modifiche.js). */
export function applicaLista(contenuto, op, args) {
  const f = OPERAZIONI_LISTA[op];
  if (!f) throw new Error(`operazione sconosciuta: ${op}`);
  return f(contenuto ?? listaVuota(), args);
}

/** La parte del messaggio del commit per un'operazione della lista (null se l'operazione non è della lista). */
export function messaggioLista(op, args, nomi = {}) {
  const nome = (chi) => nomi[chi] || chi || '';
  switch (op) {
    case 'aggiungiVoce': return `lista: + ${args.voce.nome}${args.voce.quantita > 1 ? ` (${args.voce.quantita})` : ''}`;
    case 'modificaVoce': return `lista: ${Object.entries(args.campi || {}).map(([k, v]) => `${k} ${v ?? '-'}`).join(', ')}`;
    case 'spuntaVoce': return `lista: ${args.presa ? 'presa' : 'non presa'} una voce${args.da ? ` (${nome(args.da)})` : ''}`;
    case 'togliVoce': return 'lista: tolta una voce';
    case 'giornoSpesa': return `lista: prossima spesa ${args.quando ? args.quando.split('-').reverse().slice(0, 2).join('/') : 'senza giorno'}`;
    case 'chiudiVoci': return `lista: ${args.voci.length} ${args.voci.length === 1 ? 'voce fatta' : 'voci fatte'}${args.scontrino ? ` (scontrino del ${args.scontrino.data.slice(0, 10).split('-').reverse().join('/')})` : ''}`;
    case 'rimettiVoce': return 'lista: rimessa una voce';
    case 'rimandaSuggerimento': return 'lista: suggerimento rimandato';
    default: return null;
  }
}
