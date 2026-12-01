// Prodotti: un elenco solo con tutto. I prodotti del sito Lidl (prezzi, sconti, Lidl Plus, date in negozio)
// e quelli dei vostri scontrini; se un vostro prodotto è anche sul sito Lidl, è una riga sola.
// Su ogni riga la scelta breve (le due iniziali e ½): per i vostri prodotti è la regola di sempre, per gli altri
// vale quando li comprerete. Le iniziali vengono dai nomi (inizialiDi), mai scritte a mano.
// Testi e indirizzi del sito Lidl vengono da fuori: entrano sempre come testo (h() non interpreta mai HTML).

import { h, scelta, apriFoglio, messaggio, icona, bottone } from '../dom.js';
import { nomeLeggibile } from '../modello.js';
import { formatEuro, cent } from '../util.js';
import * as O from '../offerte.js';
import { opzioniChi, vuoto, nostriProdotti, inizialiDi, dettagliAlimentari } from './comuni.js';

const SITO = /^https:\/\/www\.lidl\.it\//;
// foto: dal sito Lidl, oppure (per i vostri prodotti) dal negozio Lidl su Everli
const FOTO_OK = /^https:\/\/(www\.lidl\.it|d2f5fuie6vdmie\.cloudfront\.net)\//;
const euro = (x) => formatEuro(cent(x));
/** "1 kg = 7,23 €" non va mai a capo nel mezzo; "400 g" nemmeno. */
const unito = (t) => (t ? t.replace(/ = /g, ' = ').replace(/(\d) (?=[^\d\s])/g, '$1 ') : t);
/**
 * Dentro ogni data gli spazi non vanno a capo: "gio 3 dic" resta intera ("Da gio 3 dic a dom 6 dic").
 * Si fa qui, al momento del disegno: i testi di offerte.js (giornoBreve) restano quelli di sempre.
 */
const DATA = /\b(lun|mar|mer|gio|ven|sab|dom) (\d{1,2}) (gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)\b/g;
const dateUnite = (t) => (t ? t.replace(DATA, '$1 $2 $3') : t);

/** Le righe dell'elenco (prodotti Lidl e vostri), calcolate dai dati di adesso. */
function righeDi(ctx, ora = new Date()) {
  const { dati } = ctx;
  return O.righeProdotti({ nostri: nostriProdotti(ctx), regole: dati.regole, regoleLidl: dati.regoleLidl || {}, lidl: dati.lidl, storico: dati.lidlStorico || [] }, ora);
}

/** La foto di un vostro prodotto presa dal negozio Lidl su Everli, se c'è e non l'avete tolta. */
function fotoEverli(ctx, n) {
  if (!n || ctx.dati.catalogo[n.chiave]?.fotoNo) return null;
  const f = ctx.dati.foto?.[n.chiave];
  return f && FOTO_OK.test(f.url || '') ? f : null;
}

/** La foto di una riga: quella del sito Lidl se c'è, altrimenti quella da Everli del vostro prodotto. */
function fotoDi(ctx, r) {
  return r.lidl?.immagine || fotoEverli(ctx, r.nostro)?.url || null;
}

/** Salva di chi è: la regola dello scontrino, oppure la scelta sul prodotto Lidl non ancora comprato. */
function salvaChi(ctx, r, chi) {
  if (r.legame.tipo === 'regola') return ctx.modifica('regola', { nome: r.legame.nome, chi });
  return ctx.modifica('regolaLidl', { id: r.legame.id, nome: r.legame.nome, marca: r.legame.marca, chi });
}

const nomeRiga = (r) => (r.lidl ? r.lidl.nome : r.nostro.nome);

// ---------- pezzi della riga ----------

// Le foto (circa 115 KB l'una) si scaricano solo quando stanno per comparire sullo schermo.
// Con loading="lazy" Safari le scarica quasi tutte subito: qui decide un IntersectionObserver, uguale per tutti.
let osservatore = null;
function osservaFoto() {
  osservatore?.disconnect(); // le righe di prima non ci sono più: niente riferimenti appesi
  osservatore = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((voci) => {
      for (const v of voci) {
        if (!v.isIntersecting) continue;
        v.target.src = v.target.dataset.src;
        osservatore.unobserve(v.target);
      }
    }, { rootMargin: '600px 0px' })
    : null;
}

