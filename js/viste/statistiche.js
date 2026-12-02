// Statistiche: quanto spendete e come (per curiosità). Un periodo solo, in cima, vale per tutta la pagina.
// Prima il numero (tutti e due), poi di chi è, la parte di ciascuno, mese per mese, per reparto; in fondo la spesa
// tipica di ciascuno (la richiesta da cui è nata l'app). Ogni prodotto apre il suo foglio, con i valori nutrizionali.

import { h, segmenti, disco } from '../dom.js';
import { calcola, spesaTipica, mesiPresenti } from '../modello.js';
import { barraParti, legenda, barreOrizzontali, colonneMesi } from '../grafici.js';
import { formatEuro, formatQuantita, formatMese, formatMeseBreve } from '../util.js';
import { selettorePeriodo, opzioniChi, nomePeriodo, vuoto, inizialiDi } from './comuni.js';
import { apriProdotto, rigaDelProdotto } from './prodotti.js';

export function vistaStatistiche(ctx) {
  const { dati, ui } = ctx;
  if (!dati.scontrini.length) return h('div', {}, vuoto('Ancora niente da contare', 'Le statistiche arrivano con il primo scontrino.', null, 'statistiche'));
  if (ui.periodo !== 'tutto' && !dati.scontrini.some((s) => s.data.startsWith(ui.periodo))) ui.periodo = 'tutto';
  const filtro = ui.periodo === 'tutto' ? {} : { mese: ui.periodo };
  const c = calcola(dati, filtro);
  return h('div', { class: 'contenuto-statistiche' },
    selettorePeriodo(ctx),
    schedaSpesa(ctx, c),
    ui.periodo === 'tutto' ? mesePerMese(ctx) : null,
    perReparto(ctx, c),
    spesaTipicaDi(ctx, c));
}

// ---------- quanto, di chi, la parte di ciascuno ----------

function confrontoMese(ctx, c) {
  if (ctx.ui.periodo === 'tutto') return null;
  const mesi = mesiPresenti(ctx.dati.scontrini).sort();
  const i = mesi.indexOf(ctx.ui.periodo);
  if (i <= 0) return null;
  const prima = calcola(ctx.dati, { mese: mesi[i - 1] }).tot.totale;
  const diff = c.tot.totale - prima;
  if (Math.abs(diff) < 1) return `Come a ${formatMese(mesi[i - 1]).toLowerCase().replace(/ \d{4}$/, '')}.`;
  return `${formatEuro(Math.abs(diff))} ${diff > 0 ? 'più' : 'meno'} di ${formatMese(mesi[i - 1]).toLowerCase().replace(/ \d{4}$/, '')}.`;
}

