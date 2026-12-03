// Lista (Spesa 3.1): la prossima spesa, in due.
// - Programmare: il giorno (facoltativo), le voci dai due telefoni, aggiunte cercando tra i vostri prodotti e quelli del
//   sito, dai suggerimenti (è ora, i soliti, le offerte di quel giorno) o scritte a mano; quanti e di chi; la stima.
// - In negozio (#/lista/negozio): in ordine di reparto, una mano, bersagli grandi, senza rete; la spunta si vede al tocco
//   e arriva all'altro telefono quando torna la rete; lo schermo resta acceso.
// - Dopo: lo scontrino chiude da solo le voci che ci sono (vedi aggiungi.js → salva); il resto resta.
// La logica sta in ../lista.js, le operazioni sul file in ../modifiche-lista.js.
// Nell'app la pagina Lista si aggiorna sul posto come Prodotti: il campo «Aggiungi alla lista…» resta lo stesso nodo tra un
// disegno e l'altro (data-resta), così la pagina sotto si rifà anche mentre si scrive, senza perdere tasti né tastiera.

import { h, icona, disco, bottone, apriFoglio, chiudiFoglio, messaggio, segmenti, riconcilia } from '../dom.js';
import * as O from '../offerte.js';
import { formatEuro, idCasuale } from '../util.js';
import * as L from '../lista.js';
import { inizialiDi, opzioniChi, vuoto, contatore, giornoMese } from './comuni.js';
import { righeDi, apriProdotto, foto, fotoDi, aggiungiRigaAllaLista } from './prodotti.js';

const NB = ' '; // spazio che non va a capo
const oraDi = (ctx) => (ctx.ora ? ctx.ora() : new Date());
// l'ora del telefono; l'archivio la porta dopo tutto quello che il telefono ha visto (L.istante, quando l'operazione va in coda)
const adesso = (ctx) => oraDi(ctx).toISOString();
const ioDi = (ctx) => (ctx.config?.chi === 'lui' || ctx.config?.chi === 'lei' ? ctx.config.chi : null);
/** La lista di adesso (la copia con la coda: anche quello arrivato o aggiunto dopo l'ultimo disegno). */
const vociAdesso = (ctx) => (ctx.archivio?.vistaDi ? ctx.archivio.vistaDi('lista.json') : ctx.dati.lista)?.voci || ctx.dati.lista?.voci || [];
/** «Togli dalla lista»: tutti gli id che questo telefono conosce adesso (il suo e gli alias delle aggiunte unite). */
const idsVisti = (ctx, v) => L.idsDellaVoce(v, vociAdesso(ctx));
const unite = (t) => String(t).replace(/(\d{1,2}) ([a-z]{3})\b/g, `$1${NB}$2`);
const quante = (n, una, tante) => (n === 1 ? `1 ${una}` : `${n} ${tante}`);

function leggi(chiave) { try { return localStorage.getItem(chiave); } catch { return null; } }
function scrivi(chiave, valore) { try { if (valore == null) localStorage.removeItem(chiave); else localStorage.setItem(chiave, valore); } catch { /* resta in memoria */ } }

// ---------- lo stato della lista, calcolato una volta per disegno ----------

function statoLista(ctx) {
  const { dati } = ctx;
  const ora = oraDi(ctx);
  const oggi = L.giornoDi(ora);
  const lista = dati.lista || { voci: [], fatte: [], rimandati: {}, quando: null };
  const giorno = L.giornoDellaSpesa(lista, oggi);
  const righe = righeDi(ctx, ora);
  const indice = L.indiceRighe(righe);
  const prezzi = L.prezziDagliScontrini(dati.scontrini);
  const voci = lista.voci || [];
  const opz = { indice, prezzi, giorno, regole: dati.regole, regoleLidl: dati.regoleLidl || {} };
  const aperte = voci.filter((v) => !v.presa);
  const prese = voci.filter((v) => v.presa);
  return { ora, oggi, lista, giorno, righe, indice, prezzi, voci, aperte, prese, stima: L.stimaLista(aperte, opz), stimaPrese: L.stimaLista(prese, opz) };
}
const info = (s, v) => s.stima.perVoce.get(v.id) || s.stimaPrese.perVoce.get(v.id) || { cents: null, chi: null, riga: null, offerta: null };

// ---------- pezzi in comune: parti, disco, dettagli di una voce ----------

/** Iniziale e nome di ciascuno con la sua parte (il suo più metà del diviso), poi «? 6,50 €» per quello da assegnare. */
function partiStima(ctx, stima) {
  const ini = inizialiDi(ctx);
  const parte = (chi, cents, nome) => h('span', { class: 'parte' }, disco(chi, ini[chi], 'piccolo'), h('span', {}, nome ? `${nome} ` : '', h('b', {}, formatEuro(cents))));
  return h('p', { class: 'parti-stima' },
    parte('lui', stima.lui, ctx.nome('lui')),
    parte('lei', stima.lei, ctx.nome('lei')),
    stima.nessuno ? h('span', { class: 'parte', title: 'Da assegnare' }, disco('nessuno', '?', 'piccolo'), h('span', { class: 'nascosto' }, 'da assegnare '), h('b', {}, formatEuro(stima.nessuno))) : null);
}

function discoChi(ctx, chi) {
  return disco(chi || 'nessuno', inizialiDi(ctx)[chi || 'nessuno'], 'piccolo');
}

/** La riga dei dettagli di una voce: offerta di quel giorno (o perché non vale), quanti × prezzo, nota, chi l'ha aggiunta. */
function dettagliVoce(ctx, s, v, x, { negozio = false, nuova = false } = {}) {
  const parti = [];
  const o = x.offerta;
  if (o && o.stato !== 'valida' && !negozio) {
    parti.push(h('span', { class: 'v-avviso' }, L.fraseOfferta(o, s.giorno, s.oggi)));
  } else if (o?.stato === 'valida') {
    parti.push(h('span', { class: 'etichetta sconto' }, `−${o.sconto}%`), negozio ? '' : ` ${L.nomeGiorno(s.giorno, s.oggi)}`);
  }
  if (x.unitario != null && (v.quantita > 1 || negozio)) parti.push(`${parti.length ? ' · ' : ''}${v.quantita > 1 ? `${v.quantita} × ` : ''}${formatEuro(x.unitario)}${x.aPeso ? ' a volta' : ''}`);
  if (v.nota) parti.push(`${parti.length ? ' · ' : ''}«${v.nota}»`);
  if (nuova) parti.push(parti.length ? ' ' : '', h('span', { class: 'etichetta nuova' }, `da ${ctx.nome(v.aggiunta.da)}`));
  return parti;
}

// ---------- la pagina: Lista ----------

// La pagina resta tra un disegno e l'altro: il contenitore e il blocco del campo sono sempre gli stessi nodi (il resto si rifà).
// Il campo guarda il contesto dell'ultimo disegno: i risultati e «già in lista» sono sempre quelli di adesso.
let pagina = null; // { el, aggiungi }
let ultimo = null; // { ctx, s } dell'ultimo disegno della Lista