export function foto(url, classe, grande = false, segnaposto = 'etichetta') {
  const valida = url && FOTO_OK.test(url);
  const scatola = h('span', { class: `${classe}${valida ? '' : ' vuota'}`, 'aria-hidden': 'true' });
  if (valida) {
    const rinvio = !grande && osservatore;
    const img = h('img', {
      src: rinvio ? null : url, 'data-src': rinvio ? url : null,
      alt: '', loading: grande ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer',
      width: grande ? '400' : '80', height: grande ? '300' : '60',
      onError: (e) => e.target.remove(), // senza rete o immagine sparita: resta il riquadro
    });
    if (rinvio) osservatore.observe(img);
    scatola.append(img);
  } else {
    scatola.append(icona(segnaposto));
  }
  return scatola;
}

/**
 * Colonna del prezzo: prezzo in evidenza, prezzo di prima e sconto; Lidl Plus quando c'è.
 * Nelle righe lo sconto si appoggia sull'angolo della foto (lo fa il CSS); nel foglio resta accanto al prezzo di prima.
 */
export function colonnaPrezzo(p) {
  if (p.fuori) {
    // visto sul sito nelle settimane passate: il prezzo di riferimento, smorzato
    const x = O.prezzoPassato(p);
    return h('span', { class: 'lidl-prezzo passato' },
      x ? h('span', { class: 'lidl-euro' }, euro(x.euro)) : null,
      h('span', { class: 'lidl-con-plus' }, x ? (x.normale ? 'prezzo normale' : 'ultimo prezzo') : 'prezzo in negozio'));
  }
  const pr = O.prezzoPrincipale(p);
  const soloPlus = !p.prezzo && p.lidlPlus;
  if (!pr) return h('span', { class: 'lidl-prezzo' }, h('span', { class: 'lidl-senza' }, 'Prezzo in negozio'));
  return h('span', { class: 'lidl-prezzo' },
    soloPlus ? h('span', { class: 'lidl-plus' }, 'Lidl Plus') : null,
    h('span', { class: 'lidl-euro' }, `${pr.da ? 'da ' : ''}${euro(pr.euro)}`),
    pr.prima ? h('span', { class: 'lidl-prima' },
      h('span', { class: 'nascosto' }, pr.consigliato ? 'prezzo consigliato ' : 'prima '), h('s', {}, euro(pr.prima)),
      pr.sconto ? h('span', { class: 'lidl-sconto' }, `−${pr.sconto}%`) : null) : null,
    p.prezzo && p.lidlPlus ? h('span', { class: 'lidl-con-plus' }, `Lidl Plus ${euro(p.lidlPlus.euro)}`) : null);
}

const volte = (n) => (n.volte === 1 ? '1 volta' : `${n.volte} volte`);

// le righe riusate tra un disegno e l'altro usano sempre il contesto e l'ora di adesso
let ctxAttuale = null;
const attuale = (ctx) => ctxAttuale || ctx;

/**
 * Una riga dell'elenco, in due fasce: sopra foto, nome, dettagli (marca · confezione · prezzo al kg) e prezzo;
 * sotto, a sinistra quando è in negozio e se lo comprate, a destra la scelta breve, sempre nella stessa colonna.
 * La scelta sta sopra al pulsante della riga (fratelli, non annidati): un tocco su una sola delle due.
 */