function schedaSpesa(ctx, c) {
  const { tot } = c;
  const media = c.spese ? tot.totale / c.spese : 0;
  const base = tot.parte.lui + tot.parte.lei;
  const ini = inizialiDi(ctx);
  const voce = (chi) => {
    const pct = base ? Math.round((100 * tot.parte[chi]) / base) : null;
    return h('div', { class: 'ciascuno-voce' },
      h('p', { class: 'ciascuno-nome' }, disco(chi, ini[chi], 'piccolo'), ctx.nome(chi)),
      h('p', { class: 'ciascuno-cifra' }, formatEuro(tot.parte[chi])),
      pct == null ? null : h('p', { class: 'nota-piccola' }, c.spese > 1 ? `${pct}% · ${formatEuro(tot.parte[chi] / c.spese)} a spesa` : `${pct}% della spesa`));
  };
  return h('section', { class: 'scheda', 'aria-labelledby': 't-spesa' },
    h('h2', { class: 'sezione-titolo', id: 't-spesa' }, h('span', {}, `Spesa ${nomePeriodo(ctx)}`), h('span', { class: 'conta' }, 'tutti e due')),
    h('p', { class: 'cifra-grande' }, formatEuro(tot.totale)),
    h('p', { class: 'nota' }, `${c.spese === 1 ? '1 spesa' : `${c.spese} spese`}${c.spese > 1 ? ` · in media ${formatEuro(media)} a spesa` : ''}`, confrontoMese(ctx, c) ? [h('br'), confrontoMese(ctx, c)] : null),
    barraParti([
      { chi: 'lui', cents: tot.proprio.lui, nome: `Solo di ${ctx.nome('lui')}` },
      { chi: 'diviso', cents: tot.diviso, nome: 'Diviso' },
      { chi: 'lei', cents: tot.proprio.lei, nome: `Solo di ${ctx.nome('lei')}` },
      { chi: 'nessuno', cents: tot.nessuno, nome: 'Da assegnare' },
    ], { alta: true, descrizione: 'Di chi è la spesa' }),
    legenda([
      { chi: 'lui', nome: `Solo di ${ctx.nome('lui')}`, valore: formatEuro(tot.proprio.lui) },
      { chi: 'diviso', nome: 'Diviso', valore: formatEuro(tot.diviso), nota: tot.diviso ? `${formatEuro(tot.diviso / 2)} a testa` : null },
      { chi: 'lei', nome: `Solo di ${ctx.nome('lei')}`, valore: formatEuro(tot.proprio.lei) },
      ...(tot.nessuno ? [{ chi: 'nessuno', nome: 'Da assegnare', valore: formatEuro(tot.nessuno) }] : []),
    ]),
    h('div', { class: 'trattini', 'aria-hidden': 'true' }),
    h('h3', { class: 'sezione-titolo' }, 'La parte di ciascuno'),
    h('div', { class: 'ciascuno' }, voce('lui'), voce('lei')),
    h('p', { class: 'nota-piccola' }, 'La parte di ciascuno è quello che è solo suo più metà del diviso.'));
}

function mesePerMese(ctx) {
  const c = calcola(ctx.dati, {});
  if (c.perMese.length < 2) return null;
  const mesi = c.perMese.slice(-6).map((m) => ({
    etichetta: formatMeseBreve(m.mese),
    aria: formatMese(m.mese),
    totale: m.totale,
    parti: [
      { chi: 'lui', cents: m.proprio.lui, nome: `Solo di ${ctx.nome('lui')}` },
      { chi: 'diviso', cents: m.diviso, nome: 'Diviso' },
      { chi: 'lei', cents: m.proprio.lei, nome: `Solo di ${ctx.nome('lei')}` },
      { chi: 'nessuno', cents: m.nessuno, nome: 'Da assegnare' },
    ],
  }));
  return h('section', { class: 'scheda', 'aria-labelledby': 't-mesi' },
    h('h2', { class: 'sezione-titolo', id: 't-mesi' }, h('span', {}, 'Mese per mese'), h('span', { class: 'conta' }, 'tutti e due')),
    colonneMesi(mesi, { descrizione: 'La spesa di ogni mese, divisa per persona' }),
    legenda([
      { chi: 'lui', nome: `Solo di ${ctx.nome('lui')}` },
      { chi: 'diviso', nome: 'Diviso' },
      { chi: 'lei', nome: `Solo di ${ctx.nome('lei')}` },
    ]));
}

function perReparto(ctx, c) {
  const righe = c.perCategoria.slice(0, 10).map((x) => ({
    etichetta: x.categoria,
    totale: x.totale,
    parti: [
      { chi: 'lui', cents: x.lui, nome: ctx.nome('lui') },
      { chi: 'diviso', cents: x.diviso, nome: 'Diviso' },
      { chi: 'lei', cents: x.lei, nome: ctx.nome('lei') },
      { chi: 'nessuno', cents: x.nessuno, nome: 'Da assegnare' },
    ],
  }));
  return h('section', { class: 'scheda', 'aria-labelledby': 't-reparti' },
    h('h2', { class: 'sezione-titolo', id: 't-reparti' }, h('span', {}, 'Per reparto'), h('span', { class: 'conta' }, 'tutti e due')),
    barreOrizzontali(righe, { descrizione: 'La spesa per reparto' }),
    legenda([
      { chi: 'lui', nome: ctx.nome('lui') },
      { chi: 'diviso', nome: 'Diviso' },
      { chi: 'lei', nome: ctx.nome('lei') },
    ]));
}

