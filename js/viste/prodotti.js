// Prodotti: un elenco solo con tutto (i vostri prodotti e quelli del sito Lidl), per reparto nell'ordine del negozio.
// Su ogni riga i tre dischi di «di chi è»: per i vostri prodotti è la regola di sempre, per gli altri vale quando li comprerete.
// Un solo foglio del prodotto, da qualunque parte lo si apra (Prodotti, scontrino, Statistiche).
// Velocità: righe riusate con una firma, sezioni con content-visibility, foto caricate da un IntersectionObserver,
// e la pagina che si aggiorna sul posto (contenitore, sezioni e righe restano nel documento: cambia solo il necessario).
// La lista della spesa (3.1): il «+» sull'angolo della foto di ogni riga e, in cima al foglio, la voce del prodotto in lista.

import { h, icona, sceltaChi, segmenti, apriFoglio, messaggio, bottone, gettone, riconcilia } from '../dom.js';
import { nomeLeggibile } from '../modello.js';
import { formatEuro, cent, formatQuantita, idCasuale } from '../util.js';
import * as O from '../offerte.js';
import * as L from '../lista.js';
import { opzioniChi, vuoto, nostriProdotti, inizialiDi, dettagliAlimentari, diChi, giornoMese, contatore } from './comuni.js';

const NB = ' '; // spazio che non va a capo
const SITO = /^https:\/\/www\.lidl\.it\//;
// le foto arrivano solo da lidl.it e dal negozio Lidl su Everli (le stesse origini permesse dalla politica di sicurezza)
const FOTO_OK = /^https:\/\/(www\.lidl\.it|d2f5fuie6vdmie\.cloudfront\.net)\//;
const fotoValida = (url) => Boolean(url) && FOTO_OK.test(url);

const euro = (x) => formatEuro(cent(x));
/** «1 kg = 7,23 €» e «400 g» non vanno a capo nel mezzo. */
const unito = (t) => (t ? t.replace(/ = /g, `${NB}=${NB}`).replace(/(\d) (?=[^\d\s])/g, `$1${NB}`) : t);
const DATA = /\b(lun|mar|mer|gio|ven|sab|dom) (\d{1,2}) (gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)\b/g;
const dateUnite = (t) => (t ? t.replace(DATA, `$1${NB}$2${NB}$3`) : t);
const volte = (n) => (n.volte === 1 ? '1 volta' : `${n.volte} volte`);
const oraDi = (ctx) => (ctx.ora ? ctx.ora() : new Date());

/**
 * Le righe dell'elenco (prodotti Lidl e vostri), calcolate dai dati di adesso. Si ricalcolano solo se cambia qualcosa
 * da cui dipendono (i file letti sono oggetti nuovi solo quando cambiano) o il minuto: riaprire Prodotti costa meno.
 */
let righeFresche = null; // { chiavi, righe }
export function righeDi(ctx, ora = oraDi(ctx)) {
  const { dati } = ctx;
  const chiavi = [dati.regole, dati.regoleLidl, dati.lidl, dati.lidlStorico, dati.catalogo, dati.foto, ctx.nome('lui'), ctx.nome('lei'),
    Math.floor(ora.getTime() / 60000), ...dati.scontrini];
  const f = righeFresche;
  if (f && f.chiavi.length === chiavi.length && f.chiavi.every((x, i) => x === chiavi[i])) return f.righe;
  const righe = O.righeProdotti({ nostri: nostriProdotti(ctx), regole: dati.regole, regoleLidl: dati.regoleLidl || {}, lidl: dati.lidl, storico: dati.lidlStorico || [] }, ora);
  righeFresche = { chiavi, righe };
  return righe;
}

function fotoEverli(ctx, n) {
  if (!n || ctx.dati.catalogo[n.chiave]?.fotoNo) return null;
  const f = ctx.dati.foto?.[n.chiave];
  return f && fotoValida(f.url || '') ? f : null;
}
export const fotoDi = (ctx, r) => r.lidl?.immagine || fotoEverli(ctx, r.nostro)?.url || null;

// ---------- la lista della spesa (lista.json): il «+» delle righe e la parte del foglio ----------

const ioDi = (ctx) => (ctx.config?.chi === 'lui' || ctx.config?.chi === 'lei' ? ctx.config.chi : null);
const adesso = (ctx) => oraDi(ctx).toISOString();
let listaAttuale = new Map(); // le voci ancora da prendere, per chiave: le righe riusate guardano qui

/**
 * Aggiunge alla lista il prodotto di una riga e lo dice, con «Annulla». Restituisce la voce (per aggiornare il foglio).
 * «Annulla» toglie solo questa aggiunta (ids: il suo id): se intanto l'altro telefono ha aggiunto lo stesso prodotto e
 * GitHub le ha unite, la sua resta.
 */
export function aggiungiRigaAllaLista(ctx, r, { quantita = 1, silenzioso = false } = {}) {
  const voce = L.nuovaVoce({ id: idCasuale(), riga: r, quantita, da: ioDi(ctx), il: adesso(ctx) });
  ctx.modifica('aggiungiVoce', { voce });
  if (!silenzioso) messaggio(`${voce.nome} in lista`, 'ok', 4000, { testo: 'Annulla', fai: () => ctx.modifica('togliVoce', { id: voce.id, ids: [voce.id], il: adesso(ctx) }) });
  return voce;
}

/** La lista di adesso (la copia con la coda), per «Togli dalla lista»: tutti gli id che il telefono conosce. */
const vociAdesso = (ctx) => (ctx.archivio?.vistaDi ? ctx.archivio.vistaDi('lista.json') : ctx.dati.lista)?.voci || ctx.dati.lista?.voci || [];