export function vistaLista(ctx) {
  const s = statoLista(ctx);
  // «nuova»: aggiunta dall'altro telefono dopo l'ultima volta che si è aperta la lista qui (si ricorda per telefono)
  if (ctx.ui.listaVistaPrima == null) {
    ctx.ui.listaVistaPrima = leggi('spesa:lista-vista') || s.ora.toISOString();
    scrivi('spesa:lista-vista', s.ora.toISOString());
  }
  ctx.ui.listaCerca ??= '';
  const cercando = Boolean(ctx.ui.listaCerca.trim());
  ultimo = { ctx, s };
  if (!pagina) {
    pagina = { el: h('div', {}), aggiungi: null };
    pagina.aggiungi = campoAggiungi(ctx, s);
  }
  pagina.el.className = `contenuto-lista${cercando ? ' cerca-attiva' : ''}`;
  pagina.aggiungi.aggiorna(); // i risultati con i dati di adesso (una voce appena aggiunta ha già la spunta)
  // in cima il campo per aggiungere (i risultati restano sopra la tastiera); poi la prossima spesa, le voci per reparto,
  // le prese e, in fondo, i suggerimenti: la lista viene prima delle idee
  riconcilia(pagina.el, [
    cartaChiusura(ctx, s),
    pagina.aggiungi,
    schedaProssima(ctx, s),
    ...(s.aperte.length ? L.perReparto(s.aperte).map((g) => sezioneReparto(ctx, s, g)) : []),
    sezionePrese(ctx, s),
    sezioneSuggerimenti(ctx, s),
  ].filter(Boolean));
  return pagina.el;
}

/** In cima: il giorno della prossima spesa, quante voci, la stima e la parte di ciascuno, «Comincia la spesa». */
function schedaProssima(ctx, s) {
  const n = s.aperte.length;
  const quando = s.lista.quando;
  const passato = quando && quando < s.oggi;
  const giornoBtn = h('button', { type: 'button', class: 'giorno-spesa', onClick: () => apriGiorno(ctx, s) },
    icona('calendario'),
    h('span', {}, quando && !passato ? L.giornoLungo(quando) : 'Quando? Scegli il giorno'),
    h('span', { class: 'nascosto' }, ': cambia'));
  const vicino = quando && !passato && ['oggi', 'domani'].includes(L.nomeGiorno(quando, s.oggi)) ? L.nomeGiorno(quando, s.oggi) : null;
  return h('section', { class: 'scheda prossima', 'aria-labelledby': 't-prossima' },
    h('div', { class: 'prossima-testa' },
      h('h2', { class: 'sezione-titolo', id: 't-prossima' }, 'Prossima spesa'),
      vicino ? h('span', { class: 'prossima-quando' }, vicino) : null),
    giornoBtn,
    passato ? h('p', { class: 'nota manca' }, `Era per ${L.giornoLungo(quando).toLowerCase()}: scegli il prossimo giorno.`) : null,
    n ? [
      h('p', { class: 'prossima-cifra' },
        h('span', {}, quante(n, 'voce', 'voci')),
        s.stima.totale ? [' · ', h('b', {}, `circa ${formatEuro(s.stima.totale)}`)] : null),
      s.stima.totale ? partiStima(ctx, s.stima) : null,
      s.stima.senzaPrezzo ? h('p', { class: 'nota-piccola' }, `${quante(s.stima.senzaPrezzo, 'voce', 'voci')} senza prezzo: ${s.stima.senzaPrezzo === 1 ? 'non è' : 'non sono'} nella stima.`) : null,
      bottone('Comincia la spesa', () => entraInNegozio(ctx), { tipo: 'primario', icona: 'carrello', classe: 'grande', id: 'comincia-spesa' }),
    ] : h('p', { class: 'nota' }, 'La lista è vuota. Aggiungete quello che manca, dai due telefoni: lo vedete tutti e due, e in negozio va in ordine di reparto.'));
}

// ---------- aggiungere: cerca tra i prodotti, oppure scritta a mano ----------

// Il dito (o il mouse) giù su un risultato: i risultati non si rifanno finché non si alza e il click è arrivato (un
// ridisegno in mezzo rifarebbe il nodo sotto il dito, e il tocco andrebbe perso). Poi si rifanno, se nel frattempo serviva.
let risultatoGiu = null; // { el, rinviato: funzione | null }
if (typeof document !== 'undefined') {
  const su = () => {
    const x = risultatoGiu;
    risultatoGiu = null;
    if (!x?.rinviato) return;
    let fatto = false;
    const vai = () => { if (!fatto) { fatto = true; setTimeout(x.rinviato, 0); } };
    document.addEventListener('click', vai, { capture: true, once: true });
    setTimeout(vai, 600);
  };
  for (const tipo of ['pointerup', 'pointercancel']) document.addEventListener(tipo, su, { capture: true, passive: true });
}

/** I risultati di una ricerca: prima i vostri prodotti, poi quelli in offerta quel giorno, poi gli altri (al massimo 8). */
function trovati(s, testo) {
  const righe = O.filtraRighe(s.righe, { cerca: testo });
  const peso = (r) => (r.nostro ? 0 : L.offertaNelGiorno(r.lidl, s.giorno)?.stato === 'valida' ? 1 : 2);
  return righe
    .sort((a, b) => peso(a) - peso(b) || (b.nostro?.volte || 0) - (a.nostro?.volte || 0) || (b.lidl ? O.sconto(b.lidl) : 0) - (a.lidl ? O.sconto(a.lidl) : 0)
      || (a.nostro?.nome || a.lidl.nome).localeCompare(b.nostro?.nome || b.lidl.nome, 'it'))
    .slice(0, 8);
}

/**
 * Il campo «Aggiungi alla lista» con i risultati sotto, aggiornati mentre si scrive (senza ridisegnare la pagina).
 * Invio aggiunge la prima riga: il prodotto con lo stesso nome se c'è, altrimenti la voce scritta così.
 * nelFoglio: dentro il foglio «Aggiungi» del negozio. Nella pagina Lista il blocco resta tra un disegno e l'altro
 * (vistaLista): contesto e stato sono quelli dell'ultimo disegno, e aggiorna() rifà i risultati con i dati di adesso.
 * Restituisce il blocco, con aggiorna.
 */
