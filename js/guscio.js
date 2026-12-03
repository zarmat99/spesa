// Il guscio dell'app (Spesa 3.1): rotte (con i vecchi indirizzi), testata, barra delle quattro sezioni, pulsante «Nuovo scontrino»,
// disegno della pagina e scorrimento. Il resto (archivio, ingresso, service worker con eraControllata, avvisi) sta in app.js.

import { h, icona, messaggio } from './dom.js';
import { daFare } from './modello.js';
import { vistaConti } from './viste/conti.js';
import { vistaProdotti } from './viste/prodotti.js';
import { vistaStatistiche } from './viste/statistiche.js';
import { vistaScontrino } from './viste/scontrino.js';
import { vistaAggiungi, chiudiFlusso, campoScreenshot, letturaInCorso } from './viste/aggiungi.js';
import { vistaImpostazioni } from './viste/impostazioni.js';
import { vistaLista, vistaNegozio, esciDalNegozio, schermoAcceso } from './viste/lista.js';

/** Le quattro sezioni, nella barra in basso. La Lista sta accanto ai Conti e a Prodotti, da cui si aggiunge. */
export const SEZIONI = [
  { rotta: '#/', nome: 'conti', titolo: 'Conti', icona: 'conti' },
  { rotta: '#/lista', nome: 'lista', titolo: 'Lista', icona: 'lista' },
  { rotta: '#/prodotti', nome: 'prodotti', titolo: 'Prodotti', icona: 'prodotti' },
  { rotta: '#/statistiche', nome: 'statistiche', titolo: 'Statistiche', icona: 'statistiche' },
];

/**
 * Dall'indirizzo alla pagina. I vecchi indirizzi portano al posto nuovo:
 * #/tipica → Statistiche (alla spesa tipica), #/scontrini → Conti (allo storico), #/offerte → Prodotti.
 * #/lista/negozio è la spesa in negozio: a schermo intero, senza barra, con la X per uscire.
 */
export function rottaDa(hash) {
  const r = hash || '#/';
  if (r.startsWith('#/scontrino/')) return { nome: 'scontrino', id: decodeURIComponent(r.slice('#/scontrino/'.length)), sezione: 'conti', indietro: '#/', titolo: 'Scontrino' };
  switch (r) {
    case '#/lista': return { nome: 'lista', sezione: 'lista', titolo: 'Lista' };
    case '#/lista/negozio': return { nome: 'negozio', sezione: 'lista', titolo: 'In negozio', flusso: true, negozio: true };
    case '#/prodotti': case '#/offerte': return { nome: 'prodotti', sezione: 'prodotti', titolo: 'Prodotti' };
    case '#/statistiche': return { nome: 'statistiche', sezione: 'statistiche', titolo: 'Statistiche' };
    case '#/tipica': return { nome: 'statistiche', sezione: 'statistiche', titolo: 'Statistiche', ancora: 't-tipica' };
    case '#/scontrini': return { nome: 'conti', sezione: 'conti', titolo: 'Conti', ancora: 't-storico' };
    case '#/aggiungi': return { nome: 'aggiungi', flusso: true, titolo: 'Nuovo scontrino' };
    case '#/impostazioni': return { nome: 'impostazioni', indietro: '#/', titolo: 'Impostazioni' };
    default: return { nome: 'conti', sezione: 'conti', titolo: 'Conti' };
  }
}

/**
 * Lo stato del salvataggio, in alto a destra. A riposo solo l'icona (la parola resta per chi usa un lettore
 * di schermo, l'ora nel title); le parole quando servono: «Salvato» per 4 s, «Salvo…», «Offline · 1 da salvare», «Non salvato».
 * st = { stato: 'pronto'|'salvataggio'|'errore', inAttesa, errore, salvatoAlle, aggiornatoAlle }
 * corto: in negozio la testata ha anche la X e «3/12»: senza rete si legge «Offline · 2» (il resto lo dice il lettore di
 * schermo e il messaggio al tocco), così «In negozio» resta intero anche a 360 px.
 */