/**
 * Il «+» sull'angolo della foto: un nodo solo (il segno lo disegna il CSS), senza un ascoltatore suo: il tocco lo prende
 * la pagina (toccoPiu), una volta per tutte le righe. Fuori lista mostra il «+», in lista la spunta o la quantità. Nasce
 * solo sulle righe vicine alla vista (completaRiga). La spunta non è il carattere «✓»: il carattere dell'app non ce l'ha,
 * e il primo «✓» della pagina faceva cercare al browser un carattere di sistema (circa 10 ms di layout su Android).
 */
function bottoneLista(r, v) {
  const nome = nomeRiga(r);
  return h('button', {
    type: 'button', class: `piu-lista${v ? ' in-lista' : ''}`,
    'aria-label': v ? `${nome} è nella lista${v.quantita > 1 ? `, ${v.quantita}` : ''}: apri` : `Aggiungi ${nome} alla lista`,
  }, v?.quantita > 1 ? String(v.quantita) : null);
}

/**
 * Il tocco su un «+» (ascoltato dalla pagina di Prodotti): fuori lista aggiunge (la spunta si vede subito, il salvataggio
 * parte dopo il fotogramma); in lista apre il foglio del prodotto. La riga è quella dell'ultimo disegno (righeFatte).
 */
function toccoPiu(e) {
  const b = e.target.closest?.('.piu-lista');
  const r = b && righeFatte.get(b.parentElement?.dataset.chiave)?.r;
  if (!r || !ctxAttuale) return;
  if (b.classList.contains('in-lista')) { apriProdotto(ctxAttuale, r); return; }
  b.classList.add('in-lista'); // la spunta la disegna il CSS
  b.setAttribute('aria-label', `${nomeRiga(r)} è nella lista: apri`);
  requestAnimationFrame(() => setTimeout(() => aggiungiRigaAllaLista(ctxAttuale, r), 0));
}

/** Nel foglio del prodotto, in alto: «Aggiungi alla lista», oppure la quantità in lista, la nota per la spesa e «Togli». */
function sezioneLista(ctx, r) {
  const box = h('section', { class: 'foglio-sezione nella-lista', 'aria-label': 'Lista della spesa' });
  const mostra = (v) => {
    const c = attuale(ctx);
    box.classList.toggle('con-voce', Boolean(v));
    if (!v) {
      box.replaceChildren(bottone('Aggiungi alla lista', () => mostra(aggiungiRigaAllaLista(attuale(ctx), r, { silenzioso: true })), { tipo: 'primario', icona: 'lista', classe: 'largo' }));
      return;
    }
    const nota = h('input', {
      id: 'nota-lista', type: 'text', value: v.nota || '', maxlength: '120', autocomplete: 'off', placeholder: 'Per esempio: quello da 1 litro', 'data-fuoco': 'no',
      onChange: (e) => attuale(ctx).modifica('modificaVoce', { id: v.id, campi: { nota: e.target.value }, il: adesso(ctx) }),
    });
    box.replaceChildren(
      h('div', { class: 'nella-lista-riga' },
        h('p', { class: 'nella-lista-titolo' }, icona('lista'), h('span', {}, 'Nella lista')),
        contatore({ valore: v.quantita || 1, etichetta: `Quanti ${nomeRiga(r)} nella lista`, onCambia: (q) => attuale(ctx).modifica('modificaVoce', { id: v.id, campi: { quantita: q }, il: adesso(ctx) }) })),
      h('div', { class: 'campo' }, h('label', { for: 'nota-lista' }, 'Nota per la spesa'), nota),
      h('div', { class: 'nella-lista-piede' },
        h('p', { class: 'nota-piccola' }, v.aggiunta?.da ? `Aggiunto da ${c.nome(v.aggiunta.da)}${L.giornoSicuro(v.aggiunta.il) ? `, ${giornoMese(L.giornoSicuro(v.aggiunta.il))}` : ''}.` : 'Lo vedete tutti e due.'),
        bottone('Togli dalla lista', () => {
          const x = attuale(ctx);
          x.modifica('togliVoce', { id: v.id, ids: L.idsDellaVoce(v, vociAdesso(x)), il: adesso(ctx) });
          messaggio(`${v.nome}: tolto dalla lista`, 'ok');
          mostra(null);
        }, { tipo: 'testo' })));
  };
  mostra(L.voceDellaRiga(r, L.vociPerChiave(ctx.dati.lista?.voci || [])));
  return box;
}

/** Salva di chi è: la regola dello scontrino, oppure la scelta sul prodotto Lidl non ancora comprato (null la toglie). */
function salvaChi(ctx, r, chi) {
  if (r.legame.tipo === 'regola') return ctx.modifica('regola', { nome: r.legame.nome, chi });
  return ctx.modifica('regolaLidl', { id: r.legame.id, nome: r.legame.nome, marca: r.legame.marca, chi });
}

const nomeRiga = (r) => (r.lidl ? r.lidl.nome : r.nostro.nome);

// ---------- foto: si scaricano solo quando stanno per comparire ----------

// un osservatore solo: le righe riusate restano osservate (anche fuori dal documento) finché non stanno per comparire.
// Osserva le foto (altrove) e, in Prodotti, le righe ancora da completare: quando una riga si avvicina (600 px), riceve
// il suo «+» e la sua foto (vedi completaRiga)
let osservatore = null;
function osservaFoto() {
  if (osservatore || typeof IntersectionObserver !== 'function') return;
  osservatore = new IntersectionObserver((voci) => {
    for (const v of voci) {
      if (!v.isIntersecting) continue;
      const t = v.target;
      osservatore.unobserve(t);
      if (t.tagName === 'LI') completaRiga(t);
      else t.src = t.dataset.src;
    }
  }, { rootMargin: '600px 0px' });
}

/** Una riga che non serve più: né lei né le sue foto ancora da scaricare si osservano più. */
function lasciaFoto(el) {
  if (!osservatore) return;
  osservatore.unobserve(el);
  for (const img of el.querySelectorAll('img[data-src]:not([src])')) osservatore.unobserve(img);
}

