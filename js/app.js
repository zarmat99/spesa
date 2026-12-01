// Avvio, navigazione e stato dell'app.

import { h, icona, messaggio, chiudiFoglio } from './dom.js';
import { Archivio, leggiConfig, salvaConfig, dimenticaChiave, leggiChi } from './archivio.js';
import { preparaTooltip, nascondiTip } from './grafici.js';
import { daFare } from './modello.js';
import { vistaRiepilogo } from './viste/riepilogo.js';
import { vistaTipica } from './viste/tipica.js';
import { vistaScontrini, vistaScontrino } from './viste/scontrini.js';
import { vistaProdotti } from './viste/prodotti.js';
import { vistaAggiungi } from './viste/aggiungi.js';
import { vistaImpostazioni } from './viste/impostazioni.js';
import { vistaBenvenuto } from './viste/benvenuto.js';
import { giorniA } from './viste/password.js';

const app = {
  archivio: null,
  config: null,
  ui: { periodo: 'tutto', tipicaChi: 'lui', prodottiFiltro: 'tutti', prodottiCerca: '' },
  bozza: null,
  rottaPrecedente: null,
  daDove: null, // la pagina dell'app da cui si è arrivati (la freccia "indietro" ci torna con history.back())
  testata: null, // titolo e opzioni della testata di adesso, per ridisegnare solo lei
  salvatoAlle: 0, // quando è finito l'ultimo salvataggio: "Salvato" si legge per qualche secondo, poi resta l'icona
  timerSalvato: null,
  caricamento: true,
  errore: null,
  stato: 'pronto', // pronto | salvataggio | errore
};

const QUIETE = 4000; // dopo un salvataggio "Salvato" resta scritto per 4 s; poi, se va tutto bene, solo l'icona
const ORA_MINUTI = { hour: '2-digit', minute: '2-digit' };

const NOMI_PREDEFINITI = { lui: 'Lui', lei: 'Lei' };

function datiCorrenti() {
  const v = app.archivio.vista();
  const imp = v.get('impostazioni.json') || {};
  const cat = v.get('catalogo.json') || {};
  const pag = v.get('pagamenti.json') || {};
  const persone = {};
  for (const k of ['lui', 'lei']) persone[k] = { nome: imp.persone?.[k]?.nome || NOMI_PREDEFINITI[k] };
  return {
    persone,
    regole: v.get('regole.json')?.regole || {},
    regoleLidl: v.get('regole.json')?.lidl || {}, // di chi è (una persona o ½) scelto sui prodotti Lidl non ancora comprati
    catalogo: cat.prodotti || {},
    categorie: cat.categorie || [],
    metodi: pag.metodi || {},
    rimborsi: pag.rimborsi || [],
    scontrini: [...v.entries()].filter(([n]) => n.startsWith('scontrini-')).flatMap(([, d]) => d.scontrini || []),
    lidl: v.get('offerte-lidl.json') || null, // prodotti e offerte dal sito Lidl (solo lettura)
    lidlStorico: v.get('storico-lidl.json')?.prodotti || [], // la spesa vista sul sito nelle settimane passate
    foto: v.get('foto-prodotti.json')?.foto || {}, // foto dei prodotti degli scontrini (dal negozio Lidl su Everli)
    alimentari: v.get('alimentari.json') || null, // valori nutrizionali, allergeni, ingredienti (Open Food Facts e tabella Ciqual)
  };
}

function contesto() {
  const dati = datiCorrenti();
  if (app.archivio) {
    app.archivio.nomi = { lui: dati.persone.lui.nome, lei: dati.persone.lei.nome };
    if (app.config?.chi) app.archivio.chiScrive = dati.persone[app.config.chi]?.nome || app.config.chi;
  }
  return {
    dati,
    ui: app.ui,
    app,
    archivio: app.archivio,
    config: app.config,
    nome: (chi) => {
      if (chi === 'diviso') return 'Diviso';
      if (chi === 'nessuno' || !chi) return 'Da assegnare';
      return dati.persone[chi]?.nome || NOMI_PREDEFINITI[chi] || chi;
    },
    modifica: async (op, args) => {
      await app.archivio.modifica(op, args);
    },
    vai: (rotta) => {
      if (location.hash === rotta) disegna(); else location.hash = rotta;
    },
    ridisegna: () => disegna(),
    aggiorna: () => aggiornaDaGitHub(true),
  };
}