export function statoSalvataggio(st, QUIETE = 4000, { corto = false } = {}) {
  const n = st.inAttesa || 0;
  const ora = { hour: '2-digit', minute: '2-digit' };
  if (st.stato === 'errore' && st.errore) {
    const rete = st.errore.tipo === 'rete';
    const lungo = `Offline${n ? ` · ${n} da salvare` : ''}`;
    return h('button', {
      type: 'button', class: `stato ${rete ? 'offline' : 'errore'}`, 'aria-label': rete && corto && n ? lungo : null,
      onClick: () => messaggio(st.errore.message, rete ? 'info' : 'errore', 6000),
    }, icona(rete ? 'offline' : 'avviso'), h('span', {}, rete ? (corto && n ? `Offline · ${n}` : lungo) : 'Non salvato'));
  }
  if (st.stato === 'salvataggio' || n) return h('span', { class: 'stato attesa' }, icona('nuvola'), h('span', {}, 'Salvo…'));
  const aggiornato = st.aggiornatoAlle || 0;
  if (!st.salvatoAlle && !aggiornato) return null;
  if (st.salvatoAlle && Date.now() - st.salvatoAlle < QUIETE) return h('span', { class: 'stato', role: 'status' }, icona('nuvolaOk'), h('span', {}, 'Salvato'));
  const salvato = st.salvatoAlle >= aggiornato;
  const quando = new Date(salvato ? st.salvatoAlle : aggiornato).toLocaleTimeString('it-IT', ora);
  return h('span', { class: 'stato quieto', title: `${salvato ? 'Salvato' : 'Aggiornato'} alle ${quando}` }, icona('nuvolaOk'), h('span', {}, 'Salvato'));
}

/** In negozio, a destra nella testata: quante voci sono prese su quante (si legge anche con un lettore di schermo). */
function contoNegozio(ctx) {
  const voci = ctx.dati.lista?.voci || [];
  if (!voci.length) return null;
  const prese = voci.filter((v) => v.presa).length;
  return h('span', { class: 'conto-negozio', role: 'status', 'aria-label': `${prese} prese su ${voci.length}` }, `${prese}/${voci.length}`);
}

/** La testata: titolo (o freccia e titolo, o X e titolo nel flusso e in negozio), stato del salvataggio, impostazioni. */
export function testata(r, ctx, st) {
  const sinistra = r.negozio
    ? h('button', { type: 'button', class: 'icona-bottone chiudi-flusso', 'aria-label': 'Esci dal negozio', onClick: () => esciDalNegozio(ctx) }, icona('chiudi'))
    : r.flusso
    ? h('button', { type: 'button', class: 'icona-bottone chiudi-flusso', 'aria-label': 'Chiudi', onClick: () => chiudiFlusso(ctx) }, icona('chiudi'))
    : r.indietro ? h('a', {
      href: r.indietro, class: 'icona-bottone indietro', 'aria-label': 'Indietro',
      onClick: (e) => { e.preventDefault(); ctx.indietro(r.indietro); },
    }, icona('indietro')) : null;
  return h('header', { class: `barra${sinistra ? ' con-indietro' : ''}${r.flusso ? ' flusso' : ''}${window.scrollY > 4 ? ' staccata' : ''}` },
    sinistra,
    h('h1', { class: 'barra-titolo' }, r.titolo),
    h('div', { class: 'barra-destra' },
      r.negozio ? contoNegozio(ctx) : null,
      statoSalvataggio(st, undefined, { corto: Boolean(r.negozio) }),
      r.nome === 'impostazioni' || r.flusso ? null : h('a', { href: '#/impostazioni', class: 'icona-bottone', 'aria-label': 'Impostazioni' }, icona('impostazioni'))));
}