function campoAggiungi(ctx0, s0, { nelFoglio = false, dopo = null } = {}) {
  const qui = () => (nelFoglio || !ultimo ? { ctx: ctx0, s: s0 } : ultimo);
  const ui = ctx0.ui;
  const id = nelFoglio ? 'aggiungi-foglio' : 'aggiungi-lista';
  const elenco = h('ul', { class: 'elenco risultati', id: `${id}-risultati`, 'aria-label': 'Da aggiungere' });
  const campo = h('input', {
    id, type: 'search', enterkeyhint: 'done', autocomplete: 'off', placeholder: 'Aggiungi alla lista…', 'aria-label': 'Aggiungi alla lista: scrivi che cosa',
    value: nelFoglio ? '' : ui.listaCerca, 'aria-controls': `${id}-risultati`,
    // un campo che resta lo stesso nodo: la pagina sotto si può ridisegnare anche mentre si scrive (vedi app.js, disegnaDaEvento)
    'data-resta': nelFoglio ? null : 'si',
    onInput: (e) => {
      if (!nelFoglio) ui.listaCerca = e.target.value;
      cancella.hidden = !e.target.value;
      clearTimeout(campo.attesa);
      campo.attesa = setTimeout(aggiorna, 120);
    },
    onKeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      // i risultati di quello che c'è scritto adesso (anche se Invio arriva prima dell'aggiornamento mentre si scrive)
      clearTimeout(campo.attesa);
      aggiorna();
      elenco.querySelector('button.risultato')?.click();
    },
  });
  const cancella = h('button', {
    type: 'button', class: 'icona-bottone', 'aria-label': 'Cancella', hidden: !campo.value,
    onClick: () => { clearTimeout(campo.attesa); campo.value = ''; if (!nelFoglio) ui.listaCerca = ''; cancella.hidden = true; aggiorna(); campo.focus(); },
  }, icona('chiudi'));
  const aggiunto = (voce, quantita) => {
    const { ctx } = qui();
    clearTimeout(campo.attesa);
    campo.value = '';
    if (!nelFoglio) ui.listaCerca = '';
    cancella.hidden = true;
    // «Annulla» toglie solo questa aggiunta: se l'altro telefono ha appena aggiunto lo stesso prodotto, la sua resta
    messaggio(quantita > 1 ? `${voce.nome}: ${quantita}` : `${voce.nome} in lista`, 'ok', 3200, quantita > 1 ? null : { testo: 'Annulla', fai: () => ctx.modifica('togliVoce', { id: voce.id, ids: [voce.id], il: adesso(ctx) }) });
    // il campo si svuota e resta com'è (con il fuoco e la tastiera); la pagina si rifà con la voce nuova appena la modifica
    // è in coda (l'evento «modificato» dell'archivio)
    if (dopo) dopo(); else aggiorna();
  };
  // il tocco su un risultato non toglie il fuoco al campo: la tastiera resta aperta per la voce dopo
  const tieni = (e) => { e.preventDefault(); risultatoGiu = { el: e.currentTarget, rinviato: null, dal: Date.now() }; };
  // I risultati restano gli stessi nodi finché non cambia quello che mostrano: un disegno che arriva mentre il dito (o il
  // mouse) è giù su un risultato non lo rifà, e il tocco non si perde. Al tocco, la voce in lista è quella di adesso.
  const fatti = new Map(); // chiave -> { li, firma }
  const riusa = (chiave, firma, crea) => {
    const x = fatti.get(chiave);
    if (x && x.firma === firma) return x.li;
    const li = crea();
    fatti.set(chiave, { li, firma });
    return li;
  };
  function aggiorna() {
    // il dito è giù su uno di questi risultati: si rifanno dopo il tocco (al più 5 s: un rilascio perso non li ferma)
    if (risultatoGiu?.el && elenco.contains(risultatoGiu.el) && Date.now() - risultatoGiu.dal < 5000) { risultatoGiu.rinviato = aggiorna; return; }
    const { ctx, s } = qui();
    const testo = campo.value.trim();
    if (!nelFoglio && pagina?.el && pagina.el.classList.contains('cerca-attiva') !== Boolean(testo)) {
      pagina.el.classList.toggle('cerca-attiva', Boolean(testo));
      if (testo && pagina.el.isConnected) window.scrollTo(0, 0); // il campo e i risultati in cima, sopra la tastiera
    }
    if (!testo) { elenco.replaceChildren(); elenco.hidden = true; fatti.clear(); return; }
    const perChiave = L.vociPerChiave(ctx.dati.lista?.voci || []);
    const righe = trovati(s, testo);
    const stesso = righe.find((r) => (r.nostro?.nome || r.lidl.nome).localeCompare(testo, 'it', { sensitivity: 'base' }) === 0);
    const libera = riusa('libera', testo, () => h('li', {}, h('button', {
      type: 'button', class: 'risultato libero', onPointerdown: tieni,
      onClick: () => {
        const { ctx: c } = qui();
        const voce = L.nuovaVoce({ id: idCasuale(), testo, da: ioDi(c), il: adesso(c), catalogo: c.dati.catalogo });
        c.modifica('aggiungiVoce', { voce });
        aggiunto(voce, 1);
      },
    }, h('span', { class: 'r-segno', 'aria-hidden': 'true' }, icona('piu')),
    h('span', { class: 'r-testo' }, h('span', { class: 'r-nome' }, `Aggiungi «${testo}»`), h('span', { class: 'r-dettagli' }, 'Scritto così, senza prodotto')))));
    const prodotti = righe.map((r) => {
      const v = L.voceDellaRiga(r, perChiave);
      const p = r.lidl;
      const o = p ? L.offertaNelGiorno(p, s.giorno) : null;
      const u = p ? L.prezzoNelGiorno(p, s.giorno) : s.prezzi.get(r.nostro?.chiave)?.cents;
      const nome = r.nostro?.nome || p.nome;
      const altro = r.nostro ? ` · Lo comprate ${r.nostro.volte === 1 ? '1 volta' : `${r.nostro.volte} volte`}` : p ? ` · ${r.categoria}` : null;
      const fotoR = fotoDi(ctx, r);
      const firma = JSON.stringify([nome, o?.stato === 'valida' ? o.sconto : null, u ?? null, altro, fotoR, v ? v.quantita || 1 : 0]);
      return riusa(L.chiaveRiga(r), firma, () => {
        const det = [
          o?.stato === 'valida' ? h('span', { class: 'etichetta sconto' }, `−${o.sconto}%`) : null,
          u != null ? `${o?.stato === 'valida' ? ' ' : ''}${formatEuro(u)}` : null,
          altro,
        ];
        return h('li', {}, h('button', {
          type: 'button', class: 'risultato', onPointerdown: tieni,
          'aria-label': v ? `${nome}: in lista, ${v.quantita}. Tocca per aggiungerne un altro` : null,
          onClick: () => {
            const { ctx: c } = qui();
            const ora = L.voceDellaRiga(r, L.vociPerChiave(c.dati.lista?.voci || []));
            if (ora) {
              const q = Math.min(99, (ora.quantita || 1) + 1);
              c.modifica('modificaVoce', { id: ora.id, campi: { quantita: q }, il: adesso(c) });
              aggiunto(ora, q);
            } else {
              aggiunto(aggiungiRigaAllaLista(c, r, { silenzioso: true }), 1);
            }
          },
        }, foto(fotoR, 'foto r-foto'),
        h('span', { class: 'r-testo' }, h('span', { class: 'r-nome' }, nome), h('span', { class: 'r-dettagli' }, det)),
        h('span', { class: `r-stato${v ? ' in-lista' : ''}`, 'aria-hidden': 'true' }, v ? (v.quantita > 1 ? String(v.quantita) : '') : '')));
      });
    });
    const nodi = stesso ? [...prodotti, libera] : [libera, ...prodotti];
    const usati = new Set(nodi);
    for (const [k, x] of fatti) if (!usati.has(x.li)) fatti.delete(k);
    riconcilia(elenco, nodi);
    elenco.hidden = false;
  }
  aggiorna();
  const blocco = h('div', { class: `aggiungi-voce${nelFoglio ? ' nel-foglio' : ''}` },
    h('div', { class: 'cerca', role: 'search' }, icona('piu'), campo, cancella),
    elenco);
  blocco.aggiorna = aggiorna;
  return blocco;
}

// ---------- suggerimenti: è ora, i soliti, le offerte di quel giorno ----------

function motivo(ctx, s, x) {
  const offerta = x.offerta ? [h('span', { class: 'etichetta sconto' }, `−${x.offerta.sconto}%`), ` ${L.nomeGiorno(s.giorno, s.oggi)}`] : null;
  if (x.tipo === 'ora') return [h('b', {}, 'È ora'), `: di solito ${L.ogniQuanto(x.intervallo)}, l'ultima il ${unite(giornoMese(x.ultima))}`, offerta ? ' · ' : '', offerta];
  if (x.tipo === 'soliti') return [h('b', {}, 'Di solito'), `: in ${x.volte} spese su ${x.su}`, offerta ? ' · ' : '', offerta];
  const p = x.riga.lidl;
  const u = L.prezzoNelGiorno(p, s.giorno);
  const prima = [p.prezzo?.prima, p.lidlPlus?.prima].find(Boolean);
  return [offerta, u != null ? ` · ${formatEuro(u)}${prima ? ` invece di ${formatEuro(Math.round(prima * 100))}` : ''}` : '', !x.riga.nostro && x.riga.chi ? ` · ${x.riga.chi === 'diviso' ? 'diviso' : `di ${ctx.nome(x.riga.chi)}`}` : ''];
}

