// Prodotti Lidl: tutto quello che c'è sul sito lidl.it, con prezzi, sconti, Lidl Plus e date in negozio.
// I dati li porta ogni 3 ore GitHub (dati/offerte-lidl.json); qui si guardano soltanto.
// Testi e indirizzi vengono da fuori: entrano sempre come testo (h() non interpreta mai HTML).

import { h, icona, scelta, apriFoglio, pallino } from '../dom.js';
import { formatEuro, cent } from '../util.js';
import * as O from '../offerte.js';
import { leggibile, vuoto } from './comuni.js';

const SITO = /^https:\/\/www\.lidl\.it\//;

// ---------- i vostri prodotti e l'abbinamento con quelli Lidl ----------

function nostri(ctx) {
  const volte = new Map();
  for (const s of ctx.dati.scontrini) {
    for (const nome of new Set(s.articoli.map((a) => a.nome))) volte.set(nome, (volte.get(nome) || 0) + 1);
  }
  return [...volte].map(([chiave, n]) => ({ chiave, nome: leggibile(ctx, chiave), volte: n, chi: ctx.dati.regole[chiave] || null }));
}

const memo = new WeakMap();
/** Map(id Lidl -> abbinamento), ricalcolata solo se cambiano i dati Lidl o i vostri prodotti. */
export function abbinamenti(ctx, lidl) {
  const n = nostri(ctx);
  const firma = n.map((x) => `${x.chiave}|${x.nome}|${x.chi}|${x.volte}`).join('\n');
  const m = memo.get(lidl);
  if (m && m.firma === firma) return m.mappa;
  const mappa = O.abbinaNostri(lidl.prodotti, n);
  memo.set(lidl, { firma, mappa });
  return mappa;
}

// ---------- pezzi ----------

const euro = (x) => formatEuro(cent(x));
/** "1 kg = 7,23 €" non va mai a capo nel mezzo; "400 g" nemmeno. */
const unito = (t) => (t ? t.replace(/ = /g, ' = ').replace(/(\d) (?=[^\d\s])/g, '$1 ') : t);

function foto(p, classe, grande = false) {
  const scatola = h('span', { class: classe, 'aria-hidden': 'true' });
  if (p.immagine && SITO.test(p.immagine)) {
    scatola.append(h('img', {
      src: p.immagine, alt: '', loading: grande ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer',
      width: grande ? '400' : '80', height: grande ? '300' : '60',
      onError: (e) => e.target.remove(), // senza rete o immagine sparita: resta il riquadro
    }));
  } else {
    scatola.append(icona('etichetta'));
  }
  return scatola;
}

function testoVostro(ctx, ab) {
  if (!ab) return null;
  const chi = ab.chi ? (ab.chi === 'diviso' ? 'diviso' : ctx.nome(ab.chi)) : null;
  return h('span', { class: 'lidl-vostro' }, pallino(ab.chi),
    h('span', {}, ab.forte ? `Lo comprate${chi ? ` · ${chi}` : ''}` : `Simile a ${ab.nome}`));
}