/** La barra delle quattro sezioni. Il bollino su Prodotti conta i prodotti da assegnare. Toccare la sezione in cui si è riporta in cima. */
export function barraSezioni(r, ctx) {
  const n = daFare(ctx.dati).prodotti.length;
  const piano = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return h('nav', { class: 'navigazione', 'aria-label': 'Sezioni' }, SEZIONI.map((x) => {
    const attiva = r.sezione === x.nome;
    return h('a', {
      href: x.rotta,
      class: attiva ? 'attiva' : null,
      'aria-current': attiva && r.nome === x.nome ? 'page' : null,
      onClick: (e) => {
        // dalla pagina stessa: in cima, senza ridisegnare; da un dettaglio: alla sua sezione
        if (attiva && r.nome === x.nome) {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: piano ? 'auto' : 'smooth' });
        }
      },
    },
    h('span', { class: 'voce-icona' }, icona(x.icona),
      x.nome === 'prodotti' && n ? h('span', { class: 'bollino', 'aria-label': `${n} da assegnare` }, n > 99 ? '99+' : String(n)) : null),
    h('span', {}, x.titolo));
  }));
}

/**
 * Il pulsante principale, solo nei Conti: «Nuovo scontrino» apre subito la galleria (è l'etichetta del campo file);
 * con uno scontrino lasciato a metà diventa «Riprendi lo scontrino». Il nome per il lettore di schermo sta
 * nell'aria-label, perché da ridotto la parola non si vede.
 */
export function pulsanteNuovo(ctx) {
  if (letturaInCorso(ctx)) {
    return h('button', { type: 'button', class: 'fab', 'aria-label': 'Riprendi lo scontrino', onClick: () => ctx.vai('#/aggiungi') }, icona('scontrino'), h('span', {}, 'Riprendi lo scontrino'));
  }
  const input = campoScreenshot(ctx, 'scegli-foto-fab');
  return h('label', {
    for: 'scegli-foto-fab', class: 'fab', role: 'button', tabindex: '0', 'aria-label': 'Nuovo scontrino',
    onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
  }, icona('scontrinoPiu'), h('span', {}, 'Nuovo scontrino'), input);
}

export function vistaPer(r, ctx) {
  switch (r.nome) {
    case 'lista': return vistaLista(ctx);
    case 'negozio': return vistaNegozio(ctx);
    case 'prodotti': return vistaProdotti(ctx);
    case 'statistiche': return vistaStatistiche(ctx);
    case 'scontrino': return vistaScontrino(ctx, r.id);
    case 'aggiungi': return vistaAggiungi(ctx);
    case 'impostazioni': return vistaImpostazioni(ctx);
    default: return vistaConti(ctx);
  }
}

// ---------- il pulsante «Nuovo scontrino» mentre si scorre ----------
// In cima è esteso. Scorrendo in giù si toglie di mezzo (scivola sotto la barra): mentre si legge l'elenco non copre
// niente. Torna, ridotto alla sola icona, appena si risale un poco o quando si arriva in fondo, dove la pagina ha lo
// spazio per lui sopra l'ultima riga. Così non nasconde mai un'informazione o un tocco: al massimo per un momento.

const SOGLIA_CIMA = 8; // px: sopra questa riga il pulsante è esteso
const RISALITA = 24; // px di risalita che lo fanno tornare
const fab = { ridotto: false, via: false };

function applicaFab(el = document.querySelector('.fab')) {
  if (!el) return;
  el.classList.toggle('ridotto', fab.ridotto);
  el.classList.toggle('via', fab.via);
}

function statoFabPer(y, giu, risalita) {
  const inFondo = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
  if (y <= SOGLIA_CIMA) { fab.ridotto = false; fab.via = false; return; }
  fab.ridotto = true;
  if (inFondo) fab.via = false;
  else if (giu) fab.via = true;
  else if (risalita >= RISALITA) fab.via = false;
}

