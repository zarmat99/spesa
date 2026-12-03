// Avvio dell'app: l'ingresso con la password (logica di Casa), l'archivio (i dati su GitHub, la copia e la coda sul
// telefono), il disegno delle pagine (rotte, testata e barra stanno in guscio.js), gli aggiornamenti (service worker).

import { h, icona, messaggio, chiudiFoglio, bottone } from './dom.js';
import { Archivio, leggiConfig, salvaConfig, dimenticaChiave, leggiChi, salvaChi, cancellaTutto, testoFile } from './archivio.js';
import { statoChiaveCifrata } from './cifra.js';
import { preparaTooltip, nascondiTip } from './grafici.js';
import { rottaDa, disegnaPagina, seguiScorrimento, testata } from './guscio.js';
import { vistaIngresso } from './viste/ingresso.js';
import { vuoto } from './viste/comuni.js';
import { spesaInCorso, spegniSchermo } from './viste/lista.js';
import { listaNormale } from './modifiche-lista.js';
import * as accesso from './accesso.js';
import { VERSIONE } from './versione.js';

const app = {
  archivio: null,
  config: null,
  ui: { periodo: 'tutto', tipicaChi: 'lui', prodottiFiltro: 'tutti', prodottiCerca: '', prodottiCategoria: '', prodottiSconti: false },
  bozza: null, // lo scontrino in lettura o in revisione: resta in memoria cambiando pagina («Riprendi lo scontrino»)
  ultimaAggiunta: null, // { id, quando }: la spesa appena salvata lampeggia una volta nei Conti
  rottaPrecedente: null,
  daDove: null, // la pagina dell'app da cui si è arrivati (la freccia «indietro» ci torna con history.back())
  inCima: false, // la prossima pagina si apre in cima anche tornando indietro (dopo il salvataggio di uno scontrino)
  salvatoAlle: 0, // quando è finito l'ultimo salvataggio: «Salvato» si legge per qualche secondo, poi resta l'icona
  timerSalvato: null,
  caricamento: true,
  errore: null,
  stato: 'pronto', // pronto | salvataggio | errore
  rinviato: false,
  ingresso: false, // la pagina d'ingresso è già in vista (non si rifà: si perderebbe quello che si sta scrivendo)
  motivo: null, // perché si è tornati all'ingresso: 'chiave' se GitHub ha rifiutato la chiave
  firma: null, // i dati dell'ultimo disegno: se dopo un salvataggio sono gli stessi, si rifà solo la testata
  senzaRete: false, // l'ultimo disegno era senza rete (in negozio la pagina lo dice: se cambia, si rifà)
  erroreDetto: null, // l'errore di salvataggio già detto in rosso: lo stesso, ripetuto a ogni tentativo, non si ridice
};

const QUIETE = 4000; // dopo un salvataggio «Salvato» resta scritto per 4 s; poi, se va tutto bene, solo l'icona
const NOMI_PREDEFINITI = { lui: 'Lui', lei: 'Lei' };
const scorrimenti = new Map(); // indirizzo -> dove si era: tornando indietro si riprende da lì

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
    // la lista della spesa (3.1): non c'è finché non si aggiunge la prima voce. Letta con tolleranza: una voce scritta male
    // (a mano, o rovinata) si salta invece di rompere le pagine
    lista: v.get('lista.json') ? listaNormale(v.get('lista.json')) : null,
  };
}

/** Lo stato del salvataggio per la testata. */
function statoAttuale() {
  return {
    stato: app.stato,
    inAttesa: app.archivio?.inAttesa || 0,
    errore: app.archivio?.ultimoErrore || null,
    salvatoAlle: app.salvatoAlle,
    aggiornatoAlle: app.archivio?.ultimoAggiornamento?.getTime() || 0,
  };
}

// ---------- uscire da una pagina come con «indietro» ----------

/**
 * Torna alla pagina di prima con la cronologia, se si è arrivati da una pagina dell'app; altrimenti va a quella di
 * riserva sostituendo la voce (la pagina lasciata non resta nella cronologia: lo scontrino tolto, il flusso chiuso).
 */
function esci(riserva = '#/', { inCima = false } = {}) {
  if (inCima) app.inCima = true;
  if (app.daDove != null) history.back();
  else location.replace(riserva);
}

