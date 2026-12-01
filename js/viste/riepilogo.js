// Pagina principale: quanto si è speso e di chi è (con il periodo, che vale solo lì), chi deve a chi,
// e le ultime spese con chi ha pagato.

import { h, bottone, apriFoglio, messaggio, sezione, icona, pallino } from '../dom.js';
import { calcola, daFare, saldoComplessivo, scontriniPareggiati } from '../modello.js';
import { barraParti, legenda } from '../grafici.js';
import { formatEuro, leggiImporto, euro, idCasuale, cent } from '../util.js';
import { selettorePeriodo, nomePeriodo, vuoto, apriNotaPareggio, pareggioBreve, rigaSpesa, etichettaChi } from './comuni.js';

const ULTIME = 5;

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
    schedaDaSistemare(ctx),
    schedaSpesa(ctx, conti),
    schedaSaldo(ctx),
    schedaUltimeSpese(ctx));
}

// ---------- da sistemare ----------

// chi ha pagato non si chiede mai (lo dice finanze): restano solo i prodotti da assegnare
function schedaDaSistemare(ctx) {
  const n = daFare(ctx.dati).prodotti.length;
  if (!n) return null;
  return h('section', { class: 'da-sistemare', 'aria-label': 'Da sistemare' },
    h('h2', { class: 'titolo-scheda' }, icona('avviso'), 'Da sistemare'),
    h('div', { class: 'da-sistemare-voce' },
      h('p', {}, h('strong', {}, n === 1 ? '1 prodotto nuovo' : `${n} prodotti nuovi`), ' da assegnare.'),
      bottone('Assegna', () => { ctx.ui.prodottiFiltro = 'nessuno'; ctx.vai('#/prodotti'); }, { tipo: 'primario' })));
}

// ---------- la spesa: quanto, di chi, la parte di ciascuno ----------

// Il periodo sta qui dentro perché vale solo qui: "Chi deve a chi" e "Ultime spese" valgono su tutto.
function schedaSpesa(ctx, c) {
  const { tot } = c;
  const media = c.spese ? tot.totale / c.spese : 0;
  const parti = [
    { chi: 'lui', cents: tot.proprio.lui, nome: ctx.nome('lui') },
    { chi: 'diviso', cents: tot.diviso, nome: 'Diviso' },
    { chi: 'lei', cents: tot.proprio.lei, nome: ctx.nome('lei') },
    { chi: 'nessuno', cents: tot.nessuno, nome: 'Da assegnare' },
  ];
  return h('section', { class: 'scheda spesa' },
    selettorePeriodo(ctx),
    h('p', { class: 'etichetta' }, `Spesa ${nomePeriodo(ctx)}`),
    h('p', { class: 'cifra-eroe' }, formatEuro(tot.totale)),
    h('p', { class: 'sotto' }, `${c.spese === 1 ? '1 spesa' : `${c.spese} spese`}${c.spese > 1 ? ` · in media ${formatEuro(media)} a spesa` : ''}`),
    barraParti(parti, { alta: true, descrizione: 'Come si divide la spesa' }),
    legenda([
      { chi: 'lui', nome: `Solo di ${ctx.nome('lui')}`, valore: formatEuro(tot.proprio.lui) },
      { chi: 'diviso', nome: 'Diviso', valore: formatEuro(tot.diviso), nota: tot.diviso ? `${formatEuro(tot.diviso / 2)} a testa` : null },
      { chi: 'lei', nome: `Solo di ${ctx.nome('lei')}`, valore: formatEuro(tot.proprio.lei) },
      ...(tot.nessuno ? [{ chi: 'nessuno', nome: 'Da assegnare', valore: formatEuro(tot.nessuno) }] : []),
    ]),
    partiDiCiascuno(ctx, c));
}