// ---------- la spesa tipica di ciascuno ----------

function spesaTipicaDi(ctx, c) {
  const { ui } = ctx;
  ui.tipicaChi ??= 'lui';
  const chi = ui.tipicaChi;
  const t = spesaTipica(c, chi);
  const nome = chi === 'diviso' ? 'In comune' : ctx.nome(chi);
  const n = c.spese;
  const apri = (r) => apriProdotto(ctx, rigaDelProdotto(ctx, r.nome));
  const rigaProdotto = (r) => h('li', {},
    h('button', { type: 'button', class: 'riga-tipica', onClick: () => apri(r) },
      h('span', { class: 'tipica-nome' }, h('b', {}, r.leggibile), h('span', { class: 'nota-piccola' }, r.categoria || '')),
      h('span', { class: 'tipica-numeri' },
        h('b', {}, n > 1 ? `${r.volte} ${r.volte === 1 ? 'volta' : 'volte'} su ${n}` : formatQuantita(r.quantita, r.unita)),
        h('span', { class: 'nota-piccola' }, r.volte > 1 ? `${formatEuro(r.mediaVolta)} a volta` : formatEuro(r.cents)))));
  const piuCari = [...t.righe].sort((a, b) => b.cents - a.cents).slice(0, 8).map((r) => ({
    etichetta: r.leggibile,
    totale: r.cents,
    parti: [{ chi, cents: r.cents, nome: r.leggibile }],
    nota: `${r.volte === 1 ? '1 volta' : `${r.volte} volte`} · ${formatQuantita(r.quantita, r.unita)}`,
  }));
  return h('section', { class: 'sezione', 'aria-labelledby': 't-tipica' },
    h('h2', { class: 'sezione-titolo', id: 't-tipica' }, h('span', {}, 'La spesa tipica'), h('span', { class: 'conta' }, nomePeriodo(ctx))),
    segmenti({ opzioni: opzioniChi(ctx), valore: chi, etichetta: 'Di chi', persone: true, onCambia: (v) => { ui.tipicaChi = v; ctx.ridisegna(); } }),
    !t.righe.length ? vuoto('Niente in questo periodo', chi === 'diviso' ? 'Nessun prodotto diviso.' : `Nessun prodotto di ${nome}.`, null, 'borsa') : [
      h('div', { class: 'scheda' },
        h('p', { class: 'nota' }, `${nome} ${nomePeriodo(ctx)}`),
        h('p', { class: 'cifra-media' }, formatEuro(t.totale)),
        h('p', { class: 'nota' }, n > 1 ? `In media ${formatEuro(t.totale / n)} a spesa, su ${n} spese.` : 'In una spesa.',
          chi !== 'diviso' ? ` Con metà del diviso, la sua parte è ${formatEuro(c.tot.parte[chi])}.` : ` ${formatEuro(t.totale / 2)} a testa.`)),
      t.abituali.length ? h('div', { class: 'sezione' },
        h('h3', { class: 'sezione-titolo' }, 'Compra quasi sempre'),
        h('ul', { class: 'elenco tipica' }, t.abituali.map(rigaProdotto)),
        h('p', { class: 'nota-piccola' }, 'I prodotti presi in almeno metà delle spese. Toccane uno per i valori nutrizionali.')) : null,
      h('div', { class: 'sezione' },
        h('h3', { class: 'sezione-titolo' }, 'Dove vanno i soldi'),
        h('div', { class: 'scheda' }, barreOrizzontali(piuCari, { descrizione: `I prodotti di ${nome} che costano di più` }))),
      h('details', { class: 'piega scheda' },
        h('summary', {}, h('span', {}, `Tutti i prodotti (${t.righe.length})`)),
        h('ul', { class: 'elenco tipica nudo' }, t.righe.map(rigaProdotto))),
    ]);
}
