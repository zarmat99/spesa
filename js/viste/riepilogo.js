// Pagina principale: quanto si è speso, di chi è, chi deve a chi, e chi ha pagato le ultime spese.

import { h, scelta, bottone, apriFoglio, messaggio, sezione, icona, pallino } from '../dom.js';
import { calcola, daFare, saldoComplessivo, analizzaScontrino, chiPagamento, nomeMetodo, pagamentoDaVerificare, pagamentoInAttesa } from '../modello.js';
import { barraParti, legenda } from '../grafici.js';
import { formatEuro, formatGiorno, formatOra, leggiImporto, euro, idCasuale, cent } from '../util.js';
import { selettorePeriodo, opzioniChi, nomePeriodo, vuoto, apriNotaPareggio, pareggioBreve } from './comuni.js';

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
  // le carte non si chiedono: le verifica la banca. Restano solo i contanti, che la banca non vede.
  for (const x of df.pagamenti) {
    voci.push(h('div', { class: 'da-sistemare-voce' },
      h('p', {}, h('strong', {}, `Chi ha pagato ${formatEuro(Math.round(x.pagamento.importo * 100))} in contanti?`), ` ${formatGiorno(x.scontrino.data)}.`),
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
  const daVerificare = s.daVerificare?.length
    ? h('p', { class: 'nota' }, `Contati di ${l} finché la banca non dice altro: ${s.daVerificare.map((x) => `${x.nome} (${formatEuro(x.cents)})`).join(', ')}.`)
    : null;
  return h('section', { class: 'scheda saldo' },
    h('h2', { class: 'titolo-scheda' }, 'Chi deve a chi'),
    h('p', { class: 'nota' }, 'Su tutti gli scontrini, togliendo i soldi già restituiti.'),
    ...corpo, righePagato, ultimoPareggio(ctx), daVerificare);
}

/** L'ultimo pareggio con la sua nota (si tocca per scriverla o cambiarla); tutti i pareggi sono in Impostazioni. */
function ultimoPareggio(ctx) {
  const r = [...(ctx.dati.rimborsi || [])].sort((a, b) => a.data.localeCompare(b.data)).at(-1);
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
          ctx.modifica('rimborso', { rimborso: { id: idCasuale(), data: data.value || new Date().toISOString().slice(0, 10), da, a, importo: euro(c), ...(testo ? { nota: testo } : {}) } });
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
  return sezione('Ultime spese',
    h('ul', { class: 'lista scheda ultime-spese' }, ordinati.slice(0, ULTIME).map((s) => rigaSpesa(ctx, s))),
    ordinati.length > ULTIME
      ? h('div', { class: 'azioni fuori' }, h('a', { href: '#/scontrini', class: 'bottone secondario' }, `Tutti gli scontrini (${ordinati.length})`))
      : null);
}

function rigaSpesa(ctx, s) {
  const { regole, metodi, verifiche } = ctx.dati;
  const a = analizzaScontrino(s, regole, metodi);
  const paganti = pagantiDi(s, metodi, verifiche);
  const unoSolo = paganti.length === 1;
  const problemi = a.nessuno > 0 || a.pagato.nessuno > 0;
  return h('li', {},
    h('a', { href: `#/scontrino/${encodeURIComponent(s.id)}`, class: 'riga-scontrino riga-spesa' },
      h('div', { class: 'riga-testa' },
        h('span', { class: 'giorno' }, formatGiorno(s.data)),
        h('span', { class: 'ora' }, formatOra(s.data)),
        h('span', { class: 'importo' }, formatEuro(a.totale))),
      h('div', { class: 'paganti' }, paganti.map((x) => h('p', { class: 'pagante' },
        h('span', { class: `chip chi-${x.chi}` }, pallino(x.chi), x.chi === 'nessuno' ? 'Chi ha pagato?' : ctx.nome(x.chi)),
        h('span', { class: 'nota' }, [
          unoSolo && x.chi !== 'nessuno' ? 'ha pagato' : formatEuro(x.cents),
          x.metodi.join(' + '),
          x.daVerificare ? 'carta da verificare con la banca' : null,
        ].filter(Boolean).join(' · '))))),
      h('div', { class: 'riga-piede' },
        h('span', {}, `Parte di ${ctx.nome('lui')} ${formatEuro(a.parte.lui)} · di ${ctx.nome('lei')} ${formatEuro(a.parte.lei)}`),
        problemi ? h('span', { class: 'segnale' }, icona('avviso'), 'da sistemare') : null)));
}

/** Chi ha pagato uno scontrino: una voce per persona, con quanto e con che cosa (in breve). */
function pagantiDi(s, metodi, verifiche) {
  const perChi = new Map();
  for (const p of s.pagamenti) {
    const chi = chiPagamento(p, metodi) || 'nessuno';
    if (!perChi.has(chi)) perChi.set(chi, { chi, cents: 0, metodi: [], daVerificare: false });
    const x = perChi.get(chi);
    x.cents += cent(p.importo);
    // la banca non l'ha ancora confermato: chi ha pagato potrebbe cambiare
    const nome = `${metodoBreve(p.metodo, metodi)}${pagamentoInAttesa(s, p, verifiche) ? ' (da confermare)' : ''}`;
    if (!x.metodi.includes(nome)) x.metodi.push(nome);
    if (pagamentoDaVerificare(p, metodi)) x.daVerificare = true;
  }
  return [...perChi.values()].sort((a, b) => b.cents - a.cents);
}

/** "Buoni pasto", "Bancomat", "Mastercard •••• 1234": abbastanza per riconoscere la carta, senza allungare la riga. */
function metodoBreve(chiave, metodi) {
  const standard = nomeMetodo(chiave, {});
  const salvato = metodi[chiave]?.nome;
  if (salvato && salvato !== standard) return salvato; // un nome scelto da voi resta com'è
  const tipo = chiave.split(':')[0];
  if (tipo === 'edenred' || tipo === 'buoni_pasto') return 'Buoni pasto';
  if (tipo === 'pagobancomat') return 'Bancomat';
  return standard;
}
