// Il dettaglio di uno scontrino: la carta dello scontrino (negozio, documento, totale, stato nei conti, chi ha pagato,
// come si divide), poi gli articoli raggruppati per persona, con il loro totale. Un articolo apre il foglio del prodotto
// con in più «solo in questo scontrino». Chi ha pagato lo dice finanze: qui si vede solo la persona, mai la carta.

import { h, disco, bottone, conferma, messaggio } from '../dom.js';
import { analizzaScontrino, scontriniPareggiati } from '../modello.js';
import { barraParti, legenda } from '../grafici.js';
import { formatEuro, formatOra, formatQuantita, cent, dataDa } from '../util.js';
import { leggibile, vuoto, pagantiPerIConti, statoSpesa, etichettaStato, inizialiDi, frasePaganti, dischiPaganti, link } from './comuni.js';
import { apriProdotto, rigaDelProdotto } from './prodotti.js';

const NB = ' '; // spazio che non va a capo

function quantitaPerPrezzo(riga) {
  if (riga.quantita === 1 && riga.unita !== 'kg') return null;
  return `${formatQuantita(riga.quantita, riga.unita).replace(' ', NB)} ×${NB}${formatEuro(cent(riga.prezzo_unitario))}`;
}

export function vistaScontrino(ctx, id) {
  const { dati } = ctx;
  const s = dati.scontrini.find((x) => x.id === id);
  if (!s) {
    return h('div', {}, vuoto('Scontrino non trovato', 'Forse è stato tolto.', link(ctx, '#/', { class: 'bottone secondario' }, 'Torna ai conti')));
  }
  const a = analizzaScontrino(s, dati.regole, dati.metodi);
  const ini = inizialiDi(ctx);
  const d = dataDa(s.data);
  const quando = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const stato = statoSpesa(s, scontriniPareggiati(dati.rimborsi));
  const paganti = pagantiPerIConti(s, dati.metodi); // senza pagamenti letti: chi paga per i conti (lei, come nel modello)

  // la carta: le righe «da cassa» in monospazio, il totale grande, lo stato, chi ha pagato, come si divide
  const carta = h('article', { class: 'carta-scontrino', 'aria-label': 'Scontrino' },
    h('p', { class: 'cassa' }, s.indirizzo || (s.negozio ? `Lidl · negozio ${s.negozio}` : 'Lidl'), h('br'),
      s.documento ? ['Documento ', h('span', { class: 'senza-a-capo' }, s.documento), ' · '] : null, `${quando.charAt(0).toUpperCase()}${quando.slice(1)}, ${formatOra(s.data)}`),
    h('p', { class: 'scontrino-totale' }, h('span', {}, 'Totale'), h('b', {}, formatEuro(a.totale))),
    etichettaStato(stato, { lunga: true, anche_aperta: true }),
    h('div', { class: 'trattini', 'aria-hidden': 'true' }),
    h('p', { class: 'riga-pagante' },
      dischiPaganti(ctx, paganti),
      h('span', {}, paganti.length === 1 ? [h('b', {}, ctx.nome(paganti[0].chi)), ' ha pagato'] : frasePaganti(ctx, paganti)),
      paganti.length === 1 ? h('span', { class: 'importo' }, formatEuro(paganti[0].cents)) : null),
    barraParti([
      { chi: 'lui', cents: a.proprio.lui, nome: ctx.nome('lui') },
      { chi: 'diviso', cents: a.diviso, nome: 'Diviso' },
      { chi: 'lei', cents: a.proprio.lei, nome: ctx.nome('lei') },
      { chi: 'nessuno', cents: a.nessuno, nome: 'Da assegnare' },
    ], { alta: true, descrizione: 'Come si divide lo scontrino' }),
    legenda([
      { chi: 'lui', nome: `Parte di ${ctx.nome('lui')}`, valore: formatEuro(a.parte.lui), nota: a.diviso ? `${formatEuro(a.proprio.lui)} suoi + ${formatEuro(a.diviso / 2)} del diviso` : null },
      { chi: 'diviso', nome: 'Diviso', valore: formatEuro(a.diviso) },
      { chi: 'lei', nome: `Parte di ${ctx.nome('lei')}`, valore: formatEuro(a.parte.lei), nota: a.diviso ? `${formatEuro(a.proprio.lei)} suoi + ${formatEuro(a.diviso / 2)} del diviso` : null },
      ...(a.nessuno ? [{ chi: 'nessuno', nome: 'Da assegnare', valore: formatEuro(a.nessuno) }] : []),
    ]));

  // gli articoli, per persona: prima quelli da assegnare (se ci sono), poi Lui, Diviso, Lei; dentro, l'ordine dello scontrino
  const gruppi = [['nessuno', 'Da assegnare'], ['lui', `Di ${ctx.nome('lui')}`], ['diviso', 'Divisi'], ['lei', `Di ${ctx.nome('lei')}`]];
  const sezioni = gruppi.map(([chi, titolo]) => {
    const righe = a.righe.filter((x) => (x.chi || 'nessuno') === chi);
    if (!righe.length) return null;
    const tot = righe.reduce((t, x) => t + x.cents, 0);
    return h('section', { class: 'sezione' },
      h('h2', { class: 'sezione-titolo' },
        h('span', { class: 'titolo-con-disco' }, disco(chi, ini[chi] || '', 'piccolo'), `${titolo} · ${righe.length}`),
        h('span', { class: 'conta' }, formatEuro(tot))),
      h('ul', { class: `elenco articoli${chi === 'nessuno' ? ' da-assegnare' : ''}` }, righe.map(({ riga, cents }) => h('li', { class: 'riga-articolo' },
        h('button', { type: 'button', class: 'articolo-apri semplice', onClick: () => apriProdotto(ctx, rigaDelProdotto(ctx, riga.nome), { scontrino: { s, riga, cents } }) },
          h('span', { class: 'a-nome' }, leggibile(ctx, riga.nome)),
          h('span', { class: 'a-importo' }, formatEuro(cents)),
          h('span', { class: 'a-dettagli' }, dettagliRiga(riga)))))));
  });

  const togli = h('div', { class: 'azioni' }, bottone('Togli questo scontrino', async () => {
    // se un pareggio l'ha già chiuso, il saldo non cambia: lo si dice, perché è la domanda che viene
    const chiuso = stato.tipo === 'pareggiata' ? ' È già chiuso da un pareggio: il saldo non cambia, cambiano solo i totali della spesa.' : '';
    const ok = await conferma({ titolo: 'Togliere lo scontrino?', testo: `Lo scontrino del ${quando} (${formatEuro(a.totale)}) sparisce dai conti e dalla spesa.${chiuso} Resta nella storia del repository, se serve recuperarlo.`, si: 'Togli lo scontrino', pericolo: true });
    if (!ok) return;
    await ctx.modifica('eliminaScontrino', { id: s.id });
    messaggio('Scontrino tolto', 'ok');
    ctx.esci('#/'); // come «indietro»: la pagina dello scontrino tolto non resta nella cronologia
  }, { tipo: 'testo', icona: 'cestino', classe: 'pericolo-testo' }));

  return h('div', { class: 'contenuto-scontrino' }, carta, ...sezioni, togli);
}

/** Sotto il nome: quantità × prezzo e sconto in stile cassa; «solo qui» se la riga ha una scelta sua. */
function dettagliRiga(riga) {
  const sconto = riga.sconti.reduce((t, x) => t + cent(x.importo), 0);
  const pezzi = [riga.nome, quantitaPerPrezzo(riga), sconto ? `sconto${NB}${formatEuro(sconto).replace('-', '−')}` : null].filter(Boolean).join(' · ');
  return [h('span', { class: 'cassa' }, pezzi), riga.chi ? [' · ', h('b', {}, 'solo qui')] : null];
}