/**
 * La foto: un nodo solo (img), oppure il riquadro vuoto con la borsa disegnata dal CSS. osserva: false per le righe di
 * Prodotti ancora da completare (le osserva la riga, che carica le sue foto quando sta per comparire).
 */
export function foto(url, classe = 'foto', grande = false, osserva = true) {
  if (!fotoValida(url)) return h('span', { class: `${classe} vuota`, 'aria-hidden': 'true' });
  const rinvio = !grande && osservatore;
  const img = h('img', {
    class: classe, src: rinvio ? null : url, 'data-src': rinvio ? url : null,
    alt: '', decoding: 'async', referrerpolicy: 'no-referrer', loading: grande ? 'eager' : 'lazy',
    width: grande ? '88' : '56', height: grande ? '88' : '56',
    onError: (e) => e.target.replaceWith(h('span', { class: `${classe} vuota`, 'aria-hidden': 'true' })),
  });
  if (rinvio && osserva) osservatore.observe(img);
  return img;
}

/**
 * Il prezzo nella riga: in evidenza quello che paghi, sotto il prezzo di prima barrato. Stretto (una colonna a destra):
 * lo sconto sta sull'angolo della foto, «con Lidl Plus» nella riga di sotto.
 */
function prezzoRiga(p) {
  if (p.fuori) {
    const x = O.prezzoPassato(p);
    return h('span', { class: 'p-prezzo' },
      x ? h('span', { class: 'p-euro passato' }, euro(x.euro)) : null,
      h('span', { class: 'p-prima' }, x ? (x.normale ? 'prezzo normale' : 'ultimo prezzo') : 'in negozio'));
  }
  const pr = O.prezzoPrincipale(p);
  if (!pr) return h('span', { class: 'p-prezzo' }, h('span', { class: 'p-prima' }, 'in negozio'));
  const soloPlus = !p.prezzo && p.lidlPlus;
  return h('span', { class: 'p-prezzo' },
    h('span', { class: 'p-euro' }, `${pr.da ? 'da ' : ''}${euro(pr.euro)}`),
    // il prezzo solo con l'app: lo dice al posto del prezzo di prima (lo sconto è già sulla foto)
    soloPlus ? h('span', { class: 'p-plus' }, 'con Lidl Plus')
      : pr.prima ? h('s', { class: 'p-prima' }, h('span', { class: 'nascosto' }, pr.consigliato ? 'prezzo consigliato ' : 'prima '), euro(pr.prima)) : null);
}

// i gettoni a tendina sono larghi quanto la loro scelta (una tendina, da sola, è larga quanto la voce più lunga);
// se il carattere non è ancora arrivato, si rimisura appena c'è
let misuratore = null;
function adattaLarghezza(select) {
  misuratore ??= document.createElement('canvas').getContext('2d');
  misuratore.font = '650 15px "Figtree Spesa", system-ui, sans-serif';
  const testo = select.options[select.selectedIndex]?.text || '';
  select.style.width = `${Math.ceil(misuratore.measureText(testo).width) + 14 + 34 + 6}px`;
  if (document.fonts && document.fonts.status !== 'loaded' && !select.rimisura) {
    select.rimisura = true;
    document.fonts.ready.then(() => { if (select.isConnected) adattaLarghezza(select); });
  }
  return select;
}

/** Il prezzo nel foglio: grande, con il prezzo di prima, lo sconto e Lidl Plus in chiaro. */
function prezzoGrande(p) {
  if (p.fuori) return prezzoRiga(p);
  const pr = O.prezzoPrincipale(p);
  if (!pr) return h('span', { class: 'p-prezzo' }, h('span', { class: 'p-prima' }, 'Prezzo in negozio'));
  const soloPlus = !p.prezzo && p.lidlPlus;
  return h('div', { class: 'prodotto-prezzo' },
    h('span', { class: 'p-euro' }, `${pr.da ? 'da ' : ''}${euro(pr.euro)}`),
    soloPlus ? h('span', { class: 'etichetta plus' }, 'con Lidl Plus') : null,
    pr.prima ? h('span', { class: 'p-prima' }, h('span', { class: 'nascosto' }, pr.consigliato ? 'prezzo consigliato ' : 'prima '), h('s', {}, euro(pr.prima))) : null,
    pr.sconto ? h('span', { class: 'etichetta sconto' }, `−${pr.sconto}%`) : null,
    p.prezzo && p.lidlPlus ? h('span', { class: 'p-prima' }, `con Lidl Plus ${euro(p.lidlPlus.euro)}`) : null);
}

// le righe riusate tra un disegno e l'altro usano sempre il contesto di adesso
let ctxAttuale = null;
const attuale = (ctx) => ctxAttuale || ctx;

/**
 * Una riga: foto (alta due fasce), nome e dettagli, prezzo a destra; sotto, quando e se lo comprate.
 * I tre dischi stanno sopra al pulsante della riga (fratelli, non annidati), in basso a destra, sempre nella stessa colonna.
 * 12-15 nodi per riga (prima 15-20).
 * completa: con il «+» (e la foto osservata da sola). Le righe lontane dalla vista nascono senza: il «+» arriva quando la
 * riga sta per comparire (completaRiga), così all'apertura non si costruiscono e non si impaginano centinaia di pulsanti.
 */