/**
 * Disegna la pagina: testata, contenuto, pulsante e barra.
 * stessa: è la stessa pagina di prima (un ridisegno dopo un salvataggio): si resta dove si era, con il fuoco e il cursore nel campo.
 * Se la vista si è aggiornata sul posto (Prodotti: rende lo stesso contenitore, già nel <main>), il <main> resta com'è
 * e si rifanno solo testata, pulsante e barra: niente da reimpaginare, e lo scorrimento resta da sé.
 * y: si torna a una pagina già vista (con «indietro»): si riprende da dove si era.
 */
export function disegnaPagina(radice, r, ctx, st, { stessa = false, y = null } = {}) {
  const prima = window.scrollY;
  const a = document.activeElement;
  let attivo = null;
  if (a?.id) {
    attivo = { id: a.id, sel: null };
    try { if (typeof a.selectionStart === 'number') attivo.sel = [a.selectionStart, a.selectionEnd, a.selectionDirection || 'none']; } catch { /* campi senza cursore */ }
  }
  const conNav = !r.flusso;
  schermoAcceso(Boolean(r.negozio)); // in negozio lo schermo resta acceso; altrove si spegne come sempre
  const contenuto = vistaPer(r, ctx);
  const vecchio = [...radice.children].find((x) => x.tagName === 'MAIN');
  const sulPosto = stessa && vecchio != null && contenuto.parentNode === vecchio;
  // il pulsante sta nei Conti quando c'è almeno uno scontrino; al primo avvio «Nuovo scontrino» e «Riprendi lo scontrino»
  // sono nella pagina (schedaPrimoScontrino)
  const dopo = [
    r.nome === 'conti' && ctx.dati.scontrini.length ? pulsanteNuovo(ctx) : null,
    conNav ? barraSezioni(r, ctx) : null,
  ].filter(Boolean); // replaceChildren scriverebbe «null» come testo
  if (sulPosto) {
    for (const x of [...radice.children]) if (x !== vecchio) x.remove();
    vecchio.before(testata(r, ctx, st));
    vecchio.after(...dopo);
  } else {
    const main = h('main', { id: 'contenuto', class: `vista${r.flusso && !r.negozio ? ' flusso' : ''}${!conNav ? ' senza-nav' : ''}${r.negozio ? ' negozio' : ''}` }, contenuto);
    radice.replaceChildren(testata(r, ctx, st), main, ...dopo);
  }
  document.body.classList.toggle('senza-nav', !conNav);
  document.body.classList.toggle('in-negozio', Boolean(r.negozio));
  if (stessa) {
    if (!sulPosto) window.scrollTo(0, prima);
    if (attivo) {
      const el = document.getElementById(attivo.id);
      if (el && el !== document.activeElement) {
        el.focus({ preventScroll: true });
        if (attivo.sel) try { el.setSelectionRange(...attivo.sel); } catch { /* niente */ }
      }
    }
  } else if (y != null) {
    window.scrollTo(0, y);
  } else if (r.ancora) {
    window.scrollTo(0, 0);
    requestAnimationFrame(() => document.getElementById(r.ancora)?.scrollIntoView({ block: 'start' }));
  } else {
    window.scrollTo(0, 0);
  }
  if (!stessa) statoFabPer(window.scrollY, false, RISALITA);
  applicaFab();
  radice.querySelector('.barra')?.classList.toggle('staccata', window.scrollY > 4);
  document.title = r.nome === 'conti' ? 'Spesa' : `${r.titolo} · Spesa`;
}

/** La testata si stacca dal contenuto (una riga sottile) appena la pagina scorre; il pulsante segue lo scorrimento. */
export function seguiScorrimento() {
  let prima = window.scrollY;
  let risalita = 0;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    document.querySelector('.barra')?.classList.toggle('staccata', y > 4);
    const giu = y > prima;
    risalita = giu ? 0 : risalita + (prima - y);
    statoFabPer(y, giu, risalita);
    applicaFab();
    prima = y;
  }, { passive: true });
}