function rigaSuggerimento(ctx, s, x) {
  const segno = { ora: 'orologio', soliti: 'ripeti', offerta: 'percento' }[x.tipo];
  return h('li', { class: `suggerimento ${x.tipo}` },
    h('span', { class: 's-segno', 'aria-hidden': 'true' }, icona(segno)),
    h('div', { class: 's-testo' }, h('p', { class: 's-nome' }, x.nome), h('p', { class: 's-motivo' }, motivo(ctx, s, x))),
    h('button', {
      type: 'button', class: 'icona-bottone s-piu', 'aria-label': `Aggiungi ${x.nome}${x.quantita > 1 ? ` (${x.quantita})` : ''}`,
      onClick: () => { chiudiFoglio(); aggiungiRigaAllaLista(ctx, x.riga, { quantita: x.quantita }); },
    }, icona('piu')),
    h('button', {
      type: 'button', class: 'icona-bottone s-no', 'aria-label': `Non ora: ${x.nome}`,
      onClick: () => {
        chiudiFoglio();
        const fino = L.rimandaFino(s.lista, s.oggi, L.abitudini(ctx.dati.scontrini).passo);
        ctx.modifica('rimandaSuggerimento', { chiave: x.chiave, fino, il: adesso(ctx) });
        messaggio(`${x.nome}: non lo suggerisco per questa spesa`, 'info');
      },
    }, icona('chiudi')));
}

function sezioneSuggerimenti(ctx, s) {
  const tutti = L.suggerimenti({ scontrini: ctx.dati.scontrini, indice: s.indice, voci: s.voci, rimandati: s.lista.rimandati || {}, giorno: s.giorno, oggi: s.oggi });
  if (!tutti.length) return null;
  const quando = s.lista.quando && s.lista.quando >= s.oggi ? ` per ${L.nomeGiorno(s.giorno, s.oggi)}` : '';
  const primi = tutti.slice(0, 4);
  return h('section', { class: 'sezione suggerimenti', 'aria-labelledby': 't-sugg' },
    h('h2', { class: 'sezione-titolo', id: 't-sugg' }, h('span', {}, `Suggerimenti${quando}`), h('span', { class: 'conta' }, String(tutti.length))),
    h('ul', { class: 'elenco' }, primi.map((x) => rigaSuggerimento(ctx, s, x))),
    tutti.length > primi.length ? bottone(`Vedi tutti i suggerimenti (${tutti.length})`, () => apriFoglio({
      titolo: `Suggerimenti${quando}`,
      contenuto: [
        h('p', { class: 'nota' }, 'Dagli scontrini: quello che sta per finire (È ora), quello che c\'è quasi sempre (Di solito) e le offerte di quel giorno sulle vostre cose.'),
        h('ul', { class: 'elenco riquadrato' }, tutti.map((x) => rigaSuggerimento(ctx, s, x))),
      ],
    }), { tipo: 'testo', classe: 'vedi-tutti' }) : null);
}

// ---------- le voci, per reparto ----------

function rigaVoce(ctx, s, v) {
  const x = info(s, v);
  const nuova = v.aggiunta?.da && v.aggiunta.da !== ioDi(ctx) && v.aggiunta.il > (ctx.ui.listaVistaPrima || '');
  const chiNome = x.chi ? (x.chi === 'diviso' ? 'diviso' : `di ${ctx.nome(x.chi)}`) : 'da assegnare';
  return h('li', { class: 'voce-lista' },
    h('button', {
      type: 'button', class: 'voce-apri', onClick: () => apriVoce(ctx, s, v),
      'aria-label': `${v.nome}${v.quantita > 1 ? `, ${v.quantita}` : ''}, ${chiNome}${x.cents != null ? `, circa ${formatEuro(x.cents)}` : ''}`,
    },
    v.prodotto && x.riga ? foto(fotoDi(ctx, x.riga), 'foto v-foto') : h('span', { class: 'foto vuota v-foto', 'aria-hidden': 'true' }),
    h('span', { class: 'v-testo', 'aria-hidden': 'true' },
      h('span', { class: 'v-nome' }, v.nome, v.quantita > 1 ? h('span', { class: 'v-qta' }, `×${v.quantita}`) : null),
      h('span', { class: 'v-dettagli' }, dettagliVoce(ctx, s, v, x, { nuova }))),
    h('span', { class: 'v-destra', 'aria-hidden': 'true' },
      x.cents != null ? h('span', { class: 'v-importo' }, formatEuro(x.cents)) : null,
      discoChi(ctx, x.chi))));
}

function sezioneReparto(ctx, s, g) {
  return h('section', { class: 'sezione reparto-lista' },
    h('h2', { class: 'sezione-titolo' }, h('span', {}, g.categoria), h('span', { class: 'conta' }, String(g.voci.length))),
    h('ul', { class: 'elenco' }, g.voci.map((v) => rigaVoce(ctx, s, v))));
}

/** Le voci prese in negozio e non ancora chiuse da uno scontrino: si possono togliere adesso. */
function sezionePrese(ctx, s) {
  if (!s.prese.length) return null;
  return h('section', { class: 'sezione prese', 'aria-labelledby': 't-prese' },
    h('h2', { class: 'sezione-titolo', id: 't-prese' }, h('span', {}, 'Prese in negozio'), h('span', { class: 'conta' }, String(s.prese.length))),
    h('ul', { class: 'elenco' }, s.prese.map((v) => h('li', { class: 'presa-riga' },
      h('span', { class: `n-spunta presa ${v.presa.da || 'nessuno'}`, 'aria-hidden': 'true' }),
      h('span', { class: 'v-nome' }, v.nome, v.quantita > 1 ? h('span', { class: 'v-qta' }, `×${v.quantita}`) : null),
      h('span', { class: 'nota-piccola' }, v.presa.da ? `${ctx.nome(v.presa.da)}` : '')))),
    h('p', { class: 'nota-piccola' }, 'Si tolgono da sole quando aggiungete lo scontrino. Se avete fatto la spesa altrove, toglietele adesso.'),
    h('div', { class: 'azioni' }, bottone(`Togli le ${s.prese.length === 1 ? 'voce presa' : `${s.prese.length} voci prese`}`, () => {
      ctx.modifica('chiudiVoci', { voci: s.prese.map((v) => ({ id: v.id, come: 'spunta' })), il: adesso(ctx) });
      messaggio(s.prese.length === 1 ? 'Tolta la voce presa' : `Tolte ${s.prese.length} voci prese`, 'ok');
    }, { tipo: 'secondario' })));
}

/**
 * Dopo uno scontrino (o «Togli le voci prese»): quante voci sono state fatte, con «Vedi» e «Rimetti». Per 3 giorni.
 * Con uno scontrino le voci sono tutte quelle chiuse da lui (anche da due telefoni); senza, quelle di quella chiusura.
 * Una chiusura scritta male (senza il suo istante) non si mostra.
 */