// ---------- rotte ----------

const PAGINE = [
  { rotta: '#/', titolo: 'Riepilogo', icona: 'casa' },
  { rotta: '#/tipica', titolo: 'Spesa tipica', breve: 'Tipica', icona: 'tipica' },
  { rotta: '#/aggiungi', titolo: 'Aggiungi', icona: 'piu', centrale: true },
  { rotta: '#/scontrini', titolo: 'Scontrini', icona: 'scontrini' },
  { rotta: '#/prodotti', titolo: 'Prodotti', icona: 'prodotti' },
];

function rottaAttuale() {
  const r = location.hash || '#/';
  if (r.startsWith('#/scontrino/')) return { nome: 'scontrino', id: decodeURIComponent(r.slice('#/scontrino/'.length)), pagina: '#/scontrini' };
  if (r === '#/offerte') return { nome: 'prodotti', pagina: '#/prodotti' }; // indirizzo della 1.5: ora è tutto in Prodotti
  const nomi = { '#/': 'riepilogo', '#/tipica': 'tipica', '#/aggiungi': 'aggiungi', '#/scontrini': 'scontrini', '#/prodotti': 'prodotti', '#/impostazioni': 'impostazioni' };
  return { nome: nomi[r] || 'riepilogo', pagina: nomi[r] ? r : '#/' };
}

// ---------- disegno ----------

const radice = () => document.getElementById('app');

/**
 * Lo stato del salvataggio, in alto a destra. Quando va tutto bene è solo un'icona (la parola resta per chi
 * usa un lettore di schermo, l'ora nel title); le parole compaiono quando servono: "Salvato" per 4 s
 * dopo un salvataggio, "Salvo…", "Offline", "Non salvato".
 */
function statoSalvataggio() {
  const n = app.archivio?.inAttesa || 0;
  if (app.stato === 'errore' && app.archivio?.ultimoErrore) {
    const e = app.archivio.ultimoErrore;
    const rete = e.tipo === 'rete';
    return h('button', { type: 'button', class: `stato ${rete ? 'offline' : 'errore'}`, onClick: () => messaggio(e.message, rete ? 'info' : 'errore', 6000) },
      icona(rete ? 'offline' : 'avviso'), h('span', {}, rete ? `Offline${n ? ` · ${n} da salvare` : ''}` : 'Non salvato'));
  }
  if (app.stato === 'salvataggio' || n) return h('span', { class: 'stato attesa' }, icona('nuvola'), h('span', {}, 'Salvo…'));
  const aggiornato = app.archivio?.ultimoAggiornamento?.getTime() || 0;
  if (!app.salvatoAlle && !aggiornato) return null;
  if (app.salvatoAlle && Date.now() - app.salvatoAlle < QUIETE) return h('span', { class: 'stato' }, icona('nuvolaOk'), h('span', {}, 'Salvato'));
  const salvato = app.salvatoAlle >= aggiornato;
  const quando = new Date(salvato ? app.salvatoAlle : aggiornato).toLocaleTimeString('it-IT', ORA_MINUTI);
  return h('span', { class: 'stato quieto', title: `${salvato ? 'Salvato' : 'Aggiornato'} alle ${quando}` }, icona('nuvolaOk'), h('span', {}, 'Salvato'));
}

/**
 * La testata: titolo, stato del salvataggio, ingranaggio. indietro: indirizzo di riserva della freccia
 * (dettaglio di uno scontrino, Impostazioni); se l'app conosce la pagina di prima, la freccia ci torna.
 */
