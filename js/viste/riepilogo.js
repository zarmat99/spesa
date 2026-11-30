// Pagina principale: quanto si è speso, di chi è, chi deve a chi, e chi ha pagato le ultime spese.

import { h, bottone, apriFoglio, messaggio, sezione, icona, pallino } from '../dom.js';
import { calcola, daFare, saldoComplessivo, analizzaScontrino, chiPagamento, scontriniPareggiati } from '../modello.js';
import { barraParti, legenda } from '../grafici.js';
import { formatEuro, formatGiorno, formatOra, leggiImporto, euro, idCasuale, cent } from '../util.js';
import { selettorePeriodo, nomePeriodo, vuoto, apriNotaPareggio, pareggioBreve, statoSpesa } from './comuni.js';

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
    selettorePeriodo(ctx),
    schedaDaSistemare(ctx),
    schedaTotale(ctx, conti),
    schedaPersone(ctx, conti),
    schedaSaldo(ctx),
    schedaUltimeSpese(ctx));
}

// ---------- da sistemare ----------

function schedaDaSistemare(ctx) {
  const df = daFare(ctx.dati);
  if (!df.quanti) return null;
  const voci = [];
  // chi ha pagato non si chiede mai (lo dice finanze): restano solo i prodotti da assegnare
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

// Dopo un pareggio i conti ripartono da zero: contano solo le spese venute dopo (e quello che allora è rimasto da dare).
function schedaSaldo(ctx) {
  const s = saldoComplessivo(ctx.dati);
  const m = ctx.nome('lui'), l = ctx.nome('lei');
  const aperte = s.aperti.length;
  const riportato = Math.abs(s.riportato) >= 1
    ? h('div', {}, h('dt', {}, s.riportato > 0 ? `${l} doveva ancora a ${m}` : `${m} doveva ancora a ${l}`), h('dd', {}, formatEuro(Math.abs(s.riportato))))
    : null;
  const righePagato = aperte || riportato ? h('dl', { class: 'pagato' },
    aperte ? h('div', {}, h('dt', {}, `${m} ha pagato`), h('dd', {}, formatEuro(s.pagato.lui)), h('dt', {}, 'la sua parte'), h('dd', {}, formatEuro(s.parte.lui))) : null,
    aperte ? h('div', {}, h('dt', {}, `${l} ha pagato`), h('dd', {}, formatEuro(s.pagato.lei)), h('dt', {}, 'la sua parte'), h('dd', {}, formatEuro(s.parte.lei))) : null,
    riportato) : null;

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
    ...corpo, righePagato, ultimoPareggio(ctx, s.ultimoPareggio));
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
    titolo: 'Pareggio',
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
      h('label', { for: 'rimborso-importo' }, 'Importo (€)'), importo,
      h('label', { for: 'rimborso-data' }, 'Quando'), data,
      h('label', { for: 'rimborso-nota' }, 'Nota (facoltativa)'), nota,
      h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Segna')));
    },
  });
}

// ---------- ultime spese, con chi ha pagato ----------

// Sempre le più recenti, qualunque sia il periodo scelto in alto (come "Chi deve a chi", che vale su tutto).
function schedaUltimeSpese(ctx) {
  const ordinati = [...ctx.dati.scontrini].sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id));
  const pareggiate = scontriniPareggiati(ctx.dati.rimborsi);
  return sezione('Ultime spese',
    h('ul', { class: 'lista scheda ultime-spese' }, ordinati.slice(0, ULTIME).map((s) => rigaSpesa(ctx, s, pareggiate))),
    ordinati.length > ULTIME
      ? h('div', { class: 'azioni fuori' }, h('a', { href: '#/scontrini', class: 'bottone secondario' }, `Tutti gli scontrini (${ordinati.length})`))
      : null);
}

function rigaSpesa(ctx, s, pareggiate) {
  const { regole, metodi } = ctx.dati;
  const a = analizzaScontrino(s, regole, metodi);
  const paganti = pagantiDi(s, metodi);
  const unoSolo = paganti.length === 1;
  const stato = statoSpesa(s, pareggiate);
  return h('li', {},
    h('a', { href: `#/scontrino/${encodeURIComponent(s.id)}`, class: 'riga-scontrino riga-spesa' },
      h('div', { class: 'riga-testa' },
        h('span', { class: 'giorno' }, formatGiorno(s.data)),
        h('span', { class: 'ora' }, formatOra(s.data)),
        h('span', { class: 'importo' }, formatEuro(a.totale))),
      h('div', { class: 'paganti' }, paganti.map((x) => h('p', { class: 'pagante' },
        h('span', { class: `chip chi-${x.chi}` }, pallino(x.chi), ctx.nome(x.chi)),
        h('span', { class: 'nota' }, unoSolo ? 'ha pagato' : formatEuro(x.cents))))),
      h('div', { class: 'riga-piede' },
        // una spesa invalidata non si divide: niente parti
        s.invalidato ? null : h('span', {}, `Parte di ${ctx.nome('lui')} ${formatEuro(a.parte.lui)} · di ${ctx.nome('lei')} ${formatEuro(a.parte.lei)}`),
        stato ? h('span', { class: 'stato-spesa' }, stato) : null,
        a.nessuno > 0 ? h('span', { class: 'segnale' }, icona('avviso'), 'da sistemare') : null)));
}

/** Chi ha pagato uno scontrino: una voce per persona, con quanto. */
function pagantiDi(s, metodi) {
  const perChi = new Map();
  for (const p of s.pagamenti) {
    const chi = chiPagamento(p, metodi);
    perChi.set(chi, (perChi.get(chi) || 0) + cent(p.importo));
  }
  return [...perChi.entries()].map(([chi, cents]) => ({ chi, cents })).sort((a, b) => b.cents - a.cents);
}
