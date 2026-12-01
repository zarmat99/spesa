// La spesa tipica di ciascuno: cosa compra quasi sempre, dove vanno i soldi.

import { h, scelta, sezione } from '../dom.js';
import { calcola, spesaTipica } from '../modello.js';
import { barreOrizzontali } from '../grafici.js';
import { formatEuro, formatQuantita } from '../util.js';
import { selettorePeriodo, opzioniChi, nomePeriodo, vuoto } from './comuni.js';

export function vistaTipica(ctx) {
  const { dati, ui } = ctx;
  if (!dati.scontrini.length) return h('div', { class: 'vista' }, vuoto('Ancora nessuno scontrino', 'La spesa tipica si vede dopo qualche scontrino.', null, 'tipica'));
  const filtro = ui.periodo === 'tutto' ? {} : { mese: ui.periodo };
  const conti = calcola(dati, filtro);
  const chi = ui.tipicaChi;
  const t = spesaTipica(conti, chi);
  const nome = ctx.nome(chi);
  const n = conti.spese;

  const intestazione = h('div', { class: 'scelta-persona' }, scelta({
    opzioni: opzioniChi(ctx), valore: chi, etichetta: 'Di chi',
    onCambia: (v) => { ui.tipicaChi = v; ctx.ridisegna(); },
  }));

  if (!t.righe.length) {
    return h('div', { class: 'vista' }, intestazione, selettorePeriodo(ctx), vuoto('Niente in questo periodo', chi === 'diviso' ? 'Nessun prodotto diviso.' : `Nessun prodotto di ${nome}.`, null, 'tipica'));
  }

  const frase = chi === 'diviso' ? 'In comune' : nome;
  const rigaProdotto = (r) => h('li', { class: 'prodotto-tipico' },
    h('div', { class: 'prodotto-nome' }, h('span', {}, r.leggibile), h('span', { class: 'nota' }, r.categoria || '')),
    h('div', { class: 'prodotto-numeri' },
      h('span', {}, n > 1 ? `${r.volte} ${r.volte === 1 ? 'volta' : 'volte'} su ${n}` : formatQuantita(r.quantita, r.unita)),
      h('span', { class: 'nota' }, r.volte > 1 ? `${formatEuro(r.mediaVolta)} a volta` : formatEuro(r.cents))));

  const abituali = t.abituali.length
    ? sezione('Compra quasi sempre', h('ul', { class: 'lista scheda' }, t.abituali.map(rigaProdotto)),
      h('p', { class: 'nota fuori' }, 'I prodotti presi in almeno metà delle spese.'))
    : null;

  const piuCari = [...t.righe].sort((a, b) => b.cents - a.cents).slice(0, 8).map((r) => ({
    etichetta: r.leggibile,
    totale: r.cents,
    parti: [{ chi, cents: r.cents, nome: r.leggibile }],
    nota: `${r.volte === 1 ? '1 volta' : `${r.volte} volte`} · ${formatQuantita(r.quantita, r.unita)}`,
  }));

  const categorie = t.perCategoria.map((x) => ({ etichetta: x.categoria, totale: x.cents, parti: [{ chi, cents: x.cents, nome: x.categoria }] }));

  // una piega con la sua freccia (disegnata dal CSS); il numero in grigio
  const tutti = h('details', { class: 'scheda tutti' },
    h('summary', {}, h('span', {}, 'Tutti i prodotti ', h('span', { class: 'conta' }, `(${t.righe.length})`))),
    h('ul', { class: 'lista' }, t.righe.map(rigaProdotto)));

  return h('div', { class: 'vista' },
    intestazione,
    selettorePeriodo(ctx),
    h('section', { class: 'scheda' },
      h('p', { class: 'etichetta' }, `${frase} ${nomePeriodo(ctx)}`),
      h('p', { class: 'cifra-eroe' }, formatEuro(t.totale)),
      h('p', { class: 'sotto' }, n > 1 ? `In media ${formatEuro(t.totale / n)} a spesa, su ${n} spese` : 'In una spesa'),
      chi !== 'diviso' ? h('p', { class: 'nota' }, `Con la metà del diviso, la sua parte è ${formatEuro(conti.tot.parte[chi])}.`) : h('p', { class: 'nota' }, `${formatEuro(t.totale / 2)} a testa.`)),
    abituali,
    sezione('Dove vanno i soldi', h('div', { class: 'scheda' }, barreOrizzontali(piuCari, { descrizione: `Prodotti di ${frase} che costano di più` }))),
    sezione('Per categoria', h('div', { class: 'scheda' }, barreOrizzontali(categorie, { descrizione: `Categorie di ${frase}` }))),
    tutti);
}