function testata(titolo, { indietro = null, ingranaggio = true } = {}) {
  return h('header', { class: `testata${indietro ? ' con-indietro' : ''}` },
    indietro ? h('a', {
      href: indietro, class: 'bottone-icona indietro', 'aria-label': 'Indietro',
      // la pagina di prima può essere '' (l'app aperta senza #): vale anche quella
      onClick: (e) => { if (app.daDove != null) { e.preventDefault(); history.back(); } },
    }, icona('indietro')) : null,
    h('h1', {}, titolo),
    h('div', { class: 'testata-destra' },
      statoSalvataggio(),
      ingranaggio ? h('a', { href: '#/impostazioni', class: 'bottone-icona', 'aria-label': 'Impostazioni' }, icona('impostazioni')) : null));
}

/** Ridisegna solo la testata (per esempio mentre si scrive in un campo). false se non c'è. */
function rifaiTestata() {
  const vecchia = radice()?.querySelector('header.testata');
  if (!vecchia || !app.testata) return false;
  vecchia.replaceWith(testata(app.testata.titolo, app.testata.opzioni));
  return true;
}

const muoviPiano = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function barraPagine(attiva, ctx) {
  const df = daFare(ctx.dati);
  return h('nav', { class: 'pagine', 'aria-label': 'Pagine' }, PAGINE.map((p) => h('a', {
    href: p.rotta,
    class: `${p.centrale ? 'centrale' : ''}${p.rotta === attiva ? ' attiva' : ''}`,
    'aria-current': p.rotta === attiva ? 'page' : null,
    // toccare la pagina in cui si è riporta in cima (da un dettaglio, invece, si va alla sua pagina)
    onClick: (e) => {
      if ((location.hash || '#/') !== p.rotta) return;
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: muoviPiano() ? 'auto' : 'smooth' });
    },
  },
  h('span', { class: 'pagine-icona' }, icona(p.icona),
    p.rotta === '#/prodotti' && df.prodotti.length ? h('span', { class: 'bollino', 'aria-label': `${df.prodotti.length} da assegnare` }, String(df.prodotti.length)) : null),
  h('span', { class: 'pagine-testo' }, p.breve || p.titolo))));
}

/**
 * La pagina dell'app da cui si è arrivati: la freccia "indietro" ci torna con history.back(). Si scrive nella voce
 * della cronologia, così vale anche tornando avanti e indietro o dopo un ricaricamento; aperta da fuori
 * (un collegamento, la prima apertura) non c'è, e la freccia va alla pagina di riserva.
 */
function ricordaDaDove() {
  const voce = history.state;
  if (voce && typeof voce === 'object' && 'daDove' in voce) {
    app.daDove = voce.daDove;
    return;
  }
  app.daDove = app.rottaPrecedente;
  try { history.replaceState({ ...(voce && typeof voce === 'object' ? voce : {}), daDove: app.daDove }, ''); } catch { /* senza cronologia resta il collegamento */ }
}

