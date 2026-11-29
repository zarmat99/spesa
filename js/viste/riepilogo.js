// Pagina principale: quanto si è speso, di chi è, chi deve a chi.

import { h, scelta, bottone, apriFoglio, messaggio, sezione, icona } from '../dom.js';
import { calcola, daFare, saldoComplessivo } from '../modello.js';
import { barraParti, legenda, barreOrizzontali } from '../grafici.js';
import { formatEuro, formatGiorno, formatMese, leggiImporto, euro, idCasuale } from '../util.js';
import { selettorePeriodo, opzioniChi, nomePeriodo, vuoto } from './comuni.js';

export function vistaRiepilogo(ctx) {
  const { dati, ui } = ctx;
  if (!dati.scontrini.length) {
    return h('div', { class: 'vista' }, vuoto('Ancora nessuno scontrino', 'Aggiungi il primo dallo screenshot dell\'app Lidl Plus.',
      h('a', { href: '#/aggiungi', class: 'bottone primario' }, 'Aggiungi uno scontrino')));
  }
  if (ui.periodo !== 'tutto' && !dati.scontrini.some((s) => s.data.startsWith(ui.periodo))) ui.periodo = 'tutto';
  const filtro = ui.periodo === 'tutto' ? {} : { mese: ui.periodo };
  const conti = calcola(dati, filtro);
  return h('div', { class: 'vista' },
    selettorePeriodo(ctx),
    schedaDaSistemare(ctx),
    schedaTotale(ctx, conti),
    schedaPersone(ctx, conti),
    schedaSaldo(ctx),
    ui.periodo === 'tutto' && conti.perMese.length >= 2 ? schedaMesi(ctx, conti) : null,
    schedaCategorie(ctx, conti));
}

// ---------- da sistemare ----------

function schedaDaSistemare(ctx) {
  const df = daFare(ctx.dati);
  if (!df.quanti) return null;
  const voci = [];
  for (const m of df.metodi) {
    voci.push(h('div', { class: 'da-sistemare-voce' },
      h('p', {}, h('strong', {}, `Di chi è la carta ${m.nome}?`), ` Usata ${m.volte === 1 ? 'una volta' : `${m.volte} volte`}, ${formatEuro(m.cents)}.`),
      scelta({
        opzioni: opzioniChi(ctx, { diviso: false }), valore: null, etichetta: `Di chi è ${m.nome}`,
        onCambia: (chi) => { ctx.modifica('padroneMetodo', { metodo: m.metodo, chi, nome: m.nome }); messaggio(`${m.nome}: di ${ctx.nome(chi)}`, 'ok'); },
      })));
  }
  for (const x of df.pagamenti) {
    const tipo = x.pagamento.metodo === 'contanti' ? 'in contanti' : x.pagamento.metodo === 'carta' ? 'con una carta che non ho riconosciuto' : 'con i buoni pasto';
    voci.push(h('div', { class: 'da-sistemare-voce' },
      h('p', {}, h('strong', {}, `Chi ha pagato ${formatEuro(Math.round(x.pagamento.importo * 100))} ${tipo}?`), ` ${formatGiorno(x.scontrino.data)}.`),
      scelta({
        opzioni: opzioniChi(ctx, { diviso: false }), valore: null, etichetta: 'Chi ha pagato',
        onCambia: (chi) => ctx.modifica('chiPagamento', { id: x.scontrino.id, indice: x.indice, chi }),
      })));
  }
  if (df.prodotti.length) {
    const n = df.prodotti.length;
    voci.push(h('div', { class: 'da-sistemare-voce riga' },
      h('p', {}, h('strong', {}, n === 1 ? '1 prodotto nuovo' : `${n} prodotti nuovi`), ' da assegnare.'),
      bottone('Assegna', () => { ctx.ui.prodottiFiltro = 'nessuno'; ctx.vai('#/prodotti'); }, { tipo: 'primario' })));
  }
  return h('section', { class: 'scheda da-sistemare', 'aria-label': 'Da sistemare' },
    h('h2', { class: 'titolo-scheda' }, icona('avviso'), 'Da sistemare'), ...voci);
}

// ---------- totale ----------