function cartaChiusura(ctx, s) {
  const c = s.lista.chiusura;
  const giorno = c && typeof c === 'object' ? L.giornoSicuro(c.il) : null;
  if (!giorno || L.giorniTra(giorno, s.oggi) > 3 || leggi('spesa:lista-chiusura-vista') === c.il) return null;
  const fatte = (s.lista.fatte || []).filter((f) => (c.scontrino ? f.scontrino === c.scontrino : f.il === c.il));
  if (!fatte.length) return null;
  const nelloScontrino = fatte.filter((f) => f.come === 'scontrino').length;
  const spuntate = fatte.length - nelloScontrino;
  const frase = c.scontrino
    ? [`Spesa di ${unite(giornoMese(c.giorno))}: `, h('b', {}, quante(fatte.length, 'voce fatta', 'voci fatte')), nelloScontrino && spuntate ? ` (${nelloScontrino} nello scontrino, ${spuntate} ${spuntate === 1 ? 'spuntata' : 'spuntate'})` : '', '. Il resto è per la prossima volta.']
    : [h('b', {}, quante(fatte.length, 'voce presa tolta', 'voci prese tolte')), ' dalla lista.'];
  const carta = h('section', { class: 'fascia ok chiusura', role: 'status' },
    icona('ok'),
    h('p', {}, frase),
    h('div', { class: 'chiusura-azioni' },
      bottone('Vedi', () => apriFatte(ctx, fatte, c), { tipo: 'testo' }),
      h('button', { type: 'button', class: 'icona-bottone', 'aria-label': 'Chiudi questo avviso', onClick: () => { scrivi('spesa:lista-chiusura-vista', c.il); carta.remove(); } }, icona('chiudi'))));
  return carta;
}

function apriFatte(ctx, fatte, c) {
  apriFoglio({
    titolo: c.scontrino ? `Fatte con lo scontrino di ${unite(giornoMese(c.giorno))}` : 'Voci prese tolte',
    contenuto: [
      h('p', { class: 'nota' }, 'Sono uscite dalla lista. Se una non andava tolta, rimettila.'),
      h('ul', { class: 'elenco riquadrato' }, fatte.map((f) => {
        const rimetti = bottone('Rimetti', () => {
          ctx.modifica('rimettiVoce', { id: f.id, il: adesso(ctx) });
          rimetti.disabled = true;
          rimetti.querySelector('span').textContent = 'Rimessa';
        }, { tipo: 'secondario' });
        return h('li', { class: 'fatta-riga' },
          h('div', { class: 's-testo' }, h('p', { class: 's-nome' }, f.nome, f.quantita > 1 ? h('span', { class: 'v-qta' }, `×${f.quantita}`) : null), h('p', { class: 's-motivo' }, f.come === 'scontrino' ? 'Nello scontrino' : 'Spuntata in negozio')),
          rimetti);
      })),
    ],
  });
}

// ---------- il foglio di una voce scritta a mano (i prodotti aprono il loro foglio) ----------

function apriVoce(ctx, s, v) {
  const riga = v.prodotto ? info(s, v).riga : null;
  if (riga) { apriProdotto(ctx, riga); return; }
  const mod = (campi) => ctx.modifica('modificaVoce', { id: v.id, campi, il: adesso(ctx) });
  const categorie = [...new Set([...O.ORDINE_CATEGORIE, v.categoria])];
  apriFoglio({
    titolo: v.nome,
    contenuto: (chiudi) => {
      const nome = h('input', { id: 'voce-nome', type: 'text', value: v.nome, maxlength: '80', autocomplete: 'off', 'data-fuoco': 'no', onChange: (e) => { if (e.target.value.trim()) mod({ nome: e.target.value }); } });
      const reparto = h('select', { id: 'voce-reparto', onChange: (e) => mod({ categoria: e.target.value }) }, categorie.map((c) => h('option', { value: c, selected: c === v.categoria }, c)));
      const nota = h('input', { id: 'voce-nota', type: 'text', value: v.nota || '', maxlength: '120', autocomplete: 'off', placeholder: 'Per esempio: per la torta di sabato', 'data-fuoco': 'no', onChange: (e) => mod({ nota: e.target.value }) });
      return [
        h('div', { class: 'nella-lista-riga' }, h('p', { class: 'nella-lista-titolo' }, h('span', {}, 'Quanti')),
          contatore({ valore: v.quantita || 1, etichetta: `Quanti ${v.nome}`, onCambia: (q) => mod({ quantita: q }) })),
        v.prodotto ? h('p', { class: 'nota' }, 'Questo prodotto adesso non c\'è tra i Prodotti: resta in lista come l\'avete scritto.') : h('section', { class: 'foglio-sezione' },
          h('h3', {}, 'Di chi è'),
          segmenti({ opzioni: opzioniChi(ctx), valore: v.chi || null, etichetta: 'Di chi è', persone: true, onCambia: (chi) => mod({ chi }) }),
          h('p', { class: 'nota' }, 'Serve alla stima. Quando sarà in uno scontrino, la riga nuova sarà già assegnata così.')),
        h('div', { class: 'campo' }, h('label', { for: 'voce-nome' }, 'Nome'), nome),
        h('div', { class: 'campo' }, h('label', { for: 'voce-reparto' }, 'Reparto'), reparto, h('p', { class: 'aiuto' }, 'In negozio la lista va in ordine di reparto.')),
        h('div', { class: 'campo' }, h('label', { for: 'voce-nota' }, 'Nota'), nota),
        v.aggiunta?.da ? h('p', { class: 'nota-piccola' }, `Aggiunta da ${ctx.nome(v.aggiunta.da)}${L.giornoSicuro(v.aggiunta.il) ? `, ${giornoMese(L.giornoSicuro(v.aggiunta.il))}` : ''}.`) : null,
        h('div', { class: 'azioni' }, bottone('Togli dalla lista', () => {
          ctx.modifica('togliVoce', { id: v.id, ids: idsVisti(ctx, v), il: adesso(ctx) });
          chiudi();
          messaggio(`${v.nome}: tolta dalla lista`, 'ok');
        }, { tipo: 'testo', classe: 'pericolo-testo', icona: 'cestino' })),
      ];
    },
    piede: (chiudi) => bottone('Fatto', () => chiudi(), { tipo: 'primario', classe: 'largo' }),
  });
}

// ---------- il giorno della spesa ----------

function apriGiorno(ctx, s) {
  const giorni = Array.from({ length: 7 }, (_, i) => L.piuGiorni(s.oggi, i));
  const scegli = (quando, chiudi) => {
    ctx.modifica('giornoSpesa', { quando, il: adesso(ctx) });
    chiudi();
    messaggio(quando ? `Prossima spesa: ${L.nomeGiorno(quando, s.oggi)}${L.giorniTra(s.oggi, quando) < 7 && L.giorniTra(s.oggi, quando) > 1 ? ` ${unite(giornoMese(quando))}` : ''}` : 'Prossima spesa senza giorno', 'ok');
  };
  apriFoglio({
    titolo: 'Quando fate la spesa?',
    contenuto: (chiudi) => {
      const altro = h('input', { id: 'giorno-altro', type: 'date', min: s.oggi, value: s.lista.quando && !giorni.includes(s.lista.quando) ? s.lista.quando : '', 'data-fuoco': 'no', onChange: (e) => { if (e.target.value) scegli(e.target.value, chiudi); } });
      return [
        h('div', { class: 'giorni', role: 'radiogroup', 'aria-label': 'Il giorno' }, giorni.map((g, i) => {
          const scelto = s.lista.quando === g;
          const [, , gg] = g.split('-');
          return h('button', {
            type: 'button', role: 'radio', 'aria-checked': scelto ? 'true' : 'false', class: `giorno${scelto ? ' scelto' : ''}`,
            'aria-label': L.giornoLungo(g) + (i === 0 ? ', oggi' : i === 1 ? ', domani' : ''),
            onClick: () => scegli(g, chiudi),
          }, h('span', { class: 'g-nome' }, i === 0 ? 'Oggi' : i === 1 ? 'Domani' : L.nomeGiorno(g, s.oggi).slice(0, 3)), h('span', { class: 'g-numero' }, String(Number(gg))));
        })),
        h('div', { class: 'campo' }, h('label', { for: 'giorno-altro' }, 'Un altro giorno'), altro),
        h('p', { class: 'nota' }, 'Lo vedete tutti e due. Le offerte in lista e i suggerimenti guardano a quel giorno.'),
        s.lista.quando ? h('div', { class: 'azioni' }, bottone('Nessun giorno', () => scegli(null, chiudi), { tipo: 'testo' })) : null,
      ];
    },
  });
}

