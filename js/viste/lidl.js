// Nel riepilogo: le cose che comprate che al Lidl sono in sconto adesso o nei prossimi giorni.
// I dati li porta ogni 3 ore GitHub (dati/offerte-lidl.json); l'elenco completo è in Prodotti.

import { h, icona, bottone } from '../dom.js';
import * as O from '../offerte.js';
import { righeDi, rigaProdotto, osservaFoto, usaContesto } from './prodotti.js';

export function schedaLidl(ctx) {
  const lidl = ctx.dati.lidl;
  if (!lidl?.prodotti?.length) return null;
  const ora = new Date();
  usaContesto(ctx);
  osservaFoto();
  const vostri = righeDi(ctx, ora)
    .filter((r) => r.lidl && r.nostro && ['adesso', 'presto'].includes(O.stato(r.lidl, ora)) && O.sconto(r.lidl) > 0)
    .sort((a, b) => (O.stato(a.lidl, ora) === 'adesso' ? 0 : 1) - (O.stato(b.lidl, ora) === 'adesso' ? 0 : 1) || O.sconto(b.lidl) - O.sconto(a.lidl));
  if (!vostri.length) return null;
  return h('section', { class: 'scheda lidl-riepilogo', 'aria-label': 'Al Lidl in sconto' },
    h('h2', { class: 'titolo-scheda' }, icona('etichetta'), 'Al Lidl in sconto'),
    h('p', { class: 'nota' }, `Tra le cose che comprate: ${vostri.length === 1 ? '1 prodotto' : `${vostri.length} prodotti`}. Dal sito Lidl, aggiornato ${O.quandoAggiornato(lidl.aggiornato, ora)}.`),
    h('ul', { class: 'lista lidl' }, vostri.slice(0, 5).map((r) => rigaProdotto(ctx, r, ora, { conScelta: false }))),
    h('div', { class: 'azioni fuori' }, bottone('Tutte le offerte', () => {
      Object.assign(ctx.ui, { prodottiFiltro: 'tutti', prodottiCategoria: '', prodottiCerca: '', prodottiSconti: true });
      ctx.vai('#/prodotti');
    }, { tipo: 'secondario' })));
}