/** Colonna del prezzo: prezzo in evidenza, prezzo di prima e sconto; Lidl Plus quando c'è. */
function colonnaPrezzo(p) {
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

function voce(ctx, p, ab, ora) {
  const dettagli = [p.confezione, p.unitario].filter(Boolean).map(unito).join(' · ');
  return h('li', { class: 'lidl-voce' },
    h('button', { type: 'button', class: 'lidl-tocca', onClick: () => apriProdotto(ctx, p, ab, ora) },
      foto(p, 'lidl-foto'),
      h('span', { class: 'lidl-testo' },
        p.marca ? h('span', { class: 'lidl-marca' }, p.marca) : null,
        h('span', { class: 'lidl-nome' }, p.nome),
        dettagli ? h('span', { class: 'nota' }, dettagli) : null,
        h('span', { class: `nota lidl-quando${O.stato(p, ora) === 'presto' ? ' presto' : ''}` }, O.quando(p, ora)),
        testoVostro(ctx, ab)),
      colonnaPrezzo(p)));
}

// ---------- dettaglio ----------

export function apriProdotto(ctx, p, ab, ora = new Date()) {
  const righe = [];
  const riga = (etichetta, ...valore) => righe.push(h('dt', {}, etichetta), h('dd', {}, ...valore));
  if (p.prezzo) {
    riga('Prezzo', h('strong', {}, `${p.prezzo.da ? 'da ' : ''}${euro(p.prezzo.euro)}`),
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
  riga('In negozio', O.quando(p, ora));
  riga('Categoria', p.categoria);
  if (p.campagne?.length) riga('Nel volantino', p.campagne.join(', '));
  if (ab) riga(ab.forte ? 'Lo comprate' : 'Simile a', `${ab.nome}${ab.volte ? ` (${ab.volte === 1 ? '1 scontrino' : `${ab.volte} scontrini`})` : ''}`,
    ab.chi ? ` · ${ab.chi === 'diviso' ? 'diviso' : `di solito ${ctx.nome(ab.chi)}`}` : '');

  apriFoglio({
    titolo: p.nome,
    classe: 'foglio-lidl',
    contenuto: () => h('div', { class: 'lidl-dettaglio' },
      foto(p, 'lidl-foto grande', true),
      p.marca ? h('p', { class: 'nota' }, p.marca) : null,
      h('dl', { class: 'dati-tecnici' }, righe),
      p.punti?.length ? h('ul', { class: 'lidl-punti' }, p.punti.map((t) => h('li', {}, t))) : null,
      p.url && SITO.test(p.url)
        ? h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', class: 'bottone secondario' }, icona('esterno'), h('span', {}, 'Apri su lidl.it'))
        : null),
  });
}

// ---------- la pagina ----------

/** Interruttore in cima a Prodotti: i vostri (dagli scontrini) o quelli Lidl. */
export function segmentoProdotti(ctx, modo, quantiVostri) {
  const lidl = ctx.dati.lidl;
  const ora = new Date();
  const quantiLidl = lidl?.prodotti ? lidl.prodotti.filter((p) => O.stato(p, ora) !== 'finito').length : 0;
  return h('div', { class: 'segmento-prodotti' }, scelta({
    opzioni: [
      { valore: 'vostri', testo: `I vostri${quantiVostri ? ` ${quantiVostri}` : ''}` },
      { valore: 'lidl', testo: `Lidl${quantiLidl ? ` ${quantiLidl}` : ''}` },
    ],
    valore: modo, etichetta: 'Quali prodotti',
    onCambia: (v) => ctx.vai(v === 'lidl' ? '#/offerte' : '#/prodotti'),
  }));
}

export function vistaLidl(ctx) {
  const lidl = ctx.dati.lidl;
  if (!lidl?.prodotti?.length) {
    return [vuoto('Le offerte arrivano tra poco', 'GitHub le prende dal sito Lidl ogni 3 ore: riapri la pagina più tardi.')];
  }
  const { ui } = ctx;
  const ora = new Date();
  ui.lidlReparto ??= 'spesa';
  ui.lidlCategoria ??= '';
  ui.lidlCerca ??= '';
  ui.lidlSconti ??= false;

  const vivi = lidl.prodotti.filter((p) => O.stato(p, ora) !== 'finito');
  const perReparto = { spesa: 0, casa: 0 };
  for (const p of vivi) perReparto[p.reparto] = (perReparto[p.reparto] || 0) + 1;
  if (!perReparto[ui.lidlReparto]) ui.lidlReparto = perReparto.spesa ? 'spesa' : 'casa';

  const conteggi = new Map(O.categorie(vivi, ui.lidlReparto, ora).map((c) => [c.nome, c.n]));
  const ordine = [...(lidl.categorie || []).map((c) => c.nome), ...conteggi.keys()];
  const categorie = [...new Set(ordine)].filter((n) => conteggi.has(n));
  if (ui.lidlCategoria && !conteggi.has(ui.lidlCategoria)) ui.lidlCategoria = '';

  const filtri = { reparto: ui.lidlReparto, categoria: ui.lidlCategoria, cerca: ui.lidlCerca, soloSconti: ui.lidlSconti };
  const visibili = O.filtra(vivi, filtri, ora);
  const scontatiNelReparto = O.filtra(vivi, { ...filtri, soloSconti: true }, ora).length;
  const ab = abbinamenti(ctx, lidl);

  const campo = h('input', {
    id: 'cerca-lidl', type: 'search', placeholder: 'Cerca tra i prodotti Lidl', value: ui.lidlCerca, autocomplete: 'off', 'aria-label': 'Cerca tra i prodotti Lidl',
    onInput: (e) => {
      ui.lidlCerca = e.target.value;
      clearTimeout(campo.attesa);
      campo.attesa = setTimeout(() => ctx.ridisegna(), 200);
    },
  });

  const reparti = scelta({
    opzioni: Object.entries(O.REPARTI).filter(([k]) => perReparto[k]).map(([k, nome]) => ({ valore: k, testo: `${nome} ${perReparto[k]}` })),
    valore: ui.lidlReparto, etichetta: 'Reparto',
    onCambia: (v) => { ui.lidlReparto = v; ui.lidlCategoria = ''; ctx.ridisegna(); },
  });

  const sceltaCategoria = h('select', {
    id: 'categoria-lidl', 'aria-label': 'Categoria',
    onChange: (e) => { ui.lidlCategoria = e.target.value; ctx.ridisegna(); },
  },
  h('option', { value: '', selected: !ui.lidlCategoria }, `Tutte le categorie (${[...conteggi.values()].reduce((a, b) => a + b, 0)})`),
  categorie.map((nome) => h('option', { value: nome, selected: nome === ui.lidlCategoria }, `${nome} (${conteggi.get(nome)})`)));

  const soloSconti = h('button', {
    type: 'button', class: `filtro-sconti${ui.lidlSconti ? ' attivo' : ''}`, 'aria-pressed': ui.lidlSconti ? 'true' : 'false',
    onClick: () => { ui.lidlSconti = !ui.lidlSconti; ctx.ridisegna(); },
  }, icona('etichetta'), h('span', {}, `In sconto ${scontatiNelReparto}`));

  // in evidenza: le cose che comprate, adesso o nei prossimi giorni (solo senza ricerca né categoria)
  let perVoi = null;
  if (!ui.lidlCerca.trim() && !ui.lidlCategoria) {
    const vostri = visibili
      .filter((p) => ab.has(p.id) && O.stato(p, ora) !== 'fisso')
      .sort((a, b) => Number(ab.get(b.id).forte) - Number(ab.get(a.id).forte) || O.sconto(b) - O.sconto(a) || a.nome.localeCompare(b.nome, 'it'));
    if (vostri.length) {
      perVoi = h('section', { class: 'sezione lidl-per-voi' },
        h('h2', { class: 'titolo-sezione con-totale' }, h('span', {}, 'Tra le cose che comprate'), h('span', {}, String(vostri.length))),
        h('ul', { class: 'lista scheda lidl' }, vostri.map((p) => voce(ctx, p, ab.get(p.id), ora))));
    }
  }

  const gruppi = O.gruppi(visibili, ora).map((g) => h('section', { class: 'sezione', dataset: { gruppo: g.chiave } },
    h('h2', { class: 'titolo-sezione con-totale' }, h('span', {}, g.titolo), h('span', {}, String(g.prodotti.length))),
    h('ul', { class: 'lista scheda lidl' }, g.prodotti.map((p) => voce(ctx, p, ab.get(p.id), ora)))));

  return [
    h('p', { class: 'nota fuori lidl-fonte' }, `Dal sito lidl.it, aggiornato ${O.quandoAggiornato(lidl.aggiornato, ora)}. Prezzi e date sono quelli del sito; in negozio vale il cartellino.`),
    h('div', { class: 'barra-cerca' }, icona('prodotti'), campo),
    h('div', { class: 'filtri' }, reparti),
    h('div', { class: 'lidl-filtri' }, sceltaCategoria, soloSconti),
    perVoi,
    ...(gruppi.length ? gruppi : [vuoto('Nessun prodotto', 'Prova un\'altra parola o togli un filtro.')]),
  ];
}

// ---------- scheda nel riepilogo ----------

/** Le cose che comprate che al Lidl sono in sconto adesso o nei prossimi giorni. */
export function schedaLidl(ctx) {
  const lidl = ctx.dati.lidl;
  if (!lidl?.prodotti?.length) return null;
  const ora = new Date();
  const ab = abbinamenti(ctx, lidl);
  const vostri = lidl.prodotti
    .filter((p) => ab.get(p.id)?.forte && ['adesso', 'presto'].includes(O.stato(p, ora)) && O.sconto(p) > 0)
    .sort((a, b) => (O.stato(a, ora) === 'adesso' ? 0 : 1) - (O.stato(b, ora) === 'adesso' ? 0 : 1) || O.sconto(b) - O.sconto(a));
  if (!vostri.length) return null;
  const mostrati = vostri.slice(0, 5);
  return h('section', { class: 'scheda lidl-riepilogo', 'aria-label': 'Al Lidl in sconto' },
    h('h2', { class: 'titolo-scheda' }, icona('etichetta'), 'Al Lidl in sconto'),
    h('p', { class: 'nota' }, `Tra le cose che comprate: ${vostri.length === 1 ? '1 prodotto' : `${vostri.length} prodotti`}. Dal sito Lidl, aggiornato ${O.quandoAggiornato(lidl.aggiornato, ora)}.`),
    h('ul', { class: 'lista lidl' }, mostrati.map((p) => voce(ctx, p, ab.get(p.id), ora))),
    h('div', { class: 'azioni fuori' }, h('a', { href: '#/offerte', class: 'bottone secondario' }, 'Tutti i prodotti Lidl')));
}