// La parte di ciascuno, nella stessa scheda: il "suo + metà del diviso" si legge già nella legenda e nella nota.
function partiDiCiascuno(ctx, c) {
  const { tot } = c;
  const base = tot.parte.lui + tot.parte.lei;
  const voce = (chi) => {
    const pct = base ? Math.round((100 * tot.parte[chi]) / base) : null;
    return h('div', { class: 'ciascuno-voce' },
      h('p', { class: 'etichetta' }, pallino(chi), ctx.nome(chi)),
      h('p', { class: 'cifra' }, formatEuro(tot.parte[chi])),
      pct == null ? null : h('p', { class: 'nota' }, c.spese > 1 ? `${pct}% · ${formatEuro(tot.parte[chi] / c.spese)} a spesa` : `${pct}% della spesa`));
  };
  return h('div', { class: 'ciascuno' },
    h('h3', { class: 'titolo-blocco' }, 'La parte di ciascuno'),
    voce('lui'), voce('lei'),
    h('p', { class: 'nota spiega' }, 'La parte di ciascuno è quello che è solo suo più metà del diviso.'));
}

// ---------- chi deve a chi ----------

// Dopo un pareggio i conti ripartono da zero: contano solo le spese venute dopo (e quello che allora è rimasto da dare).
function schedaSaldo(ctx) {
  const s = saldoComplessivo(ctx.dati);
  const aperte = s.aperti.length;

  let corpo;
  if (s.completo) {
    const x = s.leiDeveALui;
    if (Math.abs(x) < 1) {
      corpo = [h('div', { class: 'pari' }, h('span', { class: 'pari-segno', 'aria-hidden': 'true' }, icona('ok')), h('p', { class: 'cifra-eroe piccola' }, 'Siete pari'))];
    } else {
      const [chiDeve, chiRiceve] = x > 0 ? ['lei', 'lui'] : ['lui', 'lei'];
      corpo = [
        // testo in linea (non flex): "X deve a Y" resta una frase sola, anche per chi la ascolta
        h('p', { class: 'saldo-chi' }, pallino(chiDeve), `${ctx.nome(chiDeve)} deve a `, pallino(chiRiceve), ctx.nome(chiRiceve)),
        h('p', { class: 'cifra-eroe' }, formatEuro(Math.abs(x))),
        bottone(`${ctx.nome(chiDeve)} ha restituito i soldi`, () => segnaRimborso(ctx, chiDeve, chiRiceve, Math.abs(x)), { tipo: 'primario', icona: 'euro' }),
      ];
    }
  } else {
    corpo = [h('p', {}, 'Per fare i conti mancano ancora dei dati: guarda in "Da sistemare".')];
  }
  const chiusura = s.ultimoPareggio?.chiude;
  const quali = chiusura
    ? `Con le spese dopo l'ultimo pareggio: ${aperte ? (aperte === 1 ? '1 spesa' : `${aperte} spese`) : 'ancora nessuna'}.`
    : 'Su tutti gli scontrini, togliendo i pareggi.';
  return h('section', { class: 'scheda saldo' },
    h('h2', { class: 'titolo-scheda' }, 'Chi deve a chi'),
    h('p', { class: 'nota' }, quali),
    ...corpo, tabellaPagato(ctx, s), ultimoPareggio(ctx, s.ultimoPareggio));
}

/** Quanto ha pagato ciascuno e qual è la sua parte, sulle spese aperte; sotto, quello rimasto dall'ultimo pareggio. */
function tabellaPagato(ctx, s) {
  const aperte = s.aperti.length > 0;
  const riportato = Math.abs(s.riportato) >= 1;
  if (!aperte && !riportato) return null;
  const m = ctx.nome('lui'), l = ctx.nome('lei');
  const riga = (chi) => h('tr', {},
    h('td', {}, etichettaChi(ctx, chi)),
    h('td', {}, formatEuro(s.pagato[chi])),
    h('td', {}, formatEuro(s.parte[chi])));
  return h('table', { class: 'pagato' },
    aperte ? h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, h('span', { class: 'nascosto' }, 'Chi')),
      h('th', { scope: 'col' }, 'Ha pagato'),
      h('th', { scope: 'col' }, 'La sua parte'))) : null,
    h('tbody', {},
      aperte ? [riga('lui'), riga('lei')] : null,
      riportato ? h('tr', { class: 'riportato' },
        h('td', { colspan: '2' }, s.riportato > 0 ? `${l} doveva ancora a ${m}` : `${m} doveva ancora a ${l}`),
        h('td', {}, formatEuro(Math.abs(s.riportato)))) : null));
}