// ---------- in negozio ----------

/**
 * Lo schermo resta acceso in negozio (Screen Wake Lock), se il telefono lo permette e non l'avete spento: si chiede entrando,
 * quando la pagina torna visibile e al tocco dopo (se prima era stato rifiutato); si lascia uscendo, e dopo 10 minuti
 * senza tocchi (il telefono in tasca non resta acceso per ore). Su iPhone, come app della schermata Home, funziona da iOS 18.4.
 */
let blocco = null;
let schermoVoluto = false;
let ultimoTocco = 0;
let negato = false; // l'ultima richiesta è stata rifiutata (risparmio energetico, batteria scarica…)
let notaSchermo = null; // la riga che lo dice, in negozio
const SENZA_TOCCHI = 10 * 60e3;
// dove il telefono non lo sa fare (navigator.wakeLock manca) non si chiede niente e il gettone non c'è: nessun errore
const schermoPossibile = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function';
const richiedi = () => navigator.wakeLock.request('screen');
const schermoScelto = () => leggi('spesa:schermo') !== 'no';
const testoSchermo = () => (negato && schermoScelto() ? 'Il telefono adesso non tiene lo schermo acceso (risparmio energetico?): si spegne come sempre.' : '');
function aggiornaNotaSchermo() {
  if (notaSchermo?.isConnected) notaSchermo.textContent = testoSchermo();
}
let inRichiesta = false; // una richiesta alla volta: ogni ridisegno del negozio la ripete, e un blocco in più resterebbe acceso
async function prendiSchermo() {
  if (!schermoVoluto || blocco || inRichiesta || !schermoPossibile() || document.visibilityState !== 'visible') return;
  inRichiesta = true;
  try {
    const b = await richiedi();
    negato = false;
    b.addEventListener?.('release', () => { if (blocco === b) blocco = null; });
    // usciti dal negozio mentre si chiedeva: si lascia subito. Ottenuto: i 10 minuti senza tocchi contano da adesso (tornando
    // dalla tasca dopo un quarto d'ora non si perde di nuovo al primo controllo)
    if (schermoVoluto) { blocco = b; ultimoTocco = Date.now(); } else b.release?.().catch?.(() => {});
  } catch {
    negato = true;
  } finally {
    inRichiesta = false;
  }
  aggiornaNotaSchermo();
}

if (typeof document !== 'undefined') {
  // tornando visibile (dalla tasca, da un'altra app) è come un tocco: chi guarda lo schermo lo sta usando
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { ultimoTocco = Date.now(); prendiSchermo(); } });
  document.addEventListener('pointerdown', () => { ultimoTocco = Date.now(); if (schermoVoluto && !blocco) prendiSchermo(); }, { passive: true, capture: true });
  setInterval(() => {
    if (blocco && Date.now() - ultimoTocco > SENZA_TOCCHI) lasciaSchermo();
  }, 60e3);
}

function lasciaSchermo() {
  const b = blocco;
  blocco = null;
  try { b?.release?.().catch?.(() => {}); } catch { /* già lasciato */ }
}

/**
 * Il guscio la chiama a ogni pagina: in negozio lo schermo resta acceso, altrove no. Fuori dal negozio (anche uscendo con
 * «indietro» del telefono) la spesa non è più in corso: riaprendo l'app non si riparte dal negozio.
 */
export function schermoAcceso(si) {
  if (!si && leggi('spesa:negozio')) scrivi('spesa:negozio', null);
  const prima = schermoVoluto;
  schermoVoluto = si && schermoScelto();
  if (schermoVoluto && !prima) ultimoTocco = Date.now();
  if (schermoVoluto) prendiSchermo();
  else if (blocco) lasciaSchermo();
}

/**
 * La pagina d'ingresso (la chiave rifiutata, anche in negozio): lo schermo si spegne come sempre, ma la spesa resta in
 * corso: dopo la password si torna in negozio (app.js, collegaNuovo).
 */
export function spegniSchermo() {
  schermoVoluto = false;
  if (blocco) lasciaSchermo();
}

export function entraInNegozio(ctx) {
  scrivi('spesa:negozio', String(Date.now()));
  ctx.vai('#/lista/negozio');
}

/** Esci dal negozio: si torna alla Lista (nell'app con la cronologia, così «indietro» non riporta in negozio). */
export function esciDalNegozio(ctx) {
  scrivi('spesa:negozio', null);
  ctx.ui.negozioCarrello = false;
  ctx.ui.negozioInPosto?.clear();
  if (ctx.esci) ctx.esci('#/lista'); else ctx.vai('#/lista');
}

/** Per il guscio: in negozio da meno di 3 ore? Allora l'app, riaperta, riparte dalla spesa. */
export function spesaInCorso(ora = Date.now()) {
  const t = Number(leggi('spesa:negozio'));
  return Boolean(t) && ora - t < 3 * 3600e3;
}

let preseViste = null; // id -> chi l'ha presa, al disegno di prima: per dire «(nome) ha preso…»

// In negozio le righe non si spostano mentre il dito sta per toccarne una (il tocco prenderebbe la voce sbagliata):
// - una voce appena presa non va nel carrello di colpo: resta barrata nel suo reparto («in posto»), la propria il tempo del
//   colpo d'occhio (1,2 s), quella dell'altro telefono il tempo del suo lampeggio (2 s); poi ci va solo con il dito fermo da
//   un secondo (niente tocchi, scorrimenti, tasti; il dito non è giù sullo schermo), e tutte insieme: le righe si spostano
//   una volta, quando non si sta toccando. Con un tocco solo, dopo 2,2 s;
// - la riga delle novità nella scheda in cima («(nome) ha preso…», «Senza rete…») cambia anche lei solo col dito fermo:
//   comparendo o sparendo sposterebbe tutte le righe sotto.
const RESTA = 1200;
const RESTA_ALTRO = 2000;
const FERMO = 1000;
const LAMPO = 1800; // la durata del lampeggio (style.css, .appena-presa)
const DITO_MASSIMO = 5000; // giù da più di 5 s vuol dire un rilascio perso (come premutoDaPoco in app.js)
let ultimoMovimento = 0;
let ditoGiuOra = false;
let ditoGiuDal = 0;
if (typeof document !== 'undefined') {
  const muove = () => { ultimoMovimento = Date.now(); };
  for (const tipo of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown']) {
    document.addEventListener(tipo, muove, { passive: true, capture: true });
  }
  window.addEventListener('scroll', muove, { passive: true, capture: true });
  document.addEventListener('pointerdown', () => { ditoGiuOra = true; ditoGiuDal = Date.now(); }, { passive: true, capture: true });
  for (const tipo of ['pointerup', 'pointercancel']) document.addEventListener(tipo, () => { ditoGiuOra = false; }, { passive: true, capture: true });
}
/** Il dito (o il mouse) è giù sullo schermo, da meno di 5 s: un rilascio perso non tiene le voci in posto per sempre. */
const ditoGiu = () => ditoGiuOra && Date.now() - ditoGiuDal < DITO_MASSIMO;
const fermo = () => !ditoGiu() && Date.now() - ultimoMovimento >= FERMO;

/** Quando le voci in posto possono andare nel carrello (tutte insieme). */
function quandoNelCarrello(inPosto) {
  let t = ultimoMovimento + FERMO;
  for (const { dal, altro } of inPosto.values()) t = Math.max(t, dal + (altro ? RESTA_ALTRO : RESTA + FERMO));
  return t;
}