function schedaTotale(ctx, c) {
  const { tot } = c;
  const media = c.spese ? tot.totale / c.spese : 0;
  const parti = [
    { chi: 'lui', cents: tot.proprio.lui, nome: ctx.nome('lui') },
    { chi: 'diviso', cents: tot.diviso, nome: 'Diviso' },
    { chi: 'lei', cents: tot.proprio.lei, nome: ctx.nome('lei') },
    { chi: 'nessuno', cents: tot.nessuno, nome: 'Da assegnare' },
  ];
  return h('section', { class: 'scheda' },
    h('p', { class: 'etichetta' }, `Spesa ${nomePeriodo(ctx)}`),
    h('p', { class: 'cifra-eroe' }, formatEuro(tot.totale)),
    h('p', { class: 'sotto' }, `${c.spese === 1 ? '1 spesa' : `${c.spese} spese`}${c.spese > 1 ? ` · in media ${formatEuro(media)} a spesa` : ''}`),
    barraParti(parti, { alta: true, descrizione: 'Come si divide la spesa' }),
    legenda([
      { chi: 'lui', nome: `Solo di ${ctx.nome('lui')}`, valore: formatEuro(tot.proprio.lui) },
      { chi: 'diviso', nome: 'Diviso', valore: formatEuro(tot.diviso), nota: tot.diviso ? `${formatEuro(tot.diviso / 2)} a testa` : null },
      { chi: 'lei', nome: `Solo di ${ctx.nome('lei')}`, valore: formatEuro(tot.proprio.lei) },
      ...(tot.nessuno ? [{ chi: 'nessuno', nome: 'Da assegnare', valore: formatEuro(tot.nessuno) }] : []),
    ]));
}

// ---------- la parte di ciascuno ----------

function schedaPersone(ctx, c) {
  const { tot } = c;
  const base = tot.parte.lui + tot.parte.lei;
  const tessera = (chi) => h('div', { class: `tessera chi-${chi}` },
    h('p', { class: 'etichetta' }, h('span', { class: `pallino ${chi}`, 'aria-hidden': 'true' }), ctx.nome(chi)),
    h('p', { class: 'cifra' }, formatEuro(tot.parte[chi])),
    h('p', { class: 'sotto' }, base ? `${Math.round((100 * tot.parte[chi]) / base)}% della spesa` : ''),
    h('p', { class: 'nota' }, `${formatEuro(tot.proprio[chi])} suoi + ${formatEuro(tot.diviso / 2)} del diviso`),
    c.spese > 1 ? h('p', { class: 'nota' }, `${formatEuro(tot.parte[chi] / c.spese)} a spesa`) : null);
  return sezione('La parte di ciascuno', h('div', { class: 'tessere' }, tessera('lui'), tessera('lei')));
}

// ---------- chi deve a chi ----------

function schedaSaldo(ctx) {
  const s = saldoComplessivo(ctx.dati);
  const m = ctx.nome('lui'), l = ctx.nome('lei');
  const righePagato = h('dl', { class: 'pagato' },
    h('div', {}, h('dt', {}, `${m} ha pagato`), h('dd', {}, formatEuro(s.pagato.lui)), h('dt', {}, 'la sua parte'), h('dd', {}, formatEuro(s.parte.lui))),
    h('div', {}, h('dt', {}, `${l} ha pagato`), h('dd', {}, formatEuro(s.pagato.lei)), h('dt', {}, 'la sua parte'), h('dd', {}, formatEuro(s.parte.lei))),
    s.pagato.nessuno ? h('div', {}, h('dt', {}, 'Pagato da non so chi'), h('dd', {}, formatEuro(s.pagato.nessuno))) : null,
    s.restituito ? h('div', {}, h('dt', {}, s.restituito > 0 ? `${l} ha già dato a ${m}` : `${m} ha già dato a ${l}`), h('dd', {}, formatEuro(Math.abs(s.restituito)))) : null);

  let corpo;
  if (s.completo) {
    const x = s.leiDeveALui;
    if (Math.abs(x) < 1) {
      corpo = [h('p', { class: 'cifra-eroe piccola' }, 'Siete pari')];
    } else {
      const [chiDeve, chiRiceve] = x > 0 ? ['lei', 'lui'] : ['lui', 'lei'];
      corpo = [
        h('p', { class: 'etichetta' }, `${ctx.nome(chiDeve)} deve a ${ctx.nome(chiRiceve)}`),
        h('p', { class: 'cifra-eroe' }, formatEuro(Math.abs(x))),
        bottone(`${ctx.nome(chiDeve)} ha restituito i soldi`, () => segnaRimborso(ctx, chiDeve, chiRiceve, Math.abs(x)), { tipo: 'secondario', icona: 'euro' }),
      ];
    }
  } else if (s.scenari) {
    const sc = s.scenari;
    const frase = (v) => (Math.abs(v) < 1 ? 'siete pari' : v > 0 ? `${l} deve a ${m} ${formatEuro(v)}` : `${m} deve a ${l} ${formatEuro(-v)}`);
    corpo = [
      h('p', {}, `Dipende da chi ha pagato con la ${sc.metodo.nome} (${formatEuro(sc.metodo.cents)}):`),
      h('ul', { class: 'scenari' },
        h('li', {}, h('strong', {}, `Se è di ${l}: `), frase(sc.seDiLei)),
        h('li', {}, h('strong', {}, `Se è di ${m}: `), frase(sc.seDiLui))),
      h('p', { class: 'nota' }, 'Rispondi qui sopra, in "Da sistemare".'),
    ];
  } else {
    corpo = [h('p', {}, 'Per fare i conti mancano ancora dei dati: guarda in "Da sistemare".')];
  }
  return h('section', { class: 'scheda saldo' },
    h('h2', { class: 'titolo-scheda' }, 'Chi deve a chi'),
    h('p', { class: 'nota' }, 'Su tutti gli scontrini, togliendo i soldi già restituiti.'),
    ...corpo, righePagato);
}

