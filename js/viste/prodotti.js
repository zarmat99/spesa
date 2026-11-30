// Prodotti: i vostri (visti negli scontrini, con la regola di chi sono) e quelli Lidl (dal sito, con gli sconti).

import { h, scelta, apriFoglio, messaggio, icona } from '../dom.js';
import { indovinaCategoria, nomeLeggibile } from '../modello.js';
import { formatEuro, cent, normalizza } from '../util.js';
import { leggibile, opzioniChi, vuoto } from './comuni.js';
import { segmentoProdotti, vistaLidl } from './lidl.js';

const CATEGORIE_BASE = ['Frutta e verdura', 'Carne, pesce e proteine', 'Latticini e uova', 'Pasta, riso e piatti pronti', 'Pane e forno', 'Dispensa e condimenti', 'Colazione e dolci', 'Bevande', 'Vino e birra', 'Casa e igiene', 'Abbigliamento', 'Altro'];

function elencoProdotti(ctx) {
  const { dati } = ctx;
  const mappa = new Map();
  for (const s of dati.scontrini) {
    for (const a of s.articoli) {
      if (!mappa.has(a.nome)) mappa.set(a.nome, { nome: a.nome, volte: 0, cents: 0, ultima: '' });
      const p = mappa.get(a.nome);
      p.volte += 1;
      p.cents += cent(a.netto);
      if (s.data > p.ultima) p.ultima = s.data;
    }
  }
  return [...mappa.values()].map((p) => ({
    ...p,
    leggibile: leggibile(ctx, p.nome),
    categoria: dati.catalogo[p.nome]?.categoria || indovinaCategoria(p.nome, dati.catalogo),
    chi: dati.regole[p.nome] || null,
  }));
}

export function vistaProdotti(ctx, modo = 'vostri') {
  const { ui } = ctx;
  const tutti = elencoProdotti(ctx);
  const segmento = segmentoProdotti(ctx, modo, tutti.length);
  if (modo === 'lidl') return h('div', { class: 'vista lidl-vista' }, segmento, ...vistaLidl(ctx));
  if (!tutti.length) return h('div', { class: 'vista' }, segmento, vuoto('Ancora nessun prodotto', 'I prodotti compaiono quando aggiungi uno scontrino.'));

  const conta = { tutti: tutti.length, nessuno: 0, lui: 0, lei: 0, diviso: 0 };
  for (const p of tutti) conta[p.chi || 'nessuno'] += 1;
  if (ui.prodottiFiltro === 'nessuno' && !conta.nessuno) ui.prodottiFiltro = 'tutti';

  const cerca = normalizza(ui.prodottiCerca || '');
  const filtrati = tutti
    .filter((p) => ui.prodottiFiltro === 'tutti' || (p.chi || 'nessuno') === ui.prodottiFiltro)
    .filter((p) => !cerca || normalizza(`${p.leggibile} ${p.nome} ${p.categoria}`).includes(cerca))
    .sort((a, b) => (a.chi ? 1 : 0) - (b.chi ? 1 : 0) || b.volte - a.volte || a.leggibile.localeCompare(b.leggibile, 'it'));

  const campo = h('input', {
    id: 'cerca-prodotti', type: 'search', placeholder: 'Cerca un prodotto', value: ui.prodottiCerca || '', autocomplete: 'off', 'aria-label': 'Cerca un prodotto',
    onInput: (e) => {
      ui.prodottiCerca = e.target.value;
      clearTimeout(campo.attesa);
      campo.attesa = setTimeout(() => ctx.ridisegna(), 150);
    },
  });

  const filtri = scelta({
    opzioni: [
      { valore: 'tutti', testo: `Tutti ${conta.tutti}` },
      ...(conta.nessuno ? [{ valore: 'nessuno', testo: `Nuovi ${conta.nessuno}`, classe: 'chi-nessuno' }] : []),
      { valore: 'lui', testo: `${ctx.nome('lui')} ${conta.lui}`, pallino: 'lui' },
      { valore: 'diviso', testo: `Diviso ${conta.diviso}`, pallino: 'diviso' },
      { valore: 'lei', testo: `${ctx.nome('lei')} ${conta.lei}`, pallino: 'lei' },
    ],
    valore: ui.prodottiFiltro, etichetta: 'Mostra',
    onCambia: (v) => { ui.prodottiFiltro = v; ctx.ridisegna(); },
  });

  const righe = filtrati.map((p) => h('li', { class: `prodotto${p.chi ? '' : ' nuovo'}` },
    h('button', { type: 'button', class: 'prodotto-info', onClick: () => modificaProdotto(ctx, p) },
      h('span', { class: 'prodotto-titolo' }, p.leggibile),
      h('span', { class: 'nota' }, `${p.categoria} · ${p.volte === 1 ? '1 volta' : `${p.volte} volte`} · ${formatEuro(p.cents)}`)),
    scelta({
      opzioni: opzioniChi(ctx, { brevi: true }), valore: p.chi, etichetta: `Di chi è ${p.leggibile}`, piccola: true,
      onCambia: (chi) => ctx.modifica('regola', { nome: p.nome, chi }),
    })));

  return h('div', { class: 'vista' },
    segmento,
    h('div', { class: 'barra-cerca' }, icona('prodotti'), campo),
    h('div', { class: 'filtri' }, filtri),
    conta.nessuno && ui.prodottiFiltro !== 'lui' && ui.prodottiFiltro !== 'lei' && ui.prodottiFiltro !== 'diviso'
      ? h('p', { class: 'nota fuori' }, `${conta.nessuno === 1 ? 'Un prodotto nuovo' : `${conta.nessuno} prodotti nuovi`}: tocca ${ctx.nome('lui').slice(0, 1)}, ½ o ${ctx.nome('lei').slice(0, 1)}. Vale per tutti gli scontrini.`)
      : null,
    filtrati.length ? h('ul', { class: 'lista scheda prodotti' }, righe) : vuoto('Nessun prodotto', 'Prova a cercare un\'altra parola.'));
}

function modificaProdotto(ctx, p) {
  const categorie = [...new Set([...CATEGORIE_BASE, ...ctx.dati.categorie, p.categoria])];
  apriFoglio({
    titolo: p.leggibile,
    contenuto: (chiudi) => {
      const nome = h('input', { id: 'prodotto-nome', type: 'text', value: p.leggibile, autocomplete: 'off' });
      const categoria = h('select', { id: 'prodotto-categoria' }, categorie.map((c) => h('option', { value: c, selected: c === p.categoria }, c)));
      return h('form', {
        class: 'modulo',
        onSubmit: (e) => {
          e.preventDefault();
          const info = { nome: nome.value.trim() || nomeLeggibile(p.nome), categoria: categoria.value };
          ctx.modifica('prodotto', { nome: p.nome, info });
          chiudi();
          messaggio('Prodotto aggiornato', 'ok');
        },
      },
      h('p', { class: 'nota' }, `Sullo scontrino: ${p.nome}`),
      h('h3', {}, 'Di chi è'),
      scelta({ opzioni: opzioniChi(ctx), valore: p.chi, etichetta: 'Di chi è', onCambia: (chi) => { ctx.modifica('regola', { nome: p.nome, chi }); chiudi(); } }),
      h('label', { for: 'prodotto-nome' }, 'Nome'), nome,
      h('label', { for: 'prodotto-categoria' }, 'Categoria'), categoria,
      h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Salva')));
    },
  });
}