function rigaProdotto(ctx, r, ora, voce = L.voceDellaRiga(r, listaAttuale), completa = true) {
  const p = r.lidl, n = r.nostro;
  const dettagli = p ? [p.marca, p.confezione, p.unitario].filter(Boolean).map(unito).join(' · ') : `${n.chiave}`;
  const info = [];
  if (p) info.push(h('b', {}, dateUnite(O.quando(p, ora))));
  if (n) info.push(`${info.length ? ' · ' : ''}Lo comprate ${volte(n)}${p ? '' : ` · ${formatEuro(n.cents)}`}`);
  else if (r.simile) info.push(` · Simile a ${r.simile.nome}`);
  if (r.nuovo) info.push(' ', h('span', { class: 'etichetta attenzione' }, 'da assegnare'));
  const sconto = p ? O.sconto(p) : 0;
  const apri = h('button', { type: 'button', class: 'riga-apri', onClick: () => apriProdotto(attuale(ctx), r) },
    foto(fotoDi(ctx, r), 'foto', false, completa),
    sconto ? h('span', { class: 'etichetta sconto' }, `−${sconto}%`) : null,
    h('span', { class: 'p-testo' }, h('span', { class: 'p-nome' }, nomeRiga(r)), h('span', { class: `p-meta${p ? '' : ' cassa'}` }, dettagli)),
    p ? prezzoRiga(p) : null,
    h('span', { class: 'p-info' }, info));
  const scelta = sceltaChi({
    opzioni: opzioniChi(ctx, { brevi: true }), valore: r.chi, etichetta: `Di chi è ${nomeRiga(r)}`, daScegliere: r.nuovo,
    onCambia: (chi) => salvaChi(attuale(ctx), r, chi),
  });
  return h('li', { class: `riga-prodotto${r.nuovo ? ' nuovo' : ''}`, dataset: { chiave: r.chiave } }, apri, completa ? bottoneLista(r, voce) : null, scelta);
}

// ---------- righe riusate ----------

const righeFatte = new Map(); // chiave -> { firma, el, r, q, completa }
// le prime righe dell'elenco (quelle che si vedono aprendo la pagina o una ricerca) hanno il «+» subito: niente compare
// dopo il primo fotogramma. Le altre lo ricevono dall'osservatore, 600 px prima di comparire
const SUBITO = 12;

/** Dà il «+» (e la foto) a una riga nata senza: la voce in lista è quella di adesso. */
function completaRiga(li) {
  const fatta = righeFatte.get(li.dataset.chiave);
  if (!fatta || fatta.el !== li || fatta.completa) return;
  fatta.completa = true;
  osservatore?.unobserve(li);
  for (const img of li.querySelectorAll('img[data-src]:not([src])')) img.src = img.dataset.src;
  li.firstElementChild.after(bottoneLista(fatta.r, L.voceDellaRiga(fatta.r, listaAttuale)));
}

/** q: quanti di questa riga sono in lista (0: non c'è): la riga si rifà se cambia in lista. */
function firmaRiga(ctx, r, ora, q) {
  const p = r.lidl, n = r.nostro;
  return JSON.stringify([
    r.chi, r.nuovo, r.categoria, r.simile?.nome, r.legame, fotoDi(ctx, r),
    p && [p.id, p.nome, p.marca, p.prezzo, p.lidlPlus, p.confezione, p.unitario, p.immagine, O.quando(p, ora), O.stato(p, ora)],
    n && [n.chiave, n.nome, n.volte, n.cents],
    ctx.nome('lui'), ctx.nome('lei'),
    q,
  ]);
}

// il fuoco stava su una riga che si è rifatta (un disco o il «+» appena toccati): torna sullo stesso punto della riga nuova
let fuocoDaRiportare = null; // { el, disco, piu } (disco: indice del disco, -1 per il pulsante della riga; piu: il «+»)

/** posizione: il posto della riga nell'elenco di adesso (le prime SUBITO hanno il «+» subito). */
function rigaRiusata(ctx, r, ora, posizione = 0) {
  const fatta = righeFatte.get(r.chiave);
  const subito = posizione < SUBITO || !osservatore;
  // la stessa riga dei dati di prima (righeDi non ha ricalcolato niente) e la stessa voce in lista: la firma sarebbe la stessa.
  // La lista non entra nelle righe (righeDi non si rifà per lei): la sua parte si guarda a parte, una volta per riga
  const voce = L.voceDellaRiga(r, listaAttuale);
  const q = voce?.quantita || 0;
  if (fatta && fatta.r === r && fatta.q === q) {
    if (subito) completaRiga(fatta.el);
    return fatta.el;
  }
  const firma = firmaRiga(ctx, r, ora, q);
  if (fatta && fatta.firma === firma) {
    fatta.r = r;
    fatta.q = q;
    if (subito) completaRiga(fatta.el);
    return fatta.el;
  }
  // rifatta: completa se lo era (il fuoco può tornare sul suo «+») o se è tra le prime
  const completa = subito || Boolean(fatta?.completa);
  const el = rigaProdotto(ctx, r, ora, voce, completa);
  if (fatta) {
    lasciaFoto(fatta.el);
    const a = document.activeElement;
    if (a && a !== document.body && fatta.el.contains(a)) fuocoDaRiportare = { el, disco: [...fatta.el.querySelectorAll('[role=radio]')].indexOf(a), piu: a.classList.contains('piu-lista') };
  }
  righeFatte.set(r.chiave, { firma, el, r, q, completa });
  if (!completa) osservatore.observe(el);
  return el;
}

function riportaFuoco() {
  const f = fuocoDaRiportare;
  fuocoDaRiportare = null;
  if (!f || !f.el.isConnected) return;
  const dove = f.piu ? f.el.querySelector('.piu-lista') : f.disco >= 0 ? f.el.querySelectorAll('[role=radio]')[f.disco] : f.el.querySelector('.riga-apri');
  dove?.focus({ preventScroll: true });
}

// ---------- la pagina ----------

// La pagina resta tra un disegno e l'altro: il contenitore, le sezioni e le righe restano nel documento e si cambia solo
// quello che è cambiato. Così dopo un tocco a metà elenco niente salta (le sezioni sopra ricordano la loro altezza:
// rifatte, tornerebbero ai 1200 px provvisori di content-visibility) e il ridisegno costa poco anche su iPhone.
let pagina = null; // { el, risultati, sezioni: Map(categoria -> { el, conta, ul }) }
let giri = 0; // ogni disegno ha il suo numero: un aggiornamento della ricerca rimasto da un disegno di prima non tocca la pagina

