// I dati stanno nel repository privato su GitHub (cartella dati/).
// Sul telefono restano una copia (IndexedDB), per aprire l'app subito e anche senza rete,
// e la coda delle modifiche, che parte appena possibile e sopravvive alla chiusura dell'app.

import { applica, fileDi, fileVuoto, messaggio } from './modifiche.js';

const API = 'https://api.github.com';
const CARTELLA = 'dati';
const FILE_FISSI = ['impostazioni.json', 'regole.json', 'catalogo.json', 'pagamenti.json'];
const CHIAVI = { token: 'spesa:token', repo: 'spesa:repo', ramo: 'spesa:ramo', chi: 'spesa:chi' };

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
  return { token, repo, ramo: leggiLocale(CHIAVI.ramo) || 'main', chi: leggiLocale(CHIAVI.chi) || '' };
}

export function salvaConfig(c) {
  scriviLocale(CHIAVI.token, c.token);
  scriviLocale(CHIAVI.repo, c.repo);
  scriviLocale(CHIAVI.ramo, c.ramo || 'main');
  if (c.chi !== undefined) scriviLocale(CHIAVI.chi, c.chi || null);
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
  if (db) { db.close(); db = null; }
  await new Promise((ok) => {
    const r = indexedDB.deleteDatabase('spesa');
    r.onsuccess = r.onerror = r.onblocked = () => ok();
  });
}

/** Link per collegare un altro telefono: la chiave viaggia nel frammento (#), che non va mai al server. */
export function linkCollegamento(base, c) {
  const json = JSON.stringify({ t: c.token, r: c.repo, b: c.ramo || 'main' });
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${base}#collega=${b64}`;
}

export function configDaLink(hash) {
  const m = /collega=([\w-]+)/.exec(hash || '');
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0)));
    const o = JSON.parse(json);
    if (!o.t || !o.r) return null;
    return { token: o.t, repo: o.r, ramo: o.b || 'main' };
  } catch {
    return null;
  }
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