// il prossimo disegno del negozio che serve (una voce nel carrello, la riga delle novità): uno solo, al più presto
let timerNegozio = null;
let quandoNegozio = Infinity;
let ctxNegozio = null;
/** Rifà il negozio al tempo t, o appena dopo se il dito non è fermo; fuori dal negozio non fa niente. */
function programmaNegozio(ctx, t) {
  ctxNegozio = ctx;
  if (timerNegozio && t >= quandoNegozio) return;
  clearTimeout(timerNegozio);
  quandoNegozio = t;
  const prova = () => {
    timerNegozio = null;
    quandoNegozio = Infinity;
    const c = ctxNegozio;
    if (typeof document !== 'undefined' && !document.querySelector('main.negozio')) { c?.ui.negozioInPosto?.clear(); return; } // usciti
    if (!fermo()) { programmaNegozio(c, Math.max(ultimoMovimento + FERMO, Date.now() + (ditoGiu() ? 250 : 50))); return; }
    c.ridisegna();
  };
  timerNegozio = setTimeout(prova, Math.max(0, t - Date.now()));
}

/**
 * In negozio. In cima a che punto siete; poi le voci da prendere per reparto, nell'ordine del negozio (la lista è quello
 * che manca); in fondo «Nel carrello», chiuso, con le voci prese (le ultime prima), da toccare per rimetterle.
 */
export function vistaNegozio(ctx) {
  const s = statoLista(ctx);
  const io = ioDi(ctx);
  const n = s.voci.length;
  // le spunte arrivate dall'altro telefono dall'ultimo disegno: lo si dice per 8 secondi (e una volta al lettore di schermo)
  const ora = new Map(s.prese.map((v) => [v.id, String(v.presa.il || '')]));
  const appena = preseViste ? s.prese.filter((v) => !preseViste.has(v.id) && v.presa.da && v.presa.da !== io) : [];
  // Le voci che cambiano posto restano dove sono finché il dito non è fermo («in posto»): le prese arrivate dall'altro
  // telefono nella loro riga (col colore di chi le ha prese e il lampeggio), quelle che l'altro rimette da prendere nel
  // carrello. Entrando nella pagina ognuna è già al suo posto
  const inPosto = (ctx.ui.negozioInPosto ||= new Map()); // id -> { dal, altro, carrello?, il? }
  const t = Date.now();
  const entrando = typeof document !== 'undefined' && !document.querySelector('main.negozio'); // si arriva da un'altra pagina
  if (preseViste && !entrando) {
    for (const v of s.prese) if (!preseViste.has(v.id) && !inPosto.has(v.id)) inPosto.set(v.id, { dal: t, altro: true });
    for (const [id, il] of preseViste) if (!ora.has(id) && !inPosto.has(id)) inPosto.set(id, { dal: t, altro: true, carrello: true, il });
  }
  // non servono più: una presa «nel reparto» che non è più presa, una «nel carrello» presa di nuovo, una voce che non c'è più
  for (const [id, x] of [...inPosto]) if (x.carrello ? ora.has(id) || !s.voci.some((v) => v.id === id) : !ora.has(id)) inPosto.delete(id);
  preseViste = ora;
  if (appena.length) ctx.ui.negozioNotizia = { chi: appena[0].presa.da, nomi: appena.map((v) => v.nome), ids: appena.map((v) => v.id), fino: Date.now() + 8000 };
  const notizia = ctx.ui.negozioNotizia && ctx.ui.negozioNotizia.fino > Date.now() ? ctx.ui.negozioNotizia : null;
  // le voci in posto vanno nel carrello tutte insieme, quando il dito è fermo (e dopo il loro attimo)
  if (inPosto.size) {
    const q = quandoNelCarrello(inPosto);
    if (t >= q && !ditoGiu()) inPosto.clear(); else programmaNegozio(ctx, q);
  }
  // la riga delle novità: quella di adesso, ma cambia solo col dito fermo e insieme alle voci che vanno nel carrello (le
  // righe si spostano una volta sola); entrando nella pagina subito
  const senzaRete = ctx.senzaRete ? 'Senza rete: le spunte restano sul telefono e partono quando torna.' : '';
  const voluta = notizia ? { chiave: `n${notizia.fino}`, notizia, senzaRete } : { chiave: senzaRete ? 's' : '', notizia: null, senzaRete };
  if (entrando || !ctx.ui.negozioRiga || ctx.ui.negozioRiga.chiave === voluta.chiave || (fermo() && !inPosto.size)) ctx.ui.negozioRiga = voluta;
  else programmaNegozio(ctx, inPosto.size ? quandoNelCarrello(inPosto) : ultimoMovimento + FERMO);
  if (notizia) programmaNegozio(ctx, notizia.fino); // dopo 8 s se ne va (sempre col dito fermo)
  const riga = ctx.ui.negozioRiga;
  if (!n) {
    return h('div', { class: 'contenuto-negozio' },
      vuoto('La lista è vuota', 'Aggiungete quello che manca: si vede qui, in ordine di reparto.', bottone('Aggiungi una voce', () => apriAggiungiNegozio(ctx, s), { tipo: 'primario', icona: 'piu' }), 'lista'),
      bottone('Esci dal negozio', () => esciDalNegozio(ctx), { tipo: 'testo' }));
  }
  const nelReparto = (v) => (v.presa ? inPosto.has(v.id) : !inPosto.get(v.id)?.carrello);
  const daPrendere = s.voci.filter(nelReparto);
  const quando = (v) => (v.presa ? String(v.presa.il || '') : inPosto.get(v.id)?.il || '');
  const carrello = s.voci.filter((v) => !nelReparto(v)).sort((a, b) => quando(b).localeCompare(quando(a)));
  // il lampeggio della spunta dell'altro continua da dov'era anche se la pagina si rifà nel frattempo
  const lampo = (v) => {
    const x = inPosto.get(v.id);
    return x?.altro && t - x.dal < LAMPO ? t - x.dal : null;
  };
  const prese = s.prese.length;
  const finito = prese === n;
  const schermo = schermoPossibile() ? h('button', {
    type: 'button', class: 'gettone schermo', 'aria-pressed': schermoScelto() ? 'true' : 'false',
    onClick: (e) => {
      const si = e.currentTarget.getAttribute('aria-pressed') !== 'true';
      scrivi('spesa:schermo', si ? null : 'no');
      e.currentTarget.setAttribute('aria-pressed', si ? 'true' : 'false');
      schermoAcceso(true);
      aggiornaNotaSchermo();
      messaggio(si ? 'Lo schermo resta acceso in negozio' : 'Lo schermo si spegne come sempre', 'info');
    },
  }, icona('schermo'), h('span', {}, 'Schermo acceso')) : null;
  const pct = Math.round((prese / n) * 100);
  const apertoCarrello = Boolean(ctx.ui.negozioCarrello);
  // «(nome) ha preso…» per 8 secondi (poi la pagina si rifà, col dito fermo), altrimenti «Senza rete…» se manca la rete
  const altro = h('p', { class: 'nota-piccola progresso-altro', 'aria-live': 'polite' }, riga.notizia
    ? [h('b', {}, `${ctx.nome(riga.notizia.chi)} ha preso`), `: ${riga.notizia.nomi.join(', ')}.`]
    : riga.senzaRete);
  return h('div', { class: 'contenuto-negozio' },
    h('section', { class: 'scheda progresso', 'aria-label': 'A che punto siete' },
      h('div', { class: 'progresso-cifre' },
        h('p', { class: 'progresso-frase' }, finito ? h('b', {}, 'Tutto nel carrello') : [h('b', {}, `Mancano ${n - prese}`), ` di ${n}`]),
        !finito && s.stima.totale ? h('p', { class: 'nota' }, `circa ${formatEuro(s.stima.totale)}`) : null),
      h('div', { class: 'avanzamento', role: 'progressbar', 'aria-label': 'Voci nel carrello', 'aria-valuemin': '0', 'aria-valuemax': String(n), 'aria-valuenow': String(prese) },
        h('div', { class: 'avanzamento-pieno', style: { width: `${pct}%` } })),
      altro,
      schermo ? h('div', { class: 'progresso-scelte' }, schermo) : null,
      (notaSchermo = h('p', { class: 'nota-piccola progresso-altro', 'aria-live': 'polite' }, testoSchermo()))),
    finito ? h('section', { class: 'fascia ok tutto-preso' }, icona('ok'),
      h('p', {}, 'Quando avete lo scontrino, aggiungetelo: la lista si chiude da sola.')) : null,
    ...L.perReparto(daPrendere).map((g) => repartoNegozio(ctx, s, g, lampo)),
    carrello.length ? h('section', { class: 'sezione carrello', 'aria-labelledby': 't-carrello' },
      h('h2', { class: 'sezione-titolo', id: 't-carrello' },
        h('span', { class: 'titolo-con-disco' }, icona('carrello'), 'Nel carrello'),
        h('span', { class: 'conta' }, String(carrello.length))),
      bottone(apertoCarrello ? 'Nascondi' : `Mostra ${quante(carrello.length, 'voce presa', 'voci prese')}`, () => { ctx.ui.negozioCarrello = !apertoCarrello; ctx.ridisegna(); }, { tipo: 'testo', classe: 'carrello-apri' }),
      apertoCarrello ? [
        h('p', { class: 'nota-piccola' }, 'Le ultime prese sono in cima. Tocca una voce per rimetterla da prendere.'),
        h('ul', { class: 'elenco' }, carrello.map((v) => rigaNegozio(ctx, s, v, null))),
      ] : null) : null,
    h('div', { class: 'azioni colonna negozio-fondo' },
      bottone('Aggiungi una voce', () => apriAggiungiNegozio(ctx, s), { tipo: 'secondario', icona: 'piu' }),
      finito ? bottone('Esci dal negozio', () => esciDalNegozio(ctx), { tipo: 'primario' }) : null));
}