export function disegna() {
  nascondiTip();
  const el = radice();
  if (!app.config) {
    el.replaceChildren(vistaBenvenuto({ collega: collegaNuovo }));
    return;
  }
  if (app.caricamento && !app.archivio?.file.size) {
    el.replaceChildren(h('div', { class: 'attesa-grande' }, h('div', { class: 'girella', 'aria-hidden': 'true' }), h('p', {}, 'Scarico i dati…')));
    return;
  }
  if (app.errore && !app.archivio?.file.size) {
    el.replaceChildren(h('div', { class: 'vista errore-grande' },
      h('h1', {}, 'Non riesco a scaricare i dati'),
      h('p', {}, app.errore.message),
      h('div', { class: 'azioni' },
        h('button', { type: 'button', class: 'bottone primario', onClick: () => aggiornaDaGitHub(true) }, 'Riprova'),
        h('a', { href: '#/impostazioni', class: 'bottone secondario' }, 'Impostazioni'))));
    return;
  }

  const r = rottaAttuale();
  const ctx = contesto();
  let vista, titolo, opzioni = {};
  switch (r.nome) {
    case 'tipica': titolo = 'Spesa tipica'; vista = vistaTipica(ctx); break;
    case 'scontrini': titolo = 'Scontrini'; vista = vistaScontrini(ctx); break;
    case 'scontrino': titolo = 'Scontrino'; opzioni = { indietro: '#/scontrini' }; vista = vistaScontrino(ctx, r.id); break;
    case 'prodotti': titolo = 'Prodotti'; vista = vistaProdotti(ctx); break;
    case 'aggiungi': titolo = 'Aggiungi'; vista = vistaAggiungi(ctx); break;
    // le Impostazioni sono questa pagina: niente ingranaggio, la freccia torna indietro
    case 'impostazioni': titolo = 'Impostazioni'; opzioni = { indietro: '#/', ingranaggio: false }; vista = vistaImpostazioni(ctx); break;
    default: titolo = 'Spesa'; vista = vistaRiepilogo(ctx);
  }
  const stessa = app.rottaPrecedente === location.hash;
  if (!stessa) ricordaDaDove();
  const y = window.scrollY;
  const attivo = document.activeElement?.id;
  app.testata = { titolo, opzioni };
  el.replaceChildren(testata(titolo, opzioni), h('main', { id: 'contenuto' }, vista), barraPagine(r.pagina, ctx));
  if (stessa) {
    window.scrollTo(0, y);
    if (attivo) document.getElementById(attivo)?.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, 0);
    chiudiFoglio();
  }
  app.rottaPrecedente = location.hash;
  document.title = titolo === 'Spesa' ? 'Spesa' : `${titolo} · Spesa`;
}

// ---------- dati ----------

async function aggiornaDaGitHub(avvisa = false) {
  if (!app.archivio) return;
  try {
    await app.archivio.aggiorna();
    app.errore = null;
    if (app.archivio.inAttesa) app.archivio.svuota().catch(() => {});
    if (avvisa) messaggio('Dati aggiornati', 'ok');
  } catch (e) {
    // come in Casa: chiave non valida (401) o che non vede più i dati (404) -> si torna alla password
    if (e.tipo === 'chiave' || e.tipo === 'non-trovato') {
      tornaAllIngresso();
      return;
    }
    app.errore = e;
    app.stato = 'errore';
    app.archivio.ultimoErrore = e;
    if (avvisa || !app.archivio.file.size) messaggio(e.message, 'errore', 6000);
  } finally {
    app.caricamento = false;
    if (app.config) disegna();
  }
}

function tornaAllIngresso() {
  dimenticaChiave();
  app.config = null;
  app.archivio = null;
  app.errore = null;
  history.replaceState(null, '', location.pathname + location.search);
  disegna();
}

/** Come in Casa: avviso quando la chiave scade entro 7 giorni (o è già scaduta). */
function avvisoScadenza(config) {
  const g = giorniA(config?.scadenza);
  if (g === null || g > 7) return;
  messaggio(g < 0 ? 'La chiave è scaduta: rinnovala nelle impostazioni.' : `La chiave scade ${g ? `tra ${g} giorni` : 'oggi'}: rinnovala nelle impostazioni.`, 'info', 8000);
}

/**
 * Ridisegno chiesto da un evento in sottofondo (salvataggio, aggiornamento):
 * se si sta scrivendo in un campo, aggiorno solo la testata e ridisegno dopo.
 */
function disegnaDaEvento() {
  const attivo = document.activeElement;
  if (attivo && radice().contains(attivo) && attivo.matches('input, textarea, select')) {
    rifaiTestata();
    if (!app.rinviato) {
      app.rinviato = true;
      attivo.addEventListener('blur', () => { app.rinviato = false; setTimeout(disegna, 0); }, { once: true });
    }
    return;
  }
  disegna();
}