function segnaRimborso(ctx, da, a, cents) {
  apriFoglio({
    titolo: 'Soldi restituiti',
    contenuto: (chiudi) => {
      const importo = h('input', { id: 'rimborso-importo', type: 'text', inputmode: 'decimal', value: (cents / 100).toFixed(2).replace('.', ','), autocomplete: 'off' });
      const oggi = new Date();
      const data = h('input', { id: 'rimborso-data', type: 'date', value: `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}-${String(oggi.getDate()).padStart(2, '0')}` });
      return h('form', {
        class: 'modulo', onSubmit: (e) => {
          e.preventDefault();
          const c = leggiImporto(importo.value);
          if (!c || c <= 0) { messaggio('Scrivi un importo, per esempio 114,46', 'errore'); return; }
          ctx.modifica('rimborso', { rimborso: { id: idCasuale(), data: data.value || new Date().toISOString().slice(0, 10), da, a, importo: euro(c) } });
          chiudi();
          messaggio(`Segnato: ${ctx.nome(da)} ha dato ${formatEuro(c)} a ${ctx.nome(a)}`, 'ok');
        },
      },
      h('p', {}, `${ctx.nome(da)} ha dato i soldi a ${ctx.nome(a)}. Il saldo riparte da qui.`),
      h('label', { for: 'rimborso-importo' }, 'Importo (€)'), importo,
      h('label', { for: 'rimborso-data' }, 'Quando'), data,
      h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Segna')));
    },
  });
}

// ---------- per mese e per categoria ----------

function schedaMesi(ctx, c) {
  const righe = [...c.perMese].reverse().map((m) => ({
    etichetta: formatMese(m.mese),
    totale: m.totale,
    parti: [
      { chi: 'lui', cents: m.proprio.lui, nome: ctx.nome('lui') },
      { chi: 'diviso', cents: m.diviso, nome: 'Diviso' },
      { chi: 'lei', cents: m.proprio.lei, nome: ctx.nome('lei') },
      { chi: 'nessuno', cents: m.nessuno, nome: 'Da assegnare' },
    ],
    nota: `${m.spese === 1 ? '1 spesa' : `${m.spese} spese`} · ${ctx.nome('lui')} ${formatEuro(m.parte.lui)} · ${ctx.nome('lei')} ${formatEuro(m.parte.lei)}`,
  }));
  return sezione('Mese per mese', h('div', { class: 'scheda' }, barreOrizzontali(righe, { descrizione: 'Spesa per mese' }), legendaPersone(ctx)));
}

function schedaCategorie(ctx, c) {
  const righe = c.perCategoria.map((x) => ({
    etichetta: x.categoria,
    totale: x.totale,
    parti: [
      { chi: 'lui', cents: x.lui, nome: ctx.nome('lui') },
      { chi: 'diviso', cents: x.diviso, nome: 'Diviso' },
      { chi: 'lei', cents: x.lei, nome: ctx.nome('lei') },
      { chi: 'nessuno', cents: x.nessuno, nome: 'Da assegnare' },
    ],
  }));
  return sezione('Per categoria', h('div', { class: 'scheda' },
    barreOrizzontali(righe, { descrizione: 'Spesa per categoria' }),
    legendaPersone(ctx),
    h('p', { class: 'nota' }, 'Tocca una categoria per vedere gli importi.')));
}

function legendaPersone(ctx) {
  return legenda([
    { chi: 'lui', nome: ctx.nome('lui') },
    { chi: 'diviso', nome: 'Diviso' },
    { chi: 'lei', nome: ctx.nome('lei') },
  ], { inRiga: true });
}