async function tutti(store) {
  try {
    const d = await apriDb();
    return await new Promise((ok, ko) => {
      const r = d.transaction(store).objectStore(store).getAll();
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  } catch {
    return [];
  }
}

async function metti(store, valore) {
  const d = await apriDb();
  return new Promise((ok, ko) => {
    const t = d.transaction(store, 'readwrite');
    const r = t.objectStore(store).put(valore);
    let chiave;
    r.onsuccess = () => { chiave = r.result; };
    t.oncomplete = () => ok(chiave);
    t.onerror = () => ko(t.error);
  });
}

async function togli(store, chiavi) {
  const d = await apriDb();
  return new Promise((ok, ko) => {
    const t = d.transaction(store, 'readwrite');
    for (const k of chiavi) t.objectStore(store).delete(k);
    t.oncomplete = () => ok();
    t.onerror = () => ko(t.error);
  });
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

  async api(percorso, opzioni = {}) {
    let r;
    try {
      r = await fetch(API + percorso, {
        ...opzioni,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(opzioni.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch {
      throw new ErroreArchivio('rete');
    }
    if (r.ok) return r.status === 204 ? null : r.json();
    let corpo = {};
    try { corpo = await r.json(); } catch { /* corpo vuoto */ }
    const msg = corpo.message || '';
    if (r.status === 401) throw new ErroreArchivio('chiave', msg, 401);
    if (r.status === 403 || r.status === 429) {
      if (r.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg) || r.status === 429) throw new ErroreArchivio('limite', msg, r.status);
      throw new ErroreArchivio('permessi', msg, r.status);
    }
    if (r.status === 404) throw new ErroreArchivio('non-trovato', msg, 404);
    if (r.status === 409 || (r.status === 422 && /sha/i.test(msg))) throw new ErroreArchivio('conflitto', msg, r.status);
    throw new ErroreArchivio('altro', msg || `errore ${r.status}`, r.status);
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
    for (const f of await tutti('file')) {
      try { this.file.set(f.nome, { sha: f.sha, dati: JSON.parse(f.testo) }); } catch { /* copia rovinata: si riscarica */ }
    }
    this.coda = await tutti('coda');
    return this.file.size > 0;
  }

  /** Scarica da GitHub solo i file cambiati. */
  async aggiorna() {
    const elenco = await this.api(`/repos/${this.repo}/contents/${CARTELLA}?ref=${encodeURIComponent(this.ramo)}`);
    const voluti = elenco.filter((e) => e.type === 'file' && (FILE_FISSI.includes(e.name) || /^scontrini-[\w-]+\.json$/.test(e.name)));
    await Promise.all(voluti.map(async (e) => {
      if (this.file.get(e.name)?.sha === e.sha) return;
      const blob = await this.api(`/repos/${this.repo}/git/blobs/${e.sha}`);
      const testo = daBase64(blob.content);
      this.file.set(e.name, { sha: e.sha, dati: JSON.parse(testo) });
      await metti('file', { nome: e.name, sha: e.sha, testo }).catch(() => {});
    }));
    const remoti = new Set(voluti.map((e) => e.name));
    for (const nome of [...this.file.keys()]) {
      if (!remoti.has(nome)) {
        this.file.delete(nome);
        await togli('file', [nome]).catch(() => {});
      }
    }
    this.ultimoAggiornamento = new Date();
    this.ultimoErrore = null;
    this.emetti({ tipo: 'aggiornato' });
  }

  /** I dati come li vede l'app: quelli di GitHub più le modifiche ancora in coda. */
  vista() {
    const out = new Map();
    for (const [nome, f] of this.file) out.set(nome, f.dati);
    for (const { op, args } of this.coda) {
      const nome = fileDi(op, args);
      try { out.set(nome, applica(out.get(nome) ?? fileVuoto(nome), op, args)); } catch (e) { console.warn('modifica non applicabile', op, e); }
    }
    return out;
  }

  /** Nuova modifica: subito visibile, salvata sul telefono, mandata a GitHub tra poco. */
  async modifica(op, args) {
    fileDi(op, args); // controlla che l'operazione esista
    const voce = { op, args, quando: Date.now() };
    try {
      voce.n = await metti('coda', voce);
    } catch {
      voce.n = `m${Date.now()}${Math.random()}`; // senza IndexedDB resta in memoria
    }
    this.coda.push(voce);
    this.emetti({ tipo: 'modificato' });
    this.programma();
  }

  programma(ritardo = 1200) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.svuota().catch(() => {});
    }, ritardo);
  }

  get inAttesa() {
    return this.coda.length;
  }

  /** Manda a GitHub le modifiche in coda: un commit per file. */
  async svuota() {
    if (this.inVolo) return this.inVolo;
    if (!this.coda.length) return undefined;
    this.emetti({ tipo: 'salvataggio' });
    this.inVolo = (async () => {
      try {
        const perFile = new Map();
        for (const v of this.coda) {
          const nome = fileDi(v.op, v.args);
          if (!perFile.has(nome)) perFile.set(nome, []);
          perFile.get(nome).push(v);
        }
        for (const [nome, voci] of perFile) await this.scriviFile(nome, voci);
        this.ultimoErrore = null;
        this.emetti({ tipo: 'salvato' });
      } catch (e) {
        this.ultimoErrore = e;
        this.emetti({ tipo: 'errore', errore: e });
        if (['rete', 'limite', 'altro', 'conflitto'].includes(e.tipo)) this.programma(e.tipo === 'limite' ? 120000 : 20000);
        throw e;
      } finally {
        this.inVolo = null;
        if (this.coda.length && !this.timer && !this.ultimoErrore) this.programma(300);
      }
    })();
    return this.inVolo;
  }

  async leggiRemoto(nome) {
    try {
      const r = await this.api(`/repos/${this.repo}/contents/${CARTELLA}/${nome}?ref=${encodeURIComponent(this.ramo)}`);
      const b64 = r.encoding === 'base64' && r.content ? r.content : (await this.api(`/repos/${this.repo}/git/blobs/${r.sha}`)).content;
      return { sha: r.sha, dati: JSON.parse(daBase64(b64)) };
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
      if (remoto && testoFile(remoto.dati) === testo) {
        await this.registra(nome, remoto.sha, testo, dati, voci);
        return;
      }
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
        await this.registra(nome, r.content.sha, testo, dati, voci);
        return;
      } catch (e) {
        if (e.tipo === 'conflitto' || (e.tipo === 'altro' && e.stato === 422)) continue; // qualcuno ha scritto nel frattempo
        throw e;
      }
    }
    throw new ErroreArchivio('conflitto');
  }

  async registra(nome, sha, testo, dati, voci) {
    this.file.set(nome, { sha, dati });
    await metti('file', { nome, sha, testo }).catch(() => {});
    const chiavi = new Set(voci.map((v) => v.n));
    this.coda = this.coda.filter((v) => !chiavi.has(v.n));
    await togli('coda', [...chiavi].filter((k) => typeof k === 'number')).catch(() => {});
  }
}