async function avviaArchivio(config) {
  app.config = config;
  app.archivio = new Archivio(config);
  app.archivio.on((ev) => {
    if (ev.tipo === 'salvataggio') {
      // comincia il salvataggio: i dati sono gli stessi, cambia solo la scritta in alto
      app.stato = 'salvataggio';
      if (rifaiTestata()) return;
    }
    if (ev.tipo === 'salvato') {
      // "Salvato" si legge per qualche secondo, poi resta solo l'icona (cambia solo la testata)
      app.salvatoAlle = Date.now();
      clearTimeout(app.timerSalvato);
      app.timerSalvato = setTimeout(() => { if (app.stato === 'pronto') rifaiTestata(); }, QUIETE + 100);
    }
    if (ev.tipo === 'salvato' || ev.tipo === 'aggiornato') app.stato = 'pronto';
    if (ev.tipo === 'errore') {
      app.stato = 'errore';
      if (ev.errore.tipo !== 'rete') messaggio(ev.errore.message, 'errore', 6000);
    }
    disegnaDaEvento();
  });
  app.caricamento = true;
  const locale = await app.archivio.caricaLocale();
  if (locale) app.caricamento = false;
  disegna();
  await aggiornaDaGitHub(false);
}

/** Entrata riuscita (password giusta o spesa appena configurata): la chiave resta su questo telefono. */
async function collegaNuovo(config) {
  const completa = { ...config, chi: leggiChi() };
  salvaConfig(completa);
  location.hash = '#/';
  await avviaArchivio(completa);
  avvisoScadenza(completa);
}

// ---------- avvio ----------

async function avvia() {
  preparaTooltip();
  window.addEventListener('hashchange', () => disegna());

  document.addEventListener('visibilitychange', () => {
    if (!app.archivio) return;
    if (document.visibilityState === 'hidden') {
      app.archivio.svuota().catch(() => {});
    } else {
      const vecchio = !app.archivio.ultimoAggiornamento || Date.now() - app.archivio.ultimoAggiornamento > 60000;
      if (vecchio) aggiornaDaGitHub(false);
    }
  });
  window.addEventListener('online', () => {
    if (!app.archivio) return;
    if (app.archivio.inAttesa) app.archivio.svuota().catch(() => {});
    aggiornaDaGitHub(false);
  });

  const config = leggiConfig();
  if (!config) {
    app.config = null;
    disegna();
    return;
  }
  await avviaArchivio(config);
  avvisoScadenza(config);
}

// ---------- aggiornamenti dell'app (service worker) ----------

function registraServiceWorker() {
  // i service worker vivono solo in un contesto sicuro: https (GitHub Pages) o il computer stesso (collaudi)
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  // Si ricarica solo quando lo chiede chi usa l'app ("tocca per aggiornare"): alla prima apertura
  // il service worker prende il controllo della pagina, e ricaricare lì cancellerebbe quello che si sta scrivendo.
  let aggiornamentoChiesto = false;
  // È una versione nuova solo se la pagina era già servita da una versione precedente. Non basta guardare
  // "controller" quando il service worker arriva a "installed": Safari (WebKit), alla prima apertura, dà il
  // controllo della pagina prima di dire "installed", e l'app offriva una "nuova versione" che non c'era.
  const eraControllata = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const offri = (sw) => {
      if (document.querySelector('.nuova-versione')) return;
      const b = h('button', {
        type: 'button', class: 'nuova-versione',
        onClick: () => { aggiornamentoChiesto = true; sw.postMessage('aggiorna'); },
      }, icona('aggiorna'), h('span', {}, 'Nuova versione: tocca per aggiornare'));
      document.body.append(b);
    };
    if (reg.waiting && navigator.serviceWorker.controller) offri(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const nuovo = reg.installing;
      nuovo?.addEventListener('statechange', () => {
        if (nuovo.state === 'installed' && eraControllata) offri(nuovo);
      });
    });
  }).catch(() => {});
  let ricaricato = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (ricaricato || !aggiornamentoChiesto) return;
    ricaricato = true;
    location.reload();
  });
}

avvia();
registraServiceWorker();

export { app };
