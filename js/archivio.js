// I dati stanno nel repository privato su GitHub (cartella dati/).
// Sul telefono restano una copia (IndexedDB), per aprire l'app subito e anche senza rete,
// e la coda delle modifiche, che parte appena possibile e sopravvive alla chiusura dell'app.

import { applica, fileDi, fileVuoto, messaggio, conosciuta, prepara } from './modifiche.js';

const API = 'https://api.github.com';
const CARTELLA = 'dati';
const FILE_FISSI = ['impostazioni.json', 'regole.json', 'catalogo.json', 'pagamenti.json', 'lista.json'];
// la lista della spesa (3.1): le spunte in negozio arrivano a pochi secondi l'una dall'altra; se in coda c'è solo la lista
// si aspettano 4 s di quiete (invece di 1,2) ma mai più di 15 s dalla modifica più vecchia: un commit per più spunte
const FILE_LISTA = 'lista.json';
const QUIETE_LISTA = 4000;
const MASSIMO_LISTA = 15000;
// GitHub può rispondere da una replica che non ha ancora l'ultimo commit (qualche secondo): per 30 s uno sha che questo
// telefono ha già superato (ci ha scritto sopra, o l'ha sostituito con uno scaricato) non riporta indietro la copia, e un
// file appena scritto da qui non sparisce perché l'elenco non lo ha ancora. Dopo, vale di nuovo l'elenco: un file può
// tornare uguale a prima (l'altro telefono che rimette la rucola com'era), e alla fine della finestra si ricontrolla
const FINESTRA_REPLICHE = 30000;
// le richieste che si fermano (rete che non risponde, app sospesa a metà): dopo GET o PUT ms senza ricevere niente valgono
// «senza rete» (il tempo riparte a ogni pezzo che arriva: un file grande su una rete lenta ma che va arriva). DB: IndexedDB
// che non risponde (succede su Safari): la copia sul telefono si lascia stare, la coda resta in memoria
const TEMPI = { GET: 15000, PUT: 30000, DB: 3000 };
// dopo un errore si riprova da soli: 20 s, poi il doppio a ogni errore di fila (40 s, 80 s…) fino a 5 minuti; il limite
// di GitHub dopo 2 minuti; senza rete sempre 20 s (torna da sola, e il ritorno della rete fa ripartire subito)
const RIPROVA = { primo: 20000, massimo: 300000, limite: 120000 };
// il controllo condizionale che il browser non sa fare: dopo due prove fallite si chiede l'elenco intero, e si riprova
// il condizionale ogni 10 minuti
const RIPROVA_CONDIZIONALE = 10 * 60000;
// gli errori che valgono per tutti i file (la chiave, il permesso, il limite, la rete): un file dopo l'altro sarebbe uguale
const ERRORI_DI_TUTTI = new Set(['chiave', 'permessi', 'limite', 'rete', 'non-trovato']);
// quelli che chiedono a chi usa l'app di fare qualcosa: non si riprova da soli
const ERRORI_FERMI = new Set(['chiave', 'permessi', 'non-trovato']);
// scritti da GitHub Actions ogni 3 ore (prodotti del sito Lidl, quelli visti nelle settimane passate,
// le foto dei prodotti degli scontrini, i dettagli alimentari): l'app li legge e basta
const FILE_LETTURA = ['offerte-lidl.json', 'storico-lidl.json', 'foto-prodotti.json', 'alimentari.json'];
const CHIAVI = { token: 'spesa:token', repo: 'spesa:repo', ramo: 'spesa:ramo', chi: 'spesa:chi', scadenza: 'spesa:scadenza' };

// ---------- impostazioni di questo telefono ----------

function leggiLocale(chiave) {
  try { return localStorage.getItem(chiave); } catch { return null; }
}
function scriviLocale(chiave, valore) {
  try {
    if (valore == null) localStorage.removeItem(chiave); else localStorage.setItem(chiave, valore);
  } catch { /* archiviazione bloccata: resta solo in memoria */ }
}

export function leggiConfig() {
  const token = leggiLocale(CHIAVI.token);
  const repo = leggiLocale(CHIAVI.repo);
  if (!token || !repo) return null;
  return { token, repo, ramo: leggiLocale(CHIAVI.ramo) || 'main', chi: leggiLocale(CHIAVI.chi) || '', scadenza: leggiLocale(CHIAVI.scadenza) || '' };
}

export function salvaConfig(c) {
  scriviLocale(CHIAVI.token, c.token);
  scriviLocale(CHIAVI.repo, c.repo);
  scriviLocale(CHIAVI.ramo, c.ramo || 'main');
  scriviLocale(CHIAVI.scadenza, c.scadenza || null);
  if (c.chi !== undefined) scriviLocale(CHIAVI.chi, c.chi || null);
}