// Ogni sezione si ricorda la sua altezza vera: content-visibility la dimentica quando la pagina esce dal documento, e
// tornando con «indietro» le sezioni già viste varrebbero di nuovo 1200 px (la pagina non sarebbe più dov'era).
let altezze = null;
const altezzaScritta = new WeakMap();
function ricordaAltezza(sezione) {
  if (typeof ResizeObserver !== 'function') return;
  altezze ??= new ResizeObserver((voci) => {
    for (const v of voci) {
      if (!v.target.isConnected) continue;
      const alt = Math.round(v.borderBoxSize?.[0]?.blockSize ?? v.target.getBoundingClientRect().height);
      const prima = altezzaScritta.get(v.target);
      // 1200 è già quella del foglio di stile: una sezione mai vista non ha niente da ricordare
      if (alt > 0 && prima !== alt && !(prima === undefined && alt === 1200)) {
        altezzaScritta.set(v.target, alt);
        v.target.style.containIntrinsicSize = `auto ${alt}px`;
      }
    }
  });
  altezze.observe(sezione);
}

/** contatore: { n } le righe dell'elenco contate sezione dopo sezione (le prime SUBITO hanno il «+» subito). */
function sezioneDi(ctx, s, ora, contatore = { n: 0 }) {
  let x = pagina.sezioni.get(s.categoria);
  if (!x) {
    const conta = h('span', { class: 'conta' });
    const ul = h('ul', { class: 'elenco prodotti-tutti' });
    x = {
      conta, ul,
      el: h('section', { class: 'sezione sezione-prodotti', dataset: { categoria: s.categoria } },
        h('h2', { class: 'sezione-titolo' }, h('span', {}, s.categoria), conta), ul),
    };
    ricordaAltezza(x.el);
    pagina.sezioni.set(s.categoria, x);
  }
  const n = String(s.righe.length);
  if (x.conta.textContent !== n) x.conta.textContent = n;
  riconcilia(x.ul, s.righe.map((r) => rigaRiusata(ctx, r, ora, contatore.n++)));
  return x.el;
}