function scaricaCopia() {
  const tutto = {};
  for (const [nome, d] of app.archivio.vista()) tutto[nome] = d;
  const blob = new Blob([testoFile(tutto)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `spesa-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function scollega() {
  await cancellaTutto();
  location.hash = '';
  location.reload();
}

/** Senza rete adesso (l'ultimo salvataggio non è partito per la rete): in negozio la scheda lo dice. */
const senzaReteOra = () => app.stato === 'errore' && app.archivio?.ultimoErrore?.tipo === 'rete';
/** In negozio la pagina dice se manca la rete: quando cambia, si rifà la pagina e non solo la testata. */
const reteCambiata = () => rottaDa(location.hash).nome === 'negozio' && senzaReteOra() !== app.senzaRete;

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
    versione: VERSIONE,
    // in negozio: «Senza rete: le spunte restano sul telefono e partono quando torna»
    senzaRete: senzaReteOra(),
    ora: () => new Date(),
    nome: (chi) => {
      if (chi === 'diviso') return 'Diviso';
      if (chi === 'nessuno' || !chi) return 'Da assegnare';
      return dati.persone[chi]?.nome || NOMI_PREDEFINITI[chi] || chi;
    },
    modifica: async (op, args) => {
      await app.archivio.modifica(op, args);
    },
    vai: (rotta) => {
      if ((location.hash || '#/') === rotta) disegna(); else location.hash = rotta;
    },
    indietro: (riserva) => esci(riserva),
    esci,
    ridisegna: () => disegna(),
    // per quello che arriva da solo (una lettura finita o fallita mentre si è altrove): non mentre si scrive
    ridisegnaInSottofondo: () => disegnaDaEvento(),
    aggiorna: () => aggiornaDaGitHub(true),
    salvaChi: (chi) => {
      salvaChi(chi);
      app.config.chi = chi;
      if (app.archivio) app.archivio.chiScrive = dati.persone[chi]?.nome || chi;
    },
    scaricaCopia,
    scollega,
    accesso: {
      nomi: () => accesso.nomiRepo(),
      cambiaPassword: (password) => accesso.cambiaPassword(app.config, password),
      rinnova: async (d) => {
        const nuova = await accesso.rinnova(d);
        Object.assign(app.config, { token: nuova.token, scadenza: nuova.scadenza || '' });
        app.archivio.token = nuova.token;
        salvaConfig(app.config);
      },
    },
  };
}

// ---------- disegno ----------

const radice = () => document.getElementById('app');

function attesa(testo) {
  return h('div', { class: 'attesa-grande' }, h('div', { class: 'girella', 'aria-hidden': 'true' }), h('p', {}, testo));
}

/**
 * La pagina dell'app da cui si è arrivati: la freccia «indietro» ci torna con history.back(). Si scrive nella voce
 * della cronologia, così vale anche tornando avanti e indietro o dopo un ricaricamento; aperta da fuori
 * (un collegamento, la prima apertura) non c'è, e la freccia va alla pagina di riserva.
 * true se la voce era già stata vista: si sta tornando (indietro o avanti) a una pagina di prima.
 */
function ricordaDaDove() {
  const voce = history.state;
  if (voce && typeof voce === 'object' && 'daDove' in voce) {
    app.daDove = voce.daDove;
    return true;
  }
  app.daDove = app.rottaPrecedente;
  try { history.replaceState({ ...(voce && typeof voce === 'object' ? voce : {}), daDove: app.daDove }, ''); } catch { /* senza cronologia resta il collegamento */ }
  return false;
}

// i file che l'app scrive (piccoli): per sapere se i dati sono cambiati si confronta il contenuto; gli altri (offerte,
// storico, foto, valori alimentari: li scrive GitHub Actions) bastano i loro sha
const SCRITTI = /^(impostazioni|regole|catalogo|pagamenti|lista|scontrini-[\w-]+)\.json$/;
function firmaDati() {
  if (!app.archivio) return null;
  const parti = [];
  for (const [nome, d] of app.archivio.vista()) parti.push(nome, SCRITTI.test(nome) ? JSON.stringify(d) : app.archivio.file.get(nome)?.sha || '');
  return parti.join('\n');
}

export function disegna() {
  nascondiTip();
  app.rinviato = false; // un disegno intero vale anche per i ridisegni rimandati
  const el = radice();
  if (!app.config) {
    mostraIngresso();
    return;
  }
  const r = rottaDa(location.hash);
  if (app.caricamento && !app.archivio?.file.size) {
    document.body.classList.add('senza-nav');
    el.replaceChildren(attesa('Scarico i dati…'));
    return;
  }
  // senza dati si possono aprire solo le Impostazioni (per rinnovare la chiave o scollegare il browser)
  if (app.errore && !app.archivio?.file.size && r.nome !== 'impostazioni') {
    document.body.classList.add('senza-nav');
    el.replaceChildren(h('main', { id: 'contenuto', class: 'vista senza-nav' },
      vuoto('Non riesco a scaricare i dati', app.errore.message, h('div', { class: 'azioni centro' },
        bottone('Riprova', () => aggiornaDaGitHub(true), { tipo: 'primario', icona: 'aggiorna' }),
        h('a', { href: '#/impostazioni', class: 'bottone secondario' }, 'Impostazioni')), 'offline')));
    document.title = 'Spesa';
    app.rottaPrecedente = null;
    return;
  }

  const stessa = app.rottaPrecedente === location.hash;
  // l'errore di una lettura fallita si vede una volta (nella scelta, o nei Conti se si era altrove): visto, cambiando
  // pagina non resta per la prossima volta
  if (!stessa && r.nome !== 'aggiungi' && app.bozza?.fase === 'scelta' && app.bozza.visto) app.bozza = null;
  let y = null;
  if (!stessa) {
    // si lascia una pagina: si ricorda dove si era, per ritrovarla tornando indietro
    if (app.rottaPrecedente != null) scorrimenti.set(app.rottaPrecedente || '#/', window.scrollY);
    const tornato = ricordaDaDove();
    chiudiFoglio();
    if (tornato && !app.inCima) y = scorrimenti.get(location.hash || '#/') ?? null;
  }
  app.inCima = false;
  disegnaPagina(el, r, contesto(), statoAttuale(), { stessa, y });
  app.rottaPrecedente = location.hash;
  app.firma = firmaDati();
  app.giorno = giornoDi();
  app.senzaRete = senzaReteOra();
}

// il giorno dell'ultimo disegno: le pagine dicono «oggi», «Fino a lun 1 dic», i giorni alla scadenza della chiave.
// Il giorno dopo vanno rifatte anche se i dati sono gli stessi
const giornoDi = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
/** La pagina disegnata vale ancora: stessi dati e stesso giorno (allora basta rifare la testata). */
const paginaValida = () => firmaDati() === app.firma && giornoDi() === app.giorno;

/**
 * Ridisegna solo la testata (lo stato del salvataggio). false se non c'è. Col dito (o il mouse) giù aspetta la fine del
 * tocco: la X del negozio o la freccia rifatte sotto il puntatore perderebbero il clic.
 */
function rifaiTestata() {
  const vecchia = radice()?.querySelector('header.barra');
  if (!vecchia || !app.config || !app.archivio) return false;
  if (premutoDaPoco()) { dopoIlToccoUnaVolta('testata', rifaiTestata); return true; }
  vecchia.replaceWith(testata(rottaDa(location.hash), contesto(), statoAttuale()));
  return true;
}

// dove si scrive: rifare la pagina perderebbe tasti, cursore o tastiera (su iPhone). Un menu a tendina o un pulsante
// con il fuoco non contano: su Safari il fuoco resta sul menu dei filtri anche dopo, e i ridisegni resterebbero fermi
const SI_SCRIVE = 'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="password"], input[type="email"], input[type="number"], input[type="tel"], input[type="url"]';

/**
 * Ridisegno chiesto da un evento in sottofondo (modifica, salvataggio, aggiornamento, una lettura finita):
 * se si sta scrivendo in un campo della pagina, aggiorno solo la testata e ridisegno quando il campo lascia il fuoco
 * (o al prossimo disegno intero, che azzera il rinvio: anche se il campo sparisce senza perdere il fuoco).
 * Un campo che il ridisegno lascia com'è (data-resta: «Aggiungi alla lista…», lo stesso nodo da un disegno all'altro)
 * non ferma niente: la pagina sotto si rifà (la voce appena aggiunta compare) e il campo non perde niente.
 */
function disegnaDaEvento() {
  // il dito (o il mouse) è giù: il ridisegno in sottofondo aspetta la fine del tocco. Rifatto sotto il puntatore, il nodo
  // premuto sarebbe un altro, e con il mouse il clic andrebbe perso (con il dito no: vale il punto in cui si alza)
  if (premutoDaPoco()) { dopoIlToccoUnaVolta('pagina', disegnaDaEvento); return; }
  const attivo = document.activeElement;
  if (attivo && radice().contains(attivo) && attivo.matches(SI_SCRIVE) && !attivo.closest('[data-resta]')) {
    rifaiTestata();
    if (!app.rinviato) {
      app.rinviato = true;
      attivo.addEventListener('blur', () => {
        if (!app.rinviato) return; // nel frattempo c'è stato un disegno intero
        dopoIlTocco(() => {
          if (!app.rinviato) return; // il tocco ha già fatto un disegno intero (per esempio una voce della barra)
          app.rinviato = false;
          disegna();
        });
      }, { once: true });
    }
    return;
  }
  disegna();
}

// Il campo perde il fuoco perché si tocca altrove (una voce della barra, un pulsante): il ridisegno rimandato aspetta la
// fine del tocco. Fatto tra la pressione e il rilascio, rifarebbe il nodo sotto il dito e il tocco andrebbe perso.
let premutoOra = false;
let premutoDal = 0;
for (const [tipo, giu] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) {
  document.addEventListener(tipo, () => { premutoOra = giu; if (giu) premutoDal = Date.now(); }, { capture: true, passive: true });
}
// giù da più di 5 s vuol dire un rilascio perso (il mouse lasciato fuori dalla finestra): i ridisegni non restano fermi
const premutoDaPoco = () => premutoOra && Date.now() - premutoDal < 5000;
function dopoIlTocco(f) {
  if (!premutoDaPoco()) { setTimeout(f, 0); return; }
  let fatto = false;
  const vai = () => { if (!fatto) { fatto = true; setTimeout(f, 0); } };
  // dopo il click (la sua azione è già partita); se il click non arriva (il dito si è spostato, il tocco è diventato
  // uno scorrimento), comunque poco dopo: il ridisegno rimandato non resta mai fermo
  document.addEventListener('click', vai, { capture: true, once: true });
  setTimeout(vai, 600);
}
/** Come dopoIlTocco, ma una volta sola per tipo (tanti eventi durante lo stesso tocco: un ridisegno solo dopo). */
const inAttesaDelTocco = new Set();
function dopoIlToccoUnaVolta(tipo, f) {
  if (inAttesaDelTocco.has(tipo)) return;
  inAttesaDelTocco.add(tipo);
  dopoIlTocco(() => { inAttesaDelTocco.delete(tipo); f(); });
}

// ---------- ingresso (logica di Casa) ----------

/**
 * La pagina d'ingresso: si guarda se c'è chiave.json (accanto all'app) e si mostra «La spesa è privata»,
 * «Configura la spesa» o «Sei offline». Con motivo 'chiave' dice che GitHub ha rifiutato la chiave salvata.
 */
async function mostraIngresso() {
  if (app.ingresso) return;
  app.ingresso = true;
  // anche arrivando dal negozio (chiave rifiutata): lo schermo si spegne come sempre, ma la spesa resta in corso (dopo la
  // password si torna in negozio)
  spegniSchermo();
  chiudiFoglio();
  document.body.classList.add('senza-nav');
  document.title = 'Spesa';
  const el = radice();
  el.replaceChildren(attesa('Un attimo…'));
  const stato = await statoChiaveCifrata();
  if (app.config) return; // nel frattempo si è entrati
  const modo = stato.blob ? 'privata' : stato.assente ? 'configura' : 'offline';
  el.replaceChildren(vistaIngresso({
    modo,
    motivo: app.motivo,
    nomi: accesso.nomiRepo(),
    configura: async (d) => collegaNuovo(await accesso.configura(d)),
    apri: async (password) => collegaNuovo(await accesso.apri(stato.blob, password)),
    riprova: () => { app.ingresso = false; mostraIngresso(); },
  }));
  window.scrollTo(0, 0);
}

/**
 * Entrata riuscita (password giusta o spesa appena configurata): la chiave resta su questo telefono. Se la chiave era
 * scaduta durante una spesa (da meno di 3 ore), si torna in negozio, con la Lista prima nella cronologia.
 */
async function collegaNuovo(config) {
  const completa = { ...config, chi: leggiChi() };
  salvaConfig(completa);
  app.ingresso = false;
  app.motivo = null;
  if (spesaInCorso()) riprendiLaSpesa(); else location.hash = '#/';
  await avviaArchivio(completa);
}

/** Come in Casa: chiave non valida (401) o che non vede più i dati (404) -> si torna alla password, dicendo perché. */
function tornaAllIngresso() {
  // un 401 in negozio: lo schermo non resta acceso sulla pagina d'ingresso; la spesa resta in corso (dopo la password si
  // torna in negozio)
  spegniSchermo();
  dimenticaChiave();
  app.config = null;
  app.archivio = null;
  app.errore = null;
  app.stato = 'pronto';
  app.motivo = 'chiave';
  app.ingresso = false;
  app.rottaPrecedente = null;
  history.replaceState(null, '', location.pathname + location.search);
  disegna();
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
    if (e.tipo === 'chiave' || e.tipo === 'non-trovato') {
      tornaAllIngresso();
      return;
    }
    app.errore = e;
    app.stato = 'errore';
    app.archivio.ultimoErrore = e;
    if (avvisa || !app.archivio.file.size) messaggio(e.message, 'errore', 6000);
  } finally {
    const primo = app.caricamento;
    app.caricamento = false;
    if (app.config) {
      // dopo un aggiornamento in sottofondo (tornando nell'app dopo un minuto, al ritorno della rete) la pagina si rifà
      // solo se i dati sono cambiati, e mai mentre si scrive (come per gli eventi dell'archivio): niente campo di ricerca
      // rifatto, niente testo incollato perso. Altrimenti cambia solo lo stato in alto. Il primo caricamento e la
      // pagina d'errore (senza dati) si disegnano sempre.
      if (primo || !app.archivio?.file.size || !paginaValida() || reteCambiata()) disegnaDaEvento();
      else rifaiTestata();
    }
  }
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
      // «Salvato» si legge per qualche secondo, poi resta solo l'icona (cambia solo la testata)
      app.salvatoAlle = Date.now();
      clearTimeout(app.timerSalvato);
      app.timerSalvato = setTimeout(() => { if (app.stato === 'pronto') rifaiTestata(); }, QUIETE + 100);
    }
    if (ev.tipo === 'salvato' || ev.tipo === 'aggiornato') app.stato = 'pronto';
    if (ev.tipo === 'salvato') app.erroreDetto = null; // dopo un salvataggio riuscito un errore si dice di nuovo
    if (ev.tipo === 'errore') {
      app.stato = 'errore';
      // in rosso una volta: i tentativi dopo (20 s, 40 s, 80 s…) con lo stesso errore no, finché l'errore non cambia
      // (senza rete lo dice già la scritta in alto)
      const quale = `${ev.errore.tipo || ''}|${ev.errore.message || ''}`;
      if (ev.errore.tipo !== 'rete' && app.erroreDetto !== quale) messaggio(ev.errore.message, 'errore', 6000);
      app.erroreDetto = quale;
    }
    // salvato, aggiornato senza novità, errore: se i dati della pagina sono gli stessi cambia solo lo stato in alto,
    // e si rifà solo la testata (ridisegnare tutto costa 200 ms su iPhone). Le Impostazioni mostrano la coda: si rifanno.
    if (ev.tipo !== 'modificato' && app.firma && rottaDa(location.hash).nome !== 'impostazioni' && paginaValida() && !reteCambiata() && rifaiTestata()) return;
    disegnaDaEvento();
  });
  app.caricamento = true;
  const locale = await app.archivio.caricaLocale();
  if (locale) app.caricamento = false;
  disegna();
  await aggiornaDaGitHub(false);
}

// ---------- la lista della spesa: le novità dell'altro telefono ----------

// Con la Lista aperta un controllo ogni 60 s, in negozio ogni 15 s: l'elenco di dati/ chiesto con If-None-Match (l'ETag della
// volta prima), che con niente di nuovo torna 304 (GitHub non lo conta nel limite) e non ridisegna niente. Con una novità
// l'archivio scarica solo i file cambiati ed emette «aggiornato»: l'ascoltatore ridisegna solo se i dati sono cambiati,
// e mai mentre si scrive. Fermo con la pagina nascosta, senza rete, al primo caricamento e mentre si salva (l'archivio
// comunque rilegge prima di scrivere). Gli errori si ignorano: li dice già il salvataggio.
const OGNI = { negozio: 15000, lista: 60000 };
const controllo = { inCorso: false, ultimo: 0 };

function controllaLista() {
  const a = app.archivio;
  if (!a || !app.config || app.caricamento || controllo.inCorso || document.visibilityState !== 'visible') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  // né mentre si salva, né mentre un altro aggiornamento è in corso (tornando nell'app, al ritorno della rete): l'archivio
  // ne fa comunque uno alla volta, e quello in corso porta già le novità
  if (a.inVolo || a.inAggiorna || app.stato === 'salvataggio') return;
  const ogni = OGNI[rottaDa(location.hash).nome];
  if (!ogni) return;
  const ora = Date.now();
  if (ora - Math.max(a.ultimoAggiornamento?.getTime() || 0, controllo.ultimo) < ogni) return;
  controllo.inCorso = true;
  controllo.ultimo = ora;
  const eraSenzaRete = app.stato === 'errore' && a.ultimoErrore?.tipo === 'rete';
  // in negozio solo la lista: con poco segnale le offerte cambiate (centinaia di KB) non fermano la spunta dell'altro;
  // arrivano con l'aggiornamento normale (tornando nell'app, al ritorno della rete, nella Lista)
  a.aggiorna({ condizionale: true, ...(rottaDa(location.hash).nome === 'negozio' ? { solo: ['lista.json'] } : {}) })
    .then(() => {
      // GitHub ha risposto: la rete c'è di nuovo. Quello rimasto in coda parte adesso (non al prossimo tentativo, tra 20 s);
      // senza niente in coda, in alto non si legge più «Offline»
      if (!eraSenzaRete || app.archivio !== a) return;
      if (a.inAttesa) { if (!a.inVolo) a.svuota().catch(() => {}); return; }
      if (app.stato !== 'errore') return;
      a.ultimoErrore = null;
      app.stato = 'pronto';
      if (reteCambiata()) disegnaDaEvento(); else rifaiTestata();
    })
    .catch(() => {})
    .finally(() => { controllo.inCorso = false; });
}

// ---------- avvio ----------

/** La spesa ripresa riaprendo l'app: la voce di adesso diventa la Lista, poi si va in negozio (con la Lista come «da dove»). */
function riprendiLaSpesa() {
  const base = location.pathname + location.search;
  try {
    history.replaceState({ daDove: null }, '', `${base}#/lista`);
    history.pushState({ daDove: '#/lista' }, '', `${base}#/lista/negozio`);
  } catch {
    location.replace('#/lista/negozio'); // senza cronologia: come prima
  }
}

async function avvia() {
  preparaTooltip();
  seguiScorrimento();
  // la posizione nelle pagine la tiene l'app (tornando indietro si riprende da dove si era)
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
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

  setInterval(controllaLista, 5000);

  const config = leggiConfig();
  if (!config) {
    disegna();
    return;
  }
  // riaperta senza indirizzo durante una spesa (meno di 3 ore dopo «Comincia la spesa»): si riparte dal negozio. Nella
  // cronologia la Lista viene prima (come entrando con «Comincia la spesa»): «indietro» porta alla Lista, e la spesa
  // non è più in corso (il guscio toglie il segno fuori dal negozio), invece di uscire dall'app lasciandolo lì
  if ((!location.hash || location.hash === '#/') && spesaInCorso()) riprendiLaSpesa();
  await avviaArchivio(config);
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