/** L'ultimo pareggio con la sua nota (si tocca per scriverla o cambiarla); tutti i pareggi sono in Impostazioni. */
function ultimoPareggio(ctx, r) {
  if (!r) return null;
  return h('button', { type: 'button', class: 'riga-tocco pareggio', onClick: () => apriNotaPareggio(ctx, r) },
    h('div', { class: 'riga-principale' },
      h('span', {}, `Ultimo pareggio: ${pareggioBreve(ctx, r)}`),
      h('span', { class: r.nota ? 'nota nota-pareggio' : 'nota' }, r.nota || 'Tocca per aggiungere una nota')),
    h('span', { class: 'importo' }, formatEuro(cent(r.importo))),
    icona('matita'));
}

function segnaRimborso(ctx, da, a, cents) {
  apriFoglio({
    titolo: 'Segna un pareggio',
    contenuto: (chiudi) => {
      const importo = h('input', { id: 'rimborso-importo', type: 'text', inputmode: 'decimal', value: (cents / 100).toFixed(2).replace('.', ','), autocomplete: 'off' });
      const oggi = new Date();
      const data = h('input', { id: 'rimborso-data', type: 'date', value: `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}-${String(oggi.getDate()).padStart(2, '0')}` });
      const nota = h('textarea', { id: 'rimborso-nota', class: 'campo-nota', rows: '2', maxlength: '300', placeholder: 'Per esempio: in contanti, o con un bonifico' });
      return h('form', {
        class: 'modulo', onSubmit: (e) => {
          e.preventDefault();
          const c = leggiImporto(importo.value);
          if (!c || c <= 0) { messaggio('Scrivi un importo, per esempio 114,46', 'errore'); return; }
          const testo = nota.value.trim();
          // il pareggio chiude le spese aperte adesso; quello che non si pareggia resta (resto, in euro: > 0 lei deve a lui)
          const adesso = saldoComplessivo(ctx.dati);
          const resto = Math.round(adesso.leiDeveALui - (da === 'lei' ? c : -c)) / 100;
          ctx.modifica('rimborso', {
            rimborso: {
              id: idCasuale(), data: data.value || new Date().toISOString().slice(0, 10), da, a, importo: euro(c),
              ...(testo ? { nota: testo } : {}), chiude: adesso.aperti, resto: Math.abs(resto) < 0.01 ? 0 : resto,
            },
          });
          chiudi();
          messaggio(`Segnato: ${ctx.nome(da)} ha dato ${formatEuro(c)} a ${ctx.nome(a)}`, 'ok');
        },
      },
      h('p', {}, `${ctx.nome(da)} ha dato i soldi a ${ctx.nome(a)}, o avete pareggiato in un altro modo (scrivetelo nella nota). Il saldo riparte da qui.`),
      // l'euro sta dentro al campo, a destra
      h('label', { for: 'rimborso-importo' }, 'Importo'), h('div', { class: 'campo-euro' }, importo),
      h('label', { for: 'rimborso-data' }, 'Quando'), data,
      h('label', { for: 'rimborso-nota' }, 'Nota (facoltativa)'), nota,
      h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Segna')));
    },
  });
}

// ---------- ultime spese, con chi ha pagato ----------

// Sempre le più recenti, qualunque sia il periodo scelto nella scheda della spesa (come "Chi deve a chi", che vale su tutto).
// "Tutti gli scontrini" sta fuori dall'elenco: dentro ci sono solo le spese.
function schedaUltimeSpese(ctx) {
  const ordinati = [...ctx.dati.scontrini].sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id));
  const pareggiate = scontriniPareggiati(ctx.dati.rimborsi);
  return sezione('Ultime spese',
    h('ul', { class: 'lista scheda ultime-spese' }, ordinati.slice(0, ULTIME).map((s) => rigaSpesa(ctx, s, pareggiate))),
    ordinati.length > ULTIME
      ? h('div', { class: 'azioni fuori' }, h('a', { href: '#/scontrini', class: 'bottone secondario' }, `Tutti gli scontrini (${ordinati.length})`))
      : null);
}