export function vistaProdotti(ctx) {
  const { ui, dati } = ctx;
  const ora = oraDi(ctx);
  ctxAttuale = ctx;
  listaAttuale = L.vociPerChiave(dati.lista?.voci || []);
  osservaFoto();
  const giro = ++giri;
  const righe = righeDi(ctx, ora);
  if (!righe.length) return h('div', {}, vuoto('Ancora nessun prodotto', 'I prodotti compaiono quando aggiungete uno scontrino, e ogni 3 ore dal sito lidl.it.', null, 'prodotti'));
  ui.prodottiFiltro ??= 'tutti';
  ui.prodottiCerca ??= '';
  ui.prodottiCategoria ??= '';
  ui.prodottiSconti ??= false;

  const conta = { tutti: righe.length, nessuno: 0, comprati: 0, lui: 0, lei: 0, diviso: 0, sconti: 0 };
  for (const r of righe) {
    if (r.nuovo) conta.nessuno += 1;
    if (r.nostro) conta.comprati += 1;
    if (r.chi) conta[r.chi] += 1;
    if (r.lidl && O.sconto(r.lidl) > 0) conta.sconti += 1;
  }
  if (ui.prodottiFiltro === 'nessuno' && !conta.nessuno) ui.prodottiFiltro = 'tutti';

  const perCategoria = new Map();
  for (const r of righe) perCategoria.set(r.categoria, (perCategoria.get(r.categoria) || 0) + 1);
  const posto = (c) => { const i = O.ORDINE_CATEGORIE.indexOf(c); return i < 0 ? O.ORDINE_CATEGORIE.length : i; };
  const categorie = [...perCategoria.keys()].sort((a, b) => posto(a) - posto(b) || a.localeCompare(b, 'it'));
  if (ui.prodottiCategoria && !perCategoria.has(ui.prodottiCategoria)) ui.prodottiCategoria = '';

  // i risultati stanno in un riquadro loro: la ricerca aggiorna solo quelli, e il campo resta lo stesso
  // (ricrearlo mentre si scrive farebbe perdere i tasti, e su iPhone chiuderebbe la tastiera)
  if (!pagina) {
    pagina = { el: h('div', { class: 'contenuto-prodotti' }), risultati: h('div', { class: 'prodotti-risultati' }), sezioni: new Map() };
    // il «+» di tutte le righe: un ascoltatore solo, sulla pagina che resta (629 righe, 629 ascoltatori in meno)
    pagina.risultati.addEventListener('click', toccoPiu);
  }
  let aggiornaRisultati = () => {};

  // la ricerca: la lente, il campo e (solo se c'è testo) «Cancella la ricerca», che rimette il fuoco nel campo
  const cancella = h('button', {
    type: 'button', class: 'icona-bottone', 'aria-label': 'Cancella la ricerca', hidden: !ui.prodottiCerca,
    onClick: () => {
      clearTimeout(campo.attesa);
      ui.prodottiCerca = '';
      campo.value = '';
      cancella.hidden = true;
      aggiornaRisultati();
      campo.focus();
    },
  }, icona('chiudi'));
  const campo = h('input', {
    id: 'cerca-prodotti', type: 'search', enterkeyhint: 'search', placeholder: `Cerca tra ${righe.length} prodotti`, value: ui.prodottiCerca,
    autocomplete: 'off', 'aria-label': 'Cerca un prodotto',
    onInput: (e) => {
      ui.prodottiCerca = e.target.value;
      cancella.hidden = !e.target.value;
      clearTimeout(campo.attesa);
      campo.attesa = setTimeout(() => aggiornaRisultati(), 200);
    },
  });

  // i filtri si vedono sempre per quello che sono: un interruttore e due tendine con la scelta scritta sopra
  const ini = inizialiDi(ctx);
  const mostra = h('select', {
    id: 'mostra-prodotti', class: `gettone${ui.prodottiFiltro !== 'tutti' ? ' scelto' : ''}`, 'aria-label': 'Mostra',
    onChange: (e) => { ui.prodottiFiltro = e.target.value; ctx.ridisegna(); },
  }, [
    ['tutti', 'Tutti'],
    ...(conta.nessuno ? [['nessuno', `Da assegnare · ${conta.nessuno}`]] : []),
    ['comprati', `Comprati da voi · ${conta.comprati}`],
    ['lui', `Di ${ctx.nome('lui')} · ${conta.lui}`],
    ['diviso', `Divisi · ${conta.diviso}`],
    ['lei', `Di ${ctx.nome('lei')} · ${conta.lei}`],
  ].map(([v, t]) => h('option', { value: v, selected: v === ui.prodottiFiltro }, t)));
  const reparto = h('select', {
    id: 'categoria-prodotti', class: `gettone${ui.prodottiCategoria ? ' scelto' : ''}`, 'aria-label': 'Reparto',
    onChange: (e) => { ui.prodottiCategoria = e.target.value; ctx.ridisegna(); },
  },
  h('option', { value: '', selected: !ui.prodottiCategoria }, 'Reparti'),
  categorie.map((c) => h('option', { value: c, selected: c === ui.prodottiCategoria }, `${c} · ${perCategoria.get(c)}`)));
  adattaLarghezza(mostra);
  adattaLarghezza(reparto);
  const sconti = conta.sconti ? gettone('In offerta', conta.sconti, ui.prodottiSconti, () => { ui.prodottiSconti = !ui.prodottiSconti; ctx.ridisegna(); }, { icona: 'percento', classe: 'filtro-sconti' }) : null;

  const fonte = dati.lidl?.aggiornato ? h('button', { type: 'button', class: 'fonte-lidl', onClick: () => spiegaFonte(ctx) },
    icona('info'), h('span', {}, `Da lidl.it, aggiornato ${dateUnite(O.quandoAggiornato(dati.lidl.aggiornato, ora))}`)) : null;

  // l'invito ad assegnare si vede sull'elenco intero: mentre si cerca, conta solo quello che si cerca
  const nuovi = conta.nessuno
    ? h('section', { class: 'avviso attenzione' }, icona('avviso'),
      h('p', { class: 'avviso-testo' }, h('b', {}, conta.nessuno === 1 ? '1 prodotto da assegnare' : `${conta.nessuno} prodotti da assegnare`), `: tocca ${ini.lui}, ½ o ${ini.lei}.`),
      bottone('Mostra', () => { ui.prodottiFiltro = 'nessuno'; ctx.ridisegna(); }, { tipo: 'primario' }))
    : null;

  // tutte le righe, sezione per sezione; quelle non cambiate si riusano, e restano al loro posto
  const viste = new Set(righe.map((r) => r.chiave));
  for (const [chiave, f] of righeFatte) {
    if (viste.has(chiave)) continue;
    lasciaFoto(f.el);
    righeFatte.delete(chiave);
  }
  for (const [c, x] of pagina.sezioni) {
    if (perCategoria.has(c)) continue;
    altezze?.unobserve(x.el);
    pagina.sezioni.delete(c);
  }

  const filtriAccesi = ui.prodottiFiltro !== 'tutti' || ui.prodottiCategoria || ui.prodottiSconti;
  aggiornaRisultati = () => {
    if (giro !== giri) return; // la pagina è già stata ridisegnata: vale il disegno nuovo
    const cerca = (ui.prodottiCerca || '').trim();
    if (nuovi) nuovi.hidden = ui.prodottiFiltro === 'nessuno' || Boolean(cerca);
    const filtrate = O.filtraRighe(righe, { filtro: ui.prodottiFiltro, categoria: ui.prodottiCategoria, cerca: ui.prodottiCerca, soloSconti: ui.prodottiSconti });
    const sezioni = O.sezioniPerCategoria(filtrate, ora);
    const contatore = { n: 0 };
    riconcilia(pagina.risultati, sezioni.length ? sezioni.map((s) => sezioneDi(ctx, s, ora, contatore)) : [vuoto('Nessun prodotto', cerca && dati.lidl
      ? 'Non l\'avete mai comprato e non è passato dal sito Lidl, che pubblica le offerte di questi giorni e una parte dell\'assortimento fisso. Quello che compare sul sito poi resta qui.'
      : 'Prova un\'altra parola o togli un filtro.', filtriAccesi ? bottone('Togli i filtri', () => {
      ui.prodottiFiltro = 'tutti'; ui.prodottiCategoria = ''; ui.prodottiSconti = false; ctx.ridisegna();
    }, { tipo: 'secondario' }) : null, 'cerca')]);
    riportaFuoco();
  };
  aggiornaRisultati();

  // la testata e l'avviso si rifanno (pochi nodi); i risultati restano dove sono
  riconcilia(pagina.el, [
    h('div', { class: 'prodotti-testa' },
      h('div', { class: 'cerca', role: 'search' }, icona('cerca'), campo, cancella),
      h('div', { class: 'gettoni filtri', role: 'group', 'aria-label': 'Filtri' }, sconti, mostra, reparto),
      fonte),
    nuovi,
    pagina.risultati,
  ].filter(Boolean));
  return pagina.el;
}

function spiegaFonte(ctx) {
  const ini = inizialiDi(ctx);
  apriFoglio({
    titolo: 'Da dove vengono i prodotti',
    contenuto: [
      h('p', {}, 'Ogni 3 ore l\'app legge le pagine pubbliche di lidl.it: le offerte di questi giorni e dei prossimi, una parte dell\'assortimento fisso. Non tutto il negozio: il resto non è pubblicato da nessuna parte.'),
      h('p', {}, 'I vostri prodotti ci sono sempre, presi dagli scontrini. La spesa vista sul sito nelle settimane passate resta, con l\'ultimo prezzo.'),
      h('p', {}, `${ini.lui}, ½ o ${ini.lei} valgono anche per quello che non avete ancora comprato: quando sarà in uno scontrino, la riga sarà già assegnata.`),
      h('p', { class: 'nota' }, 'Prezzi nazionali del sito: in negozio vale il cartellino.'),
    ],
  });
}