function repartoNegozio(ctx, s, g, lampo = () => null) {
  const restano = g.voci.filter((v) => !v.presa).length;
  return h('section', { class: 'sezione reparto-negozio' },
    h('h2', { class: 'sezione-titolo' }, h('span', {}, g.categoria), h('span', { class: 'conta' }, restano ? `${restano} da prendere` : 'fatto')),
    h('ul', { class: 'elenco' }, g.voci.map((v) => rigaNegozio(ctx, s, v, lampo(v)))));
}

/**
 * Una riga del negozio: tutta la riga si tocca (role=checkbox, alta almeno 72 px); la spunta si vede subito, il salvataggio
 * parte dopo il fotogramma. Una voce presa resta barrata nel suo reparto e va nel carrello quando il dito è fermo (vedi
 * quandoNelCarrello e programmaNegozio); «Annulla» nel messaggio per un tocco sbagliato.
 * lampo: la spunta dell'altro telefono appena arrivata lampeggia; il numero è da quanti ms (il lampeggio continua da lì).
 */
function rigaNegozio(ctx, s, v, lampo) {
  const x = info(s, v);
  const presa = Boolean(v.presa);
  const io = ioDi(ctx);
  const daAltro = presa && v.presa.da && v.presa.da !== io;
  const dettagli = dettagliVoce(ctx, s, v, x, { negozio: true });
  if (daAltro) dettagli.unshift(h('b', { class: 'n-chi' }, `Presa da ${ctx.nome(v.presa.da)}`), dettagli.length ? ' · ' : '');
  const segno = h('span', { class: `n-spunta${presa ? ` presa ${v.presa.da || 'nessuno'}` : ''}`, 'aria-hidden': 'true' });
  // la propria mossa (il tocco, «Annulla») va subito tra le prese viste, prima del ridisegno: così non sembra una mossa
  // dell'altro telefono (che resterebbe in posto lampeggiando, o finirebbe nel carrello chiuso mentre la pillola dice 0)
  const spunta = (si) => {
    const il = adesso(ctx);
    if (preseViste) { if (si) preseViste.set(v.id, il); else preseViste.delete(v.id); }
    return ctx.modifica('spuntaVoce', { id: v.id, presa: si, da: io, il });
  };
  return h('li', { class: `voce-negozio${presa ? ' presa' : ''}${lampo != null ? ' appena-presa' : ''}`, style: lampo ? { animationDelay: `-${Math.round(lampo)}ms` } : null },
    h('button', {
      // l'id fa tornare il fuoco sulla stessa voce dopo il ridisegno (tastiera, lettore di schermo)
      type: 'button', role: 'checkbox', class: 'n-voce', id: `voce-${v.id}`, 'aria-checked': presa ? 'true' : 'false',
      'aria-label': `${v.nome}${v.quantita > 1 ? `, ${v.quantita}` : ''}${daAltro ? `, presa da ${ctx.nome(v.presa.da)}` : ''}`,
      onClick: (e) => {
        const b = e.currentTarget;
        const si = b.getAttribute('aria-checked') !== 'true';
        // prima si vede (il fotogramma dopo), poi si salva e si ridisegna
        b.setAttribute('aria-checked', si ? 'true' : 'false');
        b.parentElement.classList.toggle('presa', si);
        segno.className = `n-spunta${si ? ` presa ${io || 'nessuno'}` : ''}`;
        // la voce resta dov'è e cambia posto col dito fermo: presa, barrata nel suo reparto; tolta dal carrello, nel carrello
        // (senza spunta); tolta o rimessa mentre era ancora lì, resta lì
        const inPosto = (ctx.ui.negozioInPosto ||= new Map());
        const x = inPosto.get(v.id);
        if (x) inPosto.delete(v.id);
        else if (si) inPosto.set(v.id, { dal: Date.now(), altro: false });
        else inPosto.set(v.id, { dal: Date.now(), altro: false, carrello: true, il: String(v.presa?.il || '') });
        requestAnimationFrame(() => setTimeout(() => {
          spunta(si);
          // «Annulla»: torna da prendere nel suo reparto, subito (il dito è sul messaggio, non sulle righe)
          if (si) messaggio(`${v.nome} nel carrello`, 'ok', 4000, { testo: 'Annulla', fai: () => { inPosto.delete(v.id); spunta(false); } });
          if (inPosto.size) programmaNegozio(ctx, quandoNelCarrello(inPosto));
        }, 0));
      },
    },
    v.prodotto && x.riga ? foto(fotoDi(ctx, x.riga), 'foto n-foto') : h('span', { class: 'foto vuota n-foto', 'aria-hidden': 'true' }),
    h('span', { class: 'n-testo' },
      h('span', { class: 'n-nome' }, v.nome, v.quantita > 1 ? h('span', { class: 'v-qta' }, `×${v.quantita}`) : null),
      dettagli.length ? h('span', { class: 'n-dettagli' }, dettagli) : null),
    segno));
}

function apriAggiungiNegozio(ctx, s) {
  apriFoglio({
    titolo: 'Aggiungi una voce',
    classe: 'foglio-aggiungi',
    contenuto: (chiudi) => [
      // aggiunta una voce il foglio si chiude; il negozio si rifà con la voce nuova appena la modifica è in coda
      campoAggiungi(ctx, s, { nelFoglio: true, dopo: () => chiudi() }),
      h('p', { class: 'nota' }, 'Va nel suo reparto, da prendere. La vede anche l\'altro telefono.'),
    ],
  });
}