function rigaProdotto(ctx, r, ora) {
  const p = r.lidl, n = r.nostro;
  const dettagli = p ? [p.marca, p.confezione, p.unitario].filter(Boolean).map(unito).join(' · ') : '';
  // un vostro prodotto che sul sito non c'è: quante volte e quanto, qui sotto (non c'è un prezzo del sito)
  const comprate = n ? (p ? `Lo comprate · ${volte(n)}` : `Lo comprate · ${volte(n)} · ${formatEuro(n.cents)}`) : null;
  const apri = h('button', { type: 'button', class: 'riga-apri', onClick: () => apriRiga(attuale(ctx), r, new Date()) },
    foto(fotoDi(ctx, r), 'lidl-foto', false, p ? 'etichetta' : 'tipica'),
    h('span', { class: 'lidl-testo' },
      h('span', { class: 'lidl-nome' }, nomeRiga(r)),
      dettagli ? h('span', { class: 'nota' }, dettagli) : null),
    p ? colonnaPrezzo(p) : null,
    h('span', { class: 'lidl-info' },
      p ? h('span', { class: `lidl-quando${O.stato(p, ora) === 'presto' ? ' presto' : ''}` }, dateUnite(O.quando(p, ora))) : null,
      comprate ? h('span', { class: 'lidl-vostro' }, comprate) : null,
      !n && r.simile ? h('span', {}, `Simile a ${r.simile.nome}`) : null,
      r.nuovo ? h('span', {}, h('span', { class: 'etichetta-nuovo' }, 'da assegnare')) : null));
  const sceltaChi = scelta({
    opzioni: opzioniChi(ctx, { brevi: true }), valore: r.chi, etichetta: `Di chi è ${nomeRiga(r)}`, piccola: true,
    onCambia: (chi) => salvaChi(attuale(ctx), r, chi),
  });
  // un vostro prodotto nuovo, ancora senza scelta: tratteggio color attenzione
  if (r.nuovo) sceltaChi.classList.add('da-scegliere');
  return h('li', { class: `riga-prodotto${r.nuovo ? ' nuovo' : ''}`, dataset: { chiave: r.chiave } }, apri, sceltaChi);
}

// ---------- dettaglio ----------

export function apriRiga(ctx, r, ora = new Date()) {
  if (!r.lidl) { modificaProdotto(ctx, r); return; }
  const p = r.lidl, n = r.nostro;
  const passato = O.stato(p, ora) === 'passato';
  const quando = dateUnite(O.quando(p, ora));
  const righe = [];
  const riga = (etichetta, ...valore) => righe.push(h('dt', {}, etichetta), h('dd', {}, ...valore));
  if (passato) riga('Sul sito Lidl', dateUnite(`${O.quando(p, ora).replace(/^Sul sito /, '')}${p.dal && p.al ? ` (in negozio dal ${O.giornoBreve(p.dal)} al ${O.giornoBreve(p.al)})` : ''}`));
  if (p.prezzo) {
    riga(passato ? 'Prezzo allora' : 'Prezzo', h('strong', {}, `${p.prezzo.da ? 'da ' : ''}${euro(p.prezzo.euro)}`),
      p.prezzo.prima ? ` · ${p.prezzo.consigliato ? 'consigliato' : 'prima'} ${euro(p.prezzo.prima)}` : '',
      p.prezzo.sconto ? ` · −${p.prezzo.sconto}%` : '');
  }
  if (p.lidlPlus) {
    riga('Con Lidl Plus', h('strong', {}, euro(p.lidlPlus.euro)),
      p.lidlPlus.prima ? ` · senza app ${euro(p.lidlPlus.prima)}` : '',
      p.lidlPlus.sconto ? ` · −${p.lidlPlus.sconto}%` : '');
  }
  if (!p.prezzo && !p.lidlPlus) riga('Prezzo', 'non indicato sul sito: lo trovi in negozio');
  if (p.confezione) riga('Confezione', unito(p.confezione));
  if (p.unitario) riga('Prezzo al kg/l', unito(p.unitario));
  if (!passato) riga('In negozio', quando);
  riga('Categoria', r.categoria);
  if (p.campagne?.length) riga('Nel volantino', p.campagne.join(', '));
  if (n) riga('Lo comprate', `${n.nome} (${volte(n)}, ${formatEuro(n.cents)})`);
  else if (r.simile) riga('Simile a', `${r.simile.nome}, che comprate (${volte(r.simile)})`);

  apriFoglio({
    titolo: p.nome,
    classe: 'foglio-lidl',
    // in alto la foto con accanto marca, prezzo e quando; poi di chi è, i dati, i punti e le azioni
    contenuto: (chiudi) => h('div', { class: 'lidl-dettaglio' },
      h('div', { class: 'lidl-testa' },
        foto(fotoDi(ctx, r), 'lidl-foto grande', true),
        h('div', { class: 'lidl-testo' },
          p.marca ? h('span', { class: 'lidl-marca' }, p.marca) : null,
          colonnaPrezzo(p),
          h('span', { class: 'nota' }, quando))),
      passato ? h('p', { class: 'nota' }, 'Adesso non è sul sito Lidl: prezzo e date sono quelli dell\'ultima volta. In negozio vale il cartellino.') : null,
      h('div', { class: 'scelte-foglio' },
        h('h3', {}, 'Di chi è'),
        scelta({ opzioni: opzioniChi(ctx), valore: r.chi, etichetta: 'Di chi è', onCambia: (chi) => { salvaChi(ctx, r, chi); chiudi(); } }),
        r.legame.tipo === 'lidl'
          ? h('p', { class: 'nota' }, 'Non l\'avete ancora comprato: quando sarà in uno scontrino, la riga sarà già assegnata.')
          : null,
        r.legame.tipo === 'lidl' && r.chi ? h('div', { class: 'azioni fuori' }, bottone('Togli la scelta', () => { salvaChi(ctx, r, null); chiudi(); }, { tipo: 'testo' })) : null),
      h('dl', { class: 'dati-tecnici' }, righe),
      p.punti?.length ? h('ul', { class: 'lidl-punti' }, p.punti.map((t) => h('li', {}, t))) : null,
      // valori nutrizionali, allergeni e ingredienti: del vostro prodotto se l'avete comprato, altrimenti di quello del sito
      dettagliAlimentari(ctx, { chiave: n?.chiave, id: p.id }),
      h('div', { class: 'azioni fuori' },
        p.url && SITO.test(p.url)
          ? h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', class: 'bottone secondario' }, icona('esterno'), h('span', {}, 'Apri su lidl.it'))
          : null,
        n ? bottone('Nome e categoria', () => modificaProdotto(ctx, r), { tipo: 'secondario', icona: 'matita' }) : null)),
  });
}