// ---------- il foglio del prodotto (uno solo) ----------

/**
 * Trova la riga di un vostro prodotto (chiave = nome sullo scontrino) tra quelle di Prodotti, per aprirne il foglio
 * da uno scontrino o da Statistiche; se non c'è (prodotto tolto), una riga solo vostra.
 */
export function rigaDelProdotto(ctx, chiave) {
  const r = righeDi(ctx).find((x) => x.nostro?.chiave === chiave);
  if (r) return r;
  const n = nostriProdotti(ctx).find((x) => x.chiave === chiave) || { chiave, nome: nomeLeggibile(chiave), volte: 0, cents: 0, categoria: 'Altro' };
  return { chiave: `r:${chiave}`, lidl: null, nostro: n, simile: null, chi: ctx.dati.regole[chiave] || null, legame: { tipo: 'regola', nome: chiave }, categoria: n.categoria, nuovo: !ctx.dati.regole[chiave] };
}

/**
 * Il foglio del prodotto. In alto foto, prezzo e quando; poi di chi è (sempre); se si arriva da uno scontrino,
 * anche «solo in questo scontrino»; poi i valori nutrizionali, i dati del sito e le azioni.
 * scontrino: { s, riga, cents } quando lo si apre da una riga di uno scontrino.
 */
export function apriProdotto(ctx, r, { scontrino = null } = {}) {
  const ora = oraDi(ctx);
  const p = r.lidl, n = r.nostro;
  const passato = p && O.stato(p, ora) === 'passato';
  // la regola e la scelta «solo qui» come sono adesso: il foglio resta aperto dopo «sempre», e quello che si sceglie dopo
  // (e le etichette) parte da lì, non da com'erano quando il foglio si è aperto
  let regola = r.legame.tipo === 'regola' ? (ctx.dati.regole[r.legame.nome] || null) : null;
  let soloQuiChi = scontrino?.riga.chi || null;
  apriFoglio({
    titolo: scontrino ? (ctx.dati.catalogo[scontrino.riga.nome]?.nome || nomeLeggibile(scontrino.riga.nome)) : nomeRiga(r),
    classe: 'foglio-prodotto',
    contenuto: (chiudi) => {
      const testa = h('div', { class: 'prodotto-testa' },
        foto(fotoDi(ctx, r), 'foto', true),
        h('div', { class: 'foglio-sezione' },
          p ? h('p', { class: 'nota' }, [p.marca, unito(p.confezione)].filter(Boolean).join(' · ') || 'Prodotto del sito Lidl') : h('p', { class: 'nota' }, 'Sullo scontrino: ', h('span', { class: 'cassa' }, n.chiave)),
          p ? prezzoGrande(p) : null,
          p ? h('p', { class: 'prodotto-quando' }, passato ? 'Adesso non è sul sito: prezzo e date dell\'ultima volta.' : h('b', {}, dateUnite(O.quando(p, ora)))) : null,
          n && n.volte ? h('p', { class: 'prodotto-quando' }, h('b', {}, `Lo comprate: ${volte(n)}`), ` · ${formatEuro(n.cents)} in tutto${n.ultima ? ` · l'ultima il ${giornoMese(n.ultima)}` : ''}`) : null,
          !n && r.simile ? h('p', { class: 'prodotto-quando' }, `Simile a ${r.simile.nome}, che comprate (${volte(r.simile)}).`) : null));

      const sempre = h('section', { class: 'foglio-sezione' },
        h('h3', {}, scontrino ? 'Di chi è, sempre' : 'Di chi è'),
        segmenti({
          opzioni: opzioniChi(ctx), valore: r.legame.tipo === 'regola' ? regola : r.chi, etichetta: scontrino ? 'Di chi è sempre' : 'Di chi è', persone: true,
          onCambia: (chi) => {
            salvaChi(ctx, r, chi);
            if (r.legame.tipo === 'regola') regola = chi;
            // da uno scontrino: «sempre» vale anche per questa riga (l'eccezione si toglie)
            if (scontrino && soloQuiChi) {
              ctx.modifica('chiRiga', { id: scontrino.s.id, riga: scontrino.riga.riga, chi: null });
              soloQuiChi = null;
            }
            messaggio(`${nomeRiga(r)}: ${diChi(ctx, chi)}${r.legame.tipo === 'regola' ? ', in tutti gli scontrini' : ''}`, 'ok');
            if (soloQui) { const nuova = sezioneSoloQui(); soloQui.replaceWith(nuova); soloQui = nuova; }
          },
        }),
        h('p', { class: 'nota' }, r.legame.tipo === 'lidl'
          ? 'Non l\'avete ancora comprato: quando sarà in uno scontrino, la riga sarà già assegnata.'
          : 'Vale per tutti gli scontrini, anche quelli che verranno.'),
        r.legame.tipo === 'lidl' && r.chi ? h('div', { class: 'azioni' }, bottone('Togli la scelta', () => { salvaChi(ctx, r, null); chiudi(); messaggio('Scelta tolta', 'ok'); }, { tipo: 'testo' })) : null);

      // «solo in questo scontrino»: si rifà dopo «sempre», con la regola nuova (il confronto e «Torna alla regola (…)»)
      const sezioneSoloQui = () => h('section', { class: 'foglio-sezione' },
        h('h3', {}, 'Solo in questo scontrino'),
        h('p', { class: 'nota' }, 'Sullo scontrino: ', h('span', { class: 'cassa' }, [scontrino.riga.nome, quantitaPerPrezzo(scontrino.riga)].filter(Boolean).join(' · ')), ` · ${formatEuro(scontrino.cents)}`),
        segmenti({
          opzioni: opzioniChi(ctx), valore: soloQuiChi, etichetta: 'Di chi è solo qui', persone: true,
          onCambia: (chi) => {
            ctx.modifica('chiRiga', { id: scontrino.s.id, riga: scontrino.riga.riga, chi: chi === regola ? null : chi });
            chiudi();
            messaggio(`Solo in questo scontrino: ${diChi(ctx, chi)}`, 'ok');
          },
        }),
        h('p', { class: 'nota' }, 'Cambia solo questa riga: la regola resta com\'è per gli altri scontrini.'),
        soloQuiChi ? h('div', { class: 'azioni' }, bottone(`Torna alla regola (${regola ? diChi(ctx, regola) : 'da assegnare'})`, () => {
          ctx.modifica('chiRiga', { id: scontrino.s.id, riga: scontrino.riga.riga, chi: null });
          chiudi();
        }, { tipo: 'testo' })) : null);
      let soloQui = scontrino ? sezioneSoloQui() : null;

      const dati = [];
      const riga = (etichetta, ...valore) => dati.push(h('dt', {}, etichetta), h('dd', {}, ...valore));
      if (p) {
        if (p.prezzo) riga(passato ? 'Prezzo allora' : 'Prezzo', h('b', {}, `${p.prezzo.da ? 'da ' : ''}${euro(p.prezzo.euro)}`), p.prezzo.prima ? ` · ${p.prezzo.consigliato ? 'consigliato' : 'prima'} ${euro(p.prezzo.prima)}` : '', p.prezzo.sconto ? ` · −${p.prezzo.sconto}%` : '');
        if (p.lidlPlus) riga('Con Lidl Plus', h('b', {}, euro(p.lidlPlus.euro)), p.lidlPlus.prima ? ` · senza app ${euro(p.lidlPlus.prima)}` : '', p.lidlPlus.sconto ? ` · −${p.lidlPlus.sconto}%` : '');
        if (!p.prezzo && !p.lidlPlus) riga('Prezzo', 'non indicato sul sito: lo trovi in negozio');
        if (p.confezione) riga('Confezione', unito(p.confezione));
        if (p.unitario) riga('Prezzo al kg/l', unito(p.unitario));
        if (passato) riga('Sul sito', dateUnite(`${O.quando(p, ora).replace(/^Sul sito /, '')}${p.dal && p.al ? ` (in negozio dal ${O.giornoBreve(p.dal)} al ${O.giornoBreve(p.al)})` : ''}`));
        if (p.campagne?.length) riga('Nel volantino', p.campagne.join(', '));
      }
      riga('Reparto', r.categoria);

      return [
        testa,
        sezioneLista(ctx, r),
        sempre,
        soloQui,
        dettagliAlimentari(ctx, { chiave: n?.chiave, id: p?.id }),
        h('section', { class: 'foglio-sezione' }, h('h3', {}, 'Dati'), h('dl', { class: 'dati-tecnici' }, dati)),
        p?.punti?.length ? h('ul', { class: 'punti' }, p.punti.map((t) => h('li', {}, t))) : null,
        h('div', { class: 'azioni colonna' },
          p?.url && SITO.test(p.url) ? h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', class: 'bottone contorno' }, icona('esterno'), h('span', {}, 'Apri su lidl.it')) : null,
          n ? bottone('Nome e reparto', () => modificaProdotto(ctx, n), { tipo: 'contorno', icona: 'matita' }) : null,
          n && !p && fotoEverli(ctx, n) ? bottone('Foto sbagliata? Toglila', () => {
            ctx.modifica('prodotto', { nome: n.chiave, info: { fotoNo: true } });
            chiudi();
            messaggio('Foto tolta', 'ok');
          }, { tipo: 'testo' }) : null),
        n && !p && fotoEverli(ctx, n) ? h('p', { class: 'fonte' }, `Foto: ${fotoEverli(ctx, n).nome}, dal vostro negozio Lidl su Everli.`) : null,
      ];
    },
  });
}

function quantitaPerPrezzo(riga) {
  if (riga.quantita === 1 && riga.unita !== 'kg') return null;
  return `${formatQuantita(riga.quantita, riga.unita).replace(' ', NB)} ×${NB}${formatEuro(cent(riga.prezzo_unitario))}`;
}

/** Nome leggibile e reparto di un vostro prodotto. */
export function modificaProdotto(ctx, n) {
  const categorie = [...new Set([...O.ORDINE_CATEGORIE, ...ctx.dati.categorie, n.categoria])];
  apriFoglio({
    titolo: 'Nome e reparto',
    contenuto: (chiudi) => {
      const nome = h('input', { id: 'prodotto-nome', type: 'text', value: n.nome, autocomplete: 'off' });
      const categoria = h('select', { id: 'prodotto-categoria' }, categorie.map((c) => h('option', { value: c, selected: c === n.categoria }, c)));
      return h('form', {
        class: 'modulo', id: 'modulo-prodotto',
        onSubmit: (e) => {
          e.preventDefault();
          ctx.modifica('prodotto', { nome: n.chiave, info: { nome: nome.value.trim() || nomeLeggibile(n.chiave), categoria: categoria.value } });
          chiudi();
          messaggio('Prodotto aggiornato', 'ok');
        },
      },
      h('p', { class: 'nota' }, 'Sullo scontrino: ', h('span', { class: 'cassa' }, n.chiave)),
      h('div', { class: 'campo' }, h('label', { for: 'prodotto-nome' }, 'Nome'), nome),
      h('div', { class: 'campo' }, h('label', { for: 'prodotto-categoria' }, 'Reparto'), categoria));
    },
    piede: () => h('button', { type: 'submit', form: 'modulo-prodotto', class: 'bottone primario' }, 'Salva'),
  });
}