export function leggiChi() {
  return leggiLocale(CHIAVI.chi) || '';
}

export function salvaChi(chi) {
  scriviLocale(CHIAVI.chi, chi || null);
}

/** Toglie solo la chiave (scaduta o revocata): la copia dei dati e la coda delle modifiche restano. */
export function dimenticaChiave() {
  scriviLocale(CHIAVI.token, null);
}

export async function cancellaTutto() {
  for (const k of Object.values(CHIAVI)) scriviLocale(k, null);
  // anche quelle della lista (la spesa in corso, lo schermo acceso, le voci già viste, l'ultima chiusura vista) e le altre
  // che verranno: tutte cominciano con «spesa:»
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith('spesa:')) localStorage.removeItem(k);
    }
  } catch { /* archiviazione bloccata: niente da togliere */ }
  if (db) { db.close(); db = null; }
  await entro(new Promise((ok) => {
    const r = indexedDB.deleteDatabase('spesa');
    r.onsuccess = r.onerror = r.onblocked = () => ok();
  })).catch(() => {});
}

// ---------- IndexedDB ----------

let db = null;
function apriDb() {
  if (db) return Promise.resolve(db);
  return new Promise((ok, ko) => {
    const r = indexedDB.open('spesa', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('file')) d.createObjectStore('file', { keyPath: 'nome' });
      if (!d.objectStoreNames.contains('coda')) d.createObjectStore('coda', { keyPath: 'n', autoIncrement: true });
    };
    r.onsuccess = () => { db = r.result; db.onversionchange = () => { db.close(); db = null; }; ok(db); };
    r.onerror = () => ko(r.error);
  });
}

/**
 * La promessa, o un errore se non finisce entro ms. IndexedDB a volte non risponde più (Safari, tornando dalla tasca): la
 * copia sul telefono è solo una copia, e niente (aggiornamenti, modifiche, salvataggi) deve restare appeso ad aspettarla.
 */
function entro(p, ms = TEMPI.DB) {
  let t;
  const tempo = new Promise((_, ko) => { t = setTimeout(() => ko(new Error('IndexedDB non risponde')), ms); });
  return Promise.race([p, tempo]).finally(() => clearTimeout(t));
}

async function tutti(store, ms) {
  try {
    return await entro((async () => {
      const d = await apriDb();
      return new Promise((ok, ko) => {
        const r = d.transaction(store).objectStore(store).getAll();
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
      });
    })(), ms);
  } catch {
    return [];
  }
}

function metti(store, valore, ms) {
  return entro((async () => {
    const d = await apriDb();
    return new Promise((ok, ko) => {
      const t = d.transaction(store, 'readwrite');
      const r = t.objectStore(store).put(valore);
      let chiave;
      r.onsuccess = () => { chiave = r.result; };
      t.oncomplete = () => ok(chiave);
      t.onerror = () => ko(t.error);
    });
  })(), ms);
}

function togli(store, chiavi, ms) {
  return entro((async () => {
    const d = await apriDb();
    return new Promise((ok, ko) => {
      const t = d.transaction(store, 'readwrite');
      for (const k of chiavi) t.objectStore(store).delete(k);
      t.oncomplete = () => ok();
      t.onerror = () => ko(t.error);
    });
  })(), ms);
}

// ---------- testo <-> base64 (UTF-8) ----------

function daBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function aBase64(testo) {
  const bytes = new TextEncoder().encode(testo);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export const testoFile = (dati) => `${JSON.stringify(dati, null, 1)}\n`;

// ---------- errori ----------

const SPIEGAZIONI = {
  chiave: 'La chiave di GitHub non funziona più: è scaduta o è stata revocata. Ricollega il telefono con una chiave nuova.',
  permessi: 'La chiave di GitHub non ha il permesso di scrivere nel repository dei dati.',
  limite: 'GitHub chiede di aspettare un po\'. Riprovo da solo tra qualche minuto.',
  'non-trovato': 'Non trovo il repository dei dati. Controlla il nome e che la chiave lo possa aprire.',
  conflitto: 'I dati sono cambiati mentre salvavo. Riprovo.',
  rete: 'Sei senza rete: le modifiche restano sul telefono e partono appena torna la connessione.',
  altro: 'GitHub ha risposto con un errore.',
};

export class ErroreArchivio extends Error {
  constructor(tipo, dettaglio = '', stato = 0) {
    super(SPIEGAZIONI[tipo] + (dettaglio && tipo === 'altro' ? ` (${dettaglio})` : ''));
    this.tipo = tipo;
    this.stato = stato;
    this.dettaglio = dettaglio;
  }
}

// ---------- archivio ----------

export class Archivio {
  constructor({ token, repo, ramo = 'main', chi = '' }) {
    this.token = token;
    this.repo = repo;
    this.ramo = ramo;
    this.chiScrive = chi;
    this.nomi = {}; // nomi delle persone, per i messaggi dei commit
    this.file = new Map(); // nome -> { sha, dati } come sono su GitHub
    this.coda = []; // modifiche non ancora salvate su GitHub
    this.ascoltatori = new Set();
    this.inVolo = null;
    this.timer = null;
    this.ultimoAggiornamento = null;
    this.ultimoErrore = null;
    this.etagElenco = null; // l'ETag dell'ultimo elenco di dati/ scaricato: per il controllo condizionale (304)
    this.senzaCondizionale = false; // il browser non passa il 304 al codice: si chiede l'elenco intero
    this.condizionaliFalliti = 0;
    this.ripiegoDal = 0; // da quando si chiede l'elenco intero (dopo 10 minuti si riprova il condizionale)
    this.superati = new Map(); // nome -> Map(sha -> quando): gli sha che questo telefono ha già superato
    this.scritti = new Map(); // nome -> quando: i file che questo telefono ha scritto (creato o cambiato)
    this.inAggiorna = null; // l'aggiornamento in corso: chi lo chiede intanto riceve lo stesso
    this.tempi = { ...TEMPI };
    this.erroriDiFila = 0; // salvataggi falliti di fila (non per la rete): l'attesa prima di riprovare raddoppia
    this.timerRicontrollo = null; // il controllo alla fine della finestra delle repliche in ritardo
    this.registrati = 0; // i file scritti da qui (registra): un aggiornamento che ne vede passare uno non tiene il suo ETag
  }

  /** L'ora (le prove la spostano). */
  orologio() {
    return Date.now();
  }

  /** sha non è più la versione di nome su GitHub: questo telefono ci ha scritto sopra, o l'ha sostituito con una più nuova. */
  supera(nome, sha) {
    if (!sha) return;
    const ora = this.orologio();
    let m = this.superati.get(nome);
    if (!m) this.superati.set(nome, (m = new Map()));
    m.set(sha, ora);
    for (const [s, quando] of m) if (ora - quando >= FINESTRA_REPLICHE) m.delete(s);
  }

  /** Lo sha di nome è uno che questo telefono ha superato da meno di 30 s (l'elenco viene da una replica in ritardo)? */
  superato(nome, sha) {
    const quando = this.superati.get(nome)?.get(sha);
    return quando != null && this.orologio() - quando < FINESTRA_REPLICHE;
  }

  /** nome l'ha scritto questo telefono da meno di 30 s? */
  scrittoDaPoco(nome) {
    const quando = this.scritti.get(nome);
    return quando != null && this.orologio() - quando < FINESTRA_REPLICHE;
  }

  on(f) {
    this.ascoltatori.add(f);
    return () => this.ascoltatori.delete(f);
  }

  emetti(evento) {
    for (const f of this.ascoltatori) {
      try { f(evento); } catch (e) { console.error(e); }
    }
  }

  /**
   * Una chiamata a GitHub. opzioni.headers si aggiungono a quelle di sempre; con opzioni.conEtag si ha { corpo, etag }.
   * Con un If-None-Match e niente di nuovo GitHub risponde 304 (con cache 'no-store' arriva al codice): { nonCambiato: true }.
   * Una richiesta che si ferma (15 s senza ricevere niente per leggere, 30 s per scrivere) vale «senza rete»: le modifiche
   * restano in coda, e riapplicarle è innocuo. Il tempo riparte a ogni pezzo della risposta: un file grande su una rete lenta
   * ma che va (le offerte, centinaia di KB) arriva, anche se ci mette più di 15 s.
   */
  async api(percorso, opzioni = {}) {
    const { headers = {}, conEtag = false, ...resto } = opzioni;
    const metodo = String(resto.method || 'GET').toUpperCase();
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const limite = metodo === 'GET' ? this.tempi.GET : this.tempi.PUT;
    let timer = null;
    const vivo = () => {
      if (!ac) return;
      clearTimeout(timer);
      timer = setTimeout(() => ac.abort(), limite);
    };
    const rete = () => new ErroreArchivio('rete');
    // il corpo della risposta, un pezzo alla volta (ogni pezzo fa ripartire il tempo massimo); fermato a metà: «senza rete»
    const leggi = async (r) => {
      try {
        if (!r.body?.getReader) return await r.text();
        const lettore = r.body.getReader();
        const pezzi = [];
        let n = 0;
        for (;;) {
          const { done, value } = await lettore.read();
          if (done) break;
          pezzi.push(value);
          n += value.length;
          vivo();
        }
        const tutto = new Uint8Array(n);
        let i = 0;
        for (const x of pezzi) { tutto.set(x, i); i += x.length; }
        return new TextDecoder().decode(tutto);
      } catch (e) {
        if (ac?.signal.aborted || e?.name === 'AbortError') throw rete();
        throw e;
      }
    };
    vivo();
    try {
      let r;
      try {
        r = await fetch(API + percorso, {
          ...resto,
          ...(ac ? { signal: ac.signal } : {}),
          cache: 'no-store',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${this.token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            ...(resto.body ? { 'Content-Type': 'application/json' } : {}),
            ...headers,
          },
        });
      } catch {
        throw rete();
      }
      vivo();
      if (r.status === 304) return { nonCambiato: true };
      if (r.ok) {
        let corpo = null;
        if (r.status !== 204) corpo = JSON.parse(await leggi(r)); // un corpo che non è JSON: un errore senza tipo
        return conEtag ? { corpo, etag: r.headers.get('etag') } : corpo;
      }
      let corpo = {};
      try { corpo = JSON.parse(await leggi(r)) || {}; } catch { /* corpo vuoto, o fermato a metà: vale lo stato */ }
      const msg = corpo.message || '';
      if (r.status === 401) throw new ErroreArchivio('chiave', msg, 401);
      if (r.status === 403 || r.status === 429) {
        if (r.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg) || r.status === 429) throw new ErroreArchivio('limite', msg, r.status);
        throw new ErroreArchivio('permessi', msg, r.status);
      }
      if (r.status === 404) throw new ErroreArchivio('non-trovato', msg, 404);
      if (r.status === 409 || (r.status === 422 && /sha/i.test(msg))) throw new ErroreArchivio('conflitto', msg, r.status);
      throw new ErroreArchivio('altro', msg || `errore ${r.status}`, r.status);
    } finally {
      clearTimeout(timer);
    }
  }

  /** La chiave apre il repository e può scriverci? */
  async verifica() {
    const repo = await this.api(`/repos/${this.repo}`);
    if (repo.permissions && repo.permissions.push === false) throw new ErroreArchivio('permessi');
    const elenco = await this.api(`/repos/${this.repo}/contents/${CARTELLA}?ref=${encodeURIComponent(this.ramo)}`);
    if (!Array.isArray(elenco) || !elenco.some((e) => /^scontrini-|^regole\.json$/.test(e.name))) {
      throw new ErroreArchivio('non-trovato', 'cartella dati vuota');
    }
    return repo;
  }

  /** Copia sul telefono: serve ad aprire l'app subito. */
  async caricaLocale() {
    for (const f of await tutti('file', this.tempi.DB)) {
      try { this.file.set(f.nome, { sha: f.sha, dati: JSON.parse(f.testo) }); } catch { /* copia rovinata: si riscarica */ }
    }
    // le modifiche rimaste in coda alla chiusura possono essere già su GitHub (un salvataggio partito, la risposta persa):
    // sono «forse inviate», come quelle di un salvataggio fallito per la rete (vedi annullaInCoda)
    this.coda = (await tutti('coda', this.tempi.DB)).map((v) => ({ ...v, forseInviata: true }));
    return this.file.size > 0;
  }

  /**
   * L'elenco della cartella dati/ ({ corpo, etag }, o { nonCambiato } con un 304). condizionale: con l'ETag della volta
   * prima (If-None-Match). Se il browser non sa passare il 304 al codice (la richiesta condizionale fallisce o torna vuota
   * mentre quella normale va), dopo due volte non lo si chiede più: si scarica l'elenco, che è piccolo, e solo i file cambiati.
   */
  async elencoDati(condizionale) {
    const percorso = `/repos/${this.repo}/contents/${CARTELLA}?ref=${encodeURIComponent(this.ramo)}`;
    // in ripiego da 10 minuti: si riprova il condizionale (il browser può essere cambiato; se fallisce, altri 10 minuti)
    if (this.senzaCondizionale && this.orologio() - this.ripiegoDal >= RIPROVA_CONDIZIONALE) this.senzaCondizionale = false;
    if (condizionale && this.etagElenco && !this.senzaCondizionale) {
      try {
        const r = await this.api(percorso, { conEtag: true, headers: { 'If-None-Match': this.etagElenco } });
        if (r.nonCambiato || Array.isArray(r.corpo)) {
          this.condizionaliFalliti = 0; // funziona: i fallimenti di prima non contano più
          return r;
        }
      } catch (e) {
        if (e instanceof ErroreArchivio && e.tipo !== 'rete' && e.tipo !== 'altro') throw e; // chiave, permessi, limite: valgono anche senza
      }
      const r = await this.api(percorso, { conEtag: true });
      this.condizionaliFalliti += 1;
      if (this.condizionaliFalliti >= 2) {
        this.senzaCondizionale = true;
        this.ripiegoDal = this.orologio();
      }
      return r;
    }
    return this.api(percorso, { conEtag: true });
  }

  /**
   * Scarica da GitHub solo i file cambiati. true se un file è cambiato. Un aggiornamento alla volta: chi lo chiede mentre
   * uno è in corso (tornando nell'app, il controllo della Lista, il ritorno della rete) riceve lo stesso.
   * condizionale (il controllo della lista, ogni 15 s in negozio): se l'elenco non è cambiato GitHub risponde 304, che non
   * conta nel limite delle richieste; allora non succede niente (né eventi né ridisegni).
   * solo: i file da scaricare (il controllo in negozio: solo lista.json). Gli altri cambiati aspettano l'aggiornamento
   * normale (all'apertura, tornando nell'app, al ritorno della rete, nella Lista): con poco segnale le offerte (centinaia
   * di KB) non tengono ferma la spunta dell'altro telefono.
   * Un file che non arriva (lento, fermato a metà) non ferma gli altri: resta indietro lui, e l'ETag dell'elenco non si tiene.
   */
  aggiorna(opzioni = {}) {
    if (this.inAggiorna) return this.inAggiorna;
    const p = this.aggiornaOra(opzioni);
    this.inAggiorna = p;
    const fine = () => { if (this.inAggiorna === p) this.inAggiorna = null; };
    p.then(fine, fine);
    return p;
  }

  async aggiornaOra({ condizionale = false, solo = null } = {}) {
    // gli sha di adesso: un file che un salvataggio di questo telefono scrive mentre si scarica non va sovrascritto con
    // la versione di prima (né tolto perché l'elenco, chiesto prima del salvataggio, non lo aveva ancora): resta «fermo»
    const prima = new Map([...this.file].map(([nome, f]) => [nome, f.sha]));
    const fermo = (nome) => (this.file.get(nome)?.sha ?? null) === (prima.get(nome) ?? null);
    const preso = (nome) => !solo || solo.includes(nome);
    const registrati = this.registrati;
    const r = await this.elencoDati(condizionale);
    if (r.nonCambiato) {
      this.ultimoAggiornamento = new Date();
      return false;
    }
    const elenco = r.corpo;
    const voluti = elenco.filter((e) => e.type === 'file' && (FILE_FISSI.includes(e.name) || FILE_LETTURA.includes(e.name) || /^scontrini-[\w-]+\.json$/.test(e.name)));
    let cambiati = false;
    // saltato: qualcosa dell'elenco non si è preso (uno sha già superato, un file scritto da qui che l'elenco non ha ancora,
    // un salvataggio finito nel frattempo, un file lasciato per dopo o che non è arrivato). Allora l'ETag di questo elenco
    // non si tiene: con lui GitHub direbbe 304 anche dopo, e la copia resterebbe indietro
    let saltato = false;
    let perReplica = false; // uno sha superato: alla fine della finestra si ricontrolla
    let arrivati = 0;
    const esiti = await Promise.allSettled(voluti.map(async (e) => {
      const qui = this.file.get(e.name);
      if (qui?.sha === e.sha) return;
      if (!preso(e.name)) { saltato = true; return; } // aspetta l'aggiornamento normale
      if (qui && this.superato(e.name, e.sha)) { saltato = true; perReplica = true; return; } // una replica in ritardo: resta la copia di qui
      let blob;
      try {
        blob = await this.api(`/repos/${this.repo}/git/blobs/${e.sha}`);
      } catch (err) {
        // un blob che la replica non ha ancora (l'elenco l'ha appena mostrato): un problema di quel file, non del repository
        // (che vorrebbe dire tornare alla password)
        if (err?.tipo === 'non-trovato') throw new ErroreArchivio('altro', `${e.name}: non ancora disponibile`, 404);
        throw err;
      }
      arrivati += 1;
      if (!fermo(e.name)) { saltato = true; return; }
      let testo = daBase64(blob.content);
      let dati;
      try {
        dati = JSON.parse(testo);
      } catch (err) {
        // un file che non si legge (vuoto, troncato, scritto male a mano): gli altri si scaricano lo stesso. La lista vale
        // vuota, con lo sha di GitHub, così il prossimo salvataggio la riscrive; gli altri file non si sostituiscono da soli
        if (e.name !== FILE_LISTA) { console.warn(`${e.name} non si legge: resta la copia di prima`, err); return; }
        console.warn('lista.json non si legge: vale una lista vuota, il prossimo salvataggio la riscrive', err);
        dati = fileVuoto(FILE_LISTA);
        testo = testoFile(dati);
      }
      if (qui) this.supera(e.name, qui.sha);
      this.file.set(e.name, { sha: e.sha, dati });
      cambiati = true;
      metti('file', { nome: e.name, sha: e.sha, testo }, this.tempi.DB).catch(() => {}); // la copia sul telefono: non si aspetta
    }));
    const errori = esiti.filter((x) => x.status === 'rejected').map((x) => x.reason);
    if (errori.length) saltato = true;
    const remoti = new Set(voluti.map((e) => e.name));
    for (const nome of [...this.file.keys()]) {
      if (remoti.has(nome)) continue;
      if (!preso(nome) || !fermo(nome) || this.scrittoDaPoco(nome)) { saltato = true; continue; }
      this.file.delete(nome);
      cambiati = true;
      togli('file', [nome], this.tempi.DB).catch(() => {});
    }
    // la chiave, il permesso, il limite valgono per tutti i file: si dicono, dopo aver tenuto quelli arrivati. Un file
    // lento o la rete caduta a metà lasciano indietro solo quel file; se però non è arrivato niente, l'aggiornamento non
    // è riuscito (senza rete, per esempio)
    const grave = errori.find((x) => ['chiave', 'permessi', 'limite'].includes(x?.tipo));
    if (grave || (errori.length && !arrivati)) {
      if (cambiati) this.emetti({ tipo: 'aggiornato' });
      throw grave || errori[0];
    }
    // un salvataggio di qui finito mentre si scaricava: l'elenco (chiesto prima) non lo ha, e il suo ETag non vale più
    if (this.registrati !== registrati) saltato = true;
    if (!saltato) this.etagElenco = r.etag || null;
    if (perReplica) this.ricontrolla(FINESTRA_REPLICHE + 1000);
    this.ultimoAggiornamento = new Date();
    this.ultimoErrore = null;
    this.emetti({ tipo: 'aggiornato' });
    return cambiati;
  }

  /** I dati come li vede l'app: quelli di GitHub più le modifiche ancora in coda (quelle di una versione più nuova no). */
  vista() {
    const out = new Map();
    for (const [nome, f] of this.file) out.set(nome, f.dati);
    for (const { op, args } of this.coda) {
      if (!conosciuta(op)) continue;
      try {
        const nome = fileDi(op, args);
        out.set(nome, applica(out.get(nome) ?? fileVuoto(nome), op, args));
      } catch (e) { console.warn('modifica non applicabile', op, e); }
    }
    return out;
  }

  /** Un file solo come lo vede l'app (GitHub più la coda), o null se non c'è. */
  vistaDi(nome) {
    let d = this.file.get(nome)?.dati;
    for (const { op, args } of this.coda) {
      if (!conosciuta(op)) continue;
      try {
        if (fileDi(op, args) === nome) d = applica(d ?? fileVuoto(nome), op, args);
      } catch { /* come in vista() */ }
    }
    return d ?? null;
  }

  /** Nuova modifica: subito visibile, salvata sul telefono, mandata a GitHub tra poco. */
  async modifica(op, args) {
    fileDi(op, args); // controlla che l'operazione esista
    // per la lista: l'istante dopo tutto quello che si vede adesso (orologio logico ibrido, vedi modifiche-lista.js)
    args = prepara(op, args, (nome) => this.vistaDi(nome));
    if (await this.annullaInCoda(op, args)) return;
    const voce = { op, args, quando: Date.now() };
    try {
      voce.n = await metti('coda', voce, this.tempi.DB);
    } catch {
      voce.n = `m${Date.now()}${Math.random()}`; // senza IndexedDB (o se non risponde) resta in memoria
    }
    this.coda.push(voce);
    this.emetti({ tipo: 'modificato' });
    const note = this.coda.filter((v) => conosciuta(v.op));
    const soloLista = note.every((v) => fileDi(v.op, v.args) === FILE_LISTA);
    const eta = Date.now() - Math.min(...note.map((v) => v.quando || Date.now()));
    this.programma(soloLista ? Math.max(0, Math.min(QUIETE_LISTA, MASSIMO_LISTA - eta)) : 1200);
  }

  /**
   * «Annulla» subito dopo un'aggiunta alla lista che non è ancora partita: si toglie l'aggiunta dalla coda, e non serve
   * altro (nessun commit, nessuna traccia). Solo se niente è in volo (il salvataggio in corso potrebbe averla già presa),
   * se l'aggiunta non è «forse inviata» (un salvataggio l'ha già mandata a GitHub, ma la risposta si è persa; o è tornata
   * da IndexedDB riaprendo l'app: GitHub può averla già scritta) e se nessun'altra modifica in coda nomina quella voce.
   * Altrimenti, o se la copia del telefono non la lascia togliere, va in coda togliVoce (che la toglie anche da GitHub).
   */
  async annullaInCoda(op, args) {
    if (op !== 'togliVoce' || this.inVolo || !Array.isArray(args?.ids) || args.ids.length !== 1 || args.ids[0] !== args.id) return false;
    const i = this.coda.findIndex((v) => v.op === 'aggiungiVoce' && v.args?.voce?.id === args.id);
    const nomina = (v) => v.args?.id === args.id || (Array.isArray(v.args?.voci) && v.args.voci.some((x) => x?.id === args.id));
    if (i < 0 || this.coda[i].forseInviata || this.coda.slice(i + 1).some(nomina)) return false;
    const [via] = this.coda.splice(i, 1);
    const tolta = typeof via.n !== 'number' || await togli('coda', [via.n], this.tempi.DB).then(() => true, () => false);
    if (!tolta) return false; // resta anche sul telefono: dopo un riavvio l'aggiunta ripartirebbe, togliVoce la annulla
    this.emetti({ tipo: 'modificato' });
    return true;
  }

  programma(ritardo = 1200) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.svuota().catch(() => {});
    }, ritardo);
  }

  /**
   * Alla fine della finestra delle repliche in ritardo si ricontrolla l'elenco: un file che è tornato com'era (lo sha che
   * qui era superato: l'altro telefono che rimette la rucola com'era) arriva anche se nessuno chiede un aggiornamento
   * (nei Conti non c'è il controllo della Lista). Uno alla volta.
   */
  ricontrolla(ms) {
    clearTimeout(this.timerRicontrollo);
    this.timerRicontrollo = setTimeout(() => {
      this.timerRicontrollo = null;
      this.aggiorna({ condizionale: true }).catch(() => {});
    }, ms);
    this.timerRicontrollo?.unref?.(); // nelle prove (Node) non tiene vivo il processo
  }

  /**
   * Quanto aspettare prima di riprovare dopo l'errore e: senza rete 20 s; il limite di GitHub 2 minuti; gli altri (un
   * conflitto che resta, GitHub che risponde con un errore, un errore senza tipo) 20 s e poi il doppio a ogni errore di
   * fila, fino a 5 minuti: niente tentativi a vuoto ogni 20 s per sempre. Dopo un salvataggio riuscito si riparte da 20 s.
   */
  attesaDopo(e) {
    if (e?.tipo === 'rete') return RIPROVA.primo;
    if (e?.tipo === 'limite') return RIPROVA.limite;
    this.erroriDiFila += 1;
    return Math.min(RIPROVA.massimo, RIPROVA.primo * 2 ** (this.erroriDiFila - 1));
  }

  /** Le modifiche da salvare (quelle di una versione più nuova restano in coda per lei, ma non sono da salvare qui). */
  get inAttesa() {
    let n = 0;
    for (const v of this.coda) if (conosciuta(v.op)) n += 1;
    return n;
  }

  /**
   * Manda a GitHub le modifiche in coda: un commit per file. Un file che non si salva (un conflitto che resta, un file
   * rovinato) non ferma gli altri: lo scontrino dietro alle spunte si salva lo stesso. Se qualcosa resta, si riprova
   * (anche dopo un errore inatteso), salvo che serva chi usa l'app (la chiave, il permesso).
   */
  async svuota() {
    if (this.inVolo) return this.inVolo;
    if (!this.inAttesa) return undefined;
    this.emetti({ tipo: 'salvataggio' });
    this.inVolo = (async () => {
      try {
        const perFile = new Map();
        for (const v of this.coda) {
          if (!conosciuta(v.op)) continue; // di una versione più nuova: resta in coda per lei
          const nome = fileDi(v.op, v.args);
          if (!perFile.has(nome)) perFile.set(nome, []);
          perFile.get(nome).push(v);
        }
        let errore = null;
        for (const [nome, voci] of perFile) {
          try {
            await this.scriviFile(nome, voci);
          } catch (e) {
            if (!errore || (ERRORI_DI_TUTTI.has(e.tipo) && !ERRORI_DI_TUTTI.has(errore.tipo))) errore = e;
            if (ERRORI_DI_TUTTI.has(e.tipo)) break;
          }
        }
        if (errore) throw errore;
        this.ultimoErrore = null;
        this.erroriDiFila = 0;
        this.emetti({ tipo: 'salvato' });
      } catch (e) {
        this.ultimoErrore = e;
        this.emetti({ tipo: 'errore', errore: e });
        if (!ERRORI_FERMI.has(e.tipo)) this.programma(this.attesaDopo(e));
        throw e;
      } finally {
        this.inVolo = null;
        if (this.inAttesa && !this.timer && !this.ultimoErrore) this.programma(300);
      }
    })();
    return this.inVolo;
  }

  /**
   * Il file com'è su GitHub adesso (null se non c'è). Una lista.json che non si legge vale vuota (rovinato: il salvataggio
   * la riscrive anche se le modifiche non cambiano niente); un altro file che non si legge è un errore per quel file.
   */
  async leggiRemoto(nome) {
    try {
      const r = await this.api(`/repos/${this.repo}/contents/${CARTELLA}/${nome}?ref=${encodeURIComponent(this.ramo)}`);
      const b64 = r.encoding === 'base64' && r.content ? r.content : (await this.api(`/repos/${this.repo}/git/blobs/${r.sha}`)).content;
      const testo = daBase64(b64);
      try {
        return { sha: r.sha, dati: JSON.parse(testo) };
      } catch (err) {
        if (nome !== FILE_LISTA) throw new ErroreArchivio('altro', `${nome} su GitHub non si legge`);
        console.warn('lista.json su GitHub non si legge: la riscrivo partendo da una lista vuota', err);
        return { sha: r.sha, dati: fileVuoto(nome), rovinato: true };
      }
    } catch (e) {
      if (e.tipo === 'non-trovato') return null;
      throw e;
    }
  }

  async scriviFile(nome, voci) {
    for (let tentativo = 0; tentativo < 4; tentativo++) {
      const remoto = await this.leggiRemoto(nome);
      let dati = remoto ? remoto.dati : fileVuoto(nome);
      for (const v of voci) {
        try { dati = applica(dati, v.op, v.args); } catch (e) { console.warn('modifica scartata', v, e); }
      }
      const testo = testoFile(dati);
      if (remoto && !remoto.rovinato && testoFile(remoto.dati) === testo) {
        await this.registra(nome, remoto.sha, testo, dati, voci);
        return;
      }
      // da qui GitHub può scriverle anche se la risposta non arriva: sono «forse inviate» (vedi annullaInCoda)
      for (const v of voci) v.forseInviata = true;
      try {
        const r = await this.api(`/repos/${this.repo}/contents/${CARTELLA}/${nome}`, {
          method: 'PUT',
          body: JSON.stringify({
            message: messaggio(voci, this.chiScrive, this.nomi),
            content: aBase64(testo),
            branch: this.ramo,
            ...(remoto ? { sha: remoto.sha } : {}),
          }),
        });
        // lo sha su cui si è scritto è superato: un elenco in ritardo che lo mostra ancora non riporta indietro la copia
        if (remoto) this.supera(nome, remoto.sha);
        await this.registra(nome, r.content.sha, testo, dati, voci);
        return;
      } catch (e) {
        if (e.tipo === 'conflitto' || (e.tipo === 'altro' && e.stato === 422)) continue; // qualcuno ha scritto nel frattempo
        throw e;
      }
    }
    throw new ErroreArchivio('conflitto');
  }

  /**
   * Il file com'è adesso su GitHub, scritto da qui: con un PUT, oppure trovato già com'era voluto (la risposta a un
   * salvataggio di prima si era persa). In tutti e due i casi conta come scritto da questo telefono (un elenco in ritardo
   * che non lo ha ancora non lo toglie), e l'ETag dell'elenco di prima non vale più: con lui GitHub risponderebbe 304
   * anche quando l'altro telefono riporta il file com'era (stesso sha, stesso elenco), e la copia resterebbe indietro.
   */
  async registra(nome, sha, testo, dati, voci) {
    const vecchio = this.file.get(nome)?.sha;
    if (vecchio && vecchio !== sha) this.supera(nome, vecchio);
    this.scritti.set(nome, this.orologio());
    this.etagElenco = null;
    this.registrati += 1; // un aggiornamento in corso, con l'elenco di prima, non rimette il suo ETag
    this.file.set(nome, { sha, dati });
    await metti('file', { nome, sha, testo }, this.tempi.DB).catch(() => {});
    const chiavi = new Set(voci.map((v) => v.n));
    this.coda = this.coda.filter((v) => !chiavi.has(v.n));
    await togli('coda', [...chiavi].filter((k) => typeof k === 'number'), this.tempi.DB).catch(() => {});
  }
}