/** Il vostro prodotto (dagli scontrini): di chi è, nome leggibile, categoria. */
function modificaProdotto(ctx, r) {
  const n = r.nostro;
  const categorie = [...new Set([...O.ORDINE_CATEGORIE, ...ctx.dati.categorie, n.categoria])];
  const f = r.lidl ? null : fotoEverli(ctx, n);
  apriFoglio({
    titolo: n.nome,
    contenuto: (chiudi) => {
      const nome = h('input', { id: 'prodotto-nome', type: 'text', value: n.nome, autocomplete: 'off' });
      const pezzoFoto = f ? h('div', { class: 'foto-everli' },
        foto(f.url, 'lidl-foto grande', true),
        h('p', { class: 'nota' }, `Foto: ${f.nome}, dal vostro negozio Lidl su Everli.`),
        h('div', { class: 'azioni fuori' }, bottone('Foto sbagliata? Toglila', () => {
          ctx.modifica('prodotto', { nome: n.chiave, info: { fotoNo: true } });
          chiudi();
          messaggio('Foto tolta', 'ok');
        }, { tipo: 'testo' }))) : null;
      const categoria = h('select', { id: 'prodotto-categoria' }, categorie.map((c) => h('option', { value: c, selected: c === n.categoria }, c)));
      return h('form', {
        class: 'modulo',
        onSubmit: (e) => {
          e.preventDefault();
          const info = { nome: nome.value.trim() || nomeLeggibile(n.chiave), categoria: categoria.value };
          ctx.modifica('prodotto', { nome: n.chiave, info });
          chiudi();
          messaggio('Prodotto aggiornato', 'ok');
        },
      },
      pezzoFoto,
      h('p', { class: 'nota' }, `Sullo scontrino: ${n.chiave} · ${volte(n)} · ${formatEuro(n.cents)}`),
      h('div', { class: 'scelte-foglio' },
        h('h3', {}, 'Di chi è'),
        scelta({ opzioni: opzioniChi(ctx), valore: ctx.dati.regole[n.chiave] || null, etichetta: 'Di chi è', onCambia: (chi) => { ctx.modifica('regola', { nome: n.chiave, chi }); chiudi(); } })),
      // senza prodotto del sito questo è l'unico foglio del prodotto: qui i dettagli alimentari (con il sito, stanno nel suo foglio)
      r.lidl ? null : dettagliAlimentari(ctx, { chiave: n.chiave }),
      h('label', { for: 'prodotto-nome' }, 'Nome'), nome,
      h('label', { for: 'prodotto-categoria' }, 'Categoria'), categoria,
      h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Salva')));
    },
  });
}

// ---------- righe riusate ----------

// Con più di 600 righe, ridisegnarle tutte a ogni tocco sulla scelta sarebbe lento sul telefono:
// una riga che non è cambiata (stessa firma) si riusa così com'è, con la sua foto già scaricata.
const righeFatte = new Map(); // chiave -> { firma, el }

function firmaRiga(ctx, r, ora) {
  const p = r.lidl, n = r.nostro;
  return JSON.stringify([
    r.chi, r.nuovo, r.categoria, r.simile?.nome, r.legame, fotoDi(ctx, r),
    p && [p.id, p.nome, p.marca, p.prezzo, p.lidlPlus, p.confezione, p.unitario, p.immagine, O.quando(p, ora), O.stato(p, ora)],
    n && [n.chiave, n.nome, n.volte, n.cents],
    ctx.nome('lui'), ctx.nome('lei'),
  ]);
}

function rigaRiusata(ctx, r, ora) {
  const firma = firmaRiga(ctx, r, ora);
  const fatta = righeFatte.get(r.chiave);
  if (fatta && fatta.firma === firma) {
    // le foto non ancora scaricate passano al nuovo osservatore
    if (osservatore) for (const img of fatta.el.querySelectorAll('img[data-src]:not([src])')) osservatore.observe(img);
    return fatta.el;
  }
  const el = rigaProdotto(ctx, r, ora);
  righeFatte.set(r.chiave, { firma, el });
  return el;
}

// ---------- la pagina ----------

/** "Tutti 632": il numero in grigio, a parte. */
const conNumero = (testo, n) => [`${testo} `, h('span', { class: 'conta' }, String(n))];

export function vistaProdotti(ctx) {
  const { ui, dati } = ctx;
  const ora = new Date();
  ctxAttuale = ctx;
  osservaFoto();
  const righe = righeDi(ctx, ora);
  if (!righe.length) return h('div', { class: 'vista' }, vuoto('Ancora nessun prodotto', 'I prodotti compaiono quando aggiungi uno scontrino.', null, 'prodotti'));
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

  const filtrate = O.filtraRighe(righe, { filtro: ui.prodottiFiltro, categoria: ui.prodottiCategoria, cerca: ui.prodottiCerca, soloSconti: ui.prodottiSconti });
  const sezioni = O.sezioniPerCategoria(filtrate, ora);
  const ini = inizialiDi(ctx);

  // la ricerca: la lente, il campo e (solo se c'è testo) "Cancella la ricerca", che rimette il fuoco nel campo
  const cancella = h('button', {
    type: 'button', class: 'bottone-icona', 'aria-label': 'Cancella la ricerca', hidden: !ui.prodottiCerca,
    onClick: () => {
      clearTimeout(campo.attesa);
      ui.prodottiCerca = '';
      ctx.ridisegna();
      document.getElementById('cerca-prodotti')?.focus();
    },
  }, icona('chiudi'));
  const campo = h('input', {
    id: 'cerca-prodotti', type: 'search', placeholder: 'Cerca un prodotto', value: ui.prodottiCerca, autocomplete: 'off', 'aria-label': 'Cerca un prodotto',
    onInput: (e) => {
      ui.prodottiCerca = e.target.value;
      cancella.hidden = !e.target.value;
      clearTimeout(campo.attesa);
      campo.attesa = setTimeout(() => ctx.ridisegna(), 200);
    },
  });

  const sceltaCategoria = h('select', {
    id: 'categoria-prodotti', 'aria-label': 'Categoria',
    onChange: (e) => { ui.prodottiCategoria = e.target.value; ctx.ridisegna(); },
  },
  h('option', { value: '', selected: !ui.prodottiCategoria }, 'Tutte le categorie'),
  categorie.map((c) => h('option', { value: c, selected: c === ui.prodottiCategoria }, `${c} (${perCategoria.get(c)})`)));

  // "In sconto" si somma agli altri filtri: un interruttore in testa alla riga dei filtri
  const soloSconti = conta.sconti ? h('button', {
    type: 'button', class: `filtro-sconti${ui.prodottiSconti ? ' attivo' : ''}`, 'aria-pressed': ui.prodottiSconti ? 'true' : 'false',
    onClick: () => { ui.prodottiSconti = !ui.prodottiSconti; ctx.ridisegna(); },
  }, icona('percento'), h('span', {}, 'In sconto ', h('span', { class: 'conta' }, String(conta.sconti)))) : null;

  const filtri = scelta({
    opzioni: [
      { valore: 'tutti', testo: conNumero('Tutti', conta.tutti) },
      ...(conta.nessuno ? [{ valore: 'nessuno', testo: conNumero('Da assegnare', conta.nessuno), classe: 'chi-nessuno' }] : []),
      { valore: 'comprati', testo: conNumero('Comprati', conta.comprati) },
      { valore: 'lui', testo: conNumero(ctx.nome('lui'), conta.lui), pallino: 'lui', classe: 'chi-lui' },
      { valore: 'diviso', testo: conNumero('Diviso', conta.diviso), pallino: 'diviso', classe: 'chi-diviso' },
      { valore: 'lei', testo: conNumero(ctx.nome('lei'), conta.lei), pallino: 'lei', classe: 'chi-lei' },
    ],
    valore: ui.prodottiFiltro, etichetta: 'Mostra',
    onCambia: (v) => { ui.prodottiFiltro = v; ctx.ridisegna(); },
  });

  // da dove vengono i prodotti: una riga che si apre (resta aperta se la si apre)
  const fonte = dati.lidl?.aggiornato ? h('details', {
    class: 'lidl-fonte', open: Boolean(ui.prodottiFonte),
    onToggle: (e) => { ui.prodottiFonte = e.currentTarget.open; },
  },
  h('summary', {}, icona('info'), h('span', {}, `Da lidl.it, aggiornato ${dateUnite(O.quandoAggiornato(dati.lidl.aggiornato, ora))}`)),
  h('p', {}, `Le offerte di questi giorni, una parte dell'assortimento fisso e la spesa vista sul sito nelle settimane passate, non tutto il negozio. I vostri prodotti ci sono sempre. ${ini.lui}, ½ o ${ini.lei} valgono anche per quello che non avete ancora comprato.`)) : null;

  // tutte le righe, sezione per sezione; quelle non cambiate si riusano
  const viste = new Set(righe.map((r) => r.chiave));
  for (const chiave of righeFatte.keys()) if (!viste.has(chiave)) righeFatte.delete(chiave);
  const sezione = (s) => h('section', { class: 'sezione sezione-prodotti', dataset: { categoria: s.categoria } },
    h('h2', { class: 'titolo-sezione con-totale' }, h('span', {}, s.categoria), h('span', {}, String(s.righe.length))),
    h('ul', { class: 'lista scheda prodotti-tutti' }, s.righe.map((r) => rigaRiusata(ctx, r, ora))));

  const nuovi = conta.nessuno && !['lui', 'lei', 'diviso'].includes(ui.prodottiFiltro);
  return h('div', { class: 'vista' },
    h('div', { class: 'barra-cerca' }, icona('cerca'), campo, cancella),
    sceltaCategoria,
    h('div', { class: 'filtri' }, soloSconti, filtri),
    fonte,
    nuovi ? h('p', { class: 'nota fuori' }, `${conta.nessuno === 1 ? 'Un prodotto da assegnare' : `${conta.nessuno} prodotti da assegnare`}: tocca ${ini.lui}, ½ o ${ini.lei}. Vale per tutti gli scontrini.`) : null,
    ...(sezioni.length ? sezioni.map(sezione) : [vuoto('Nessun prodotto', ui.prodottiCerca.trim() && dati.lidl
      ? 'Non l\'avete mai comprato e non è ancora passato dal sito Lidl, che pubblica solo le offerte di questi giorni e una parte dell\'assortimento fisso. La spesa che compare sul sito poi resta qui.'
      : 'Prova un\'altra parola o togli un filtro.', null, 'cerca')]));
}
