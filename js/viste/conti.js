// Conti (la pagina iniziale): chi deve a chi, in un biglietto; sotto, le spese che lo fanno (da pareggiare)
// e lo storico per mese, con i pareggi come righe di taglio. Il pulsante «Nuovo scontrino» sta qui.
// Niente statistiche: la pagina dei conti resta asciutta (decisione già presa, da non cambiare).

import { h, icona, disco, bottone, apriFoglio, messaggio, sceltaChi } from '../dom.js';
import { saldoComplessivo, scontriniPareggiati, daFare, pareggiInOrdine, analizzaScontrino } from '../modello.js';
import { formatEuro, formatMese, leggiImporto, euro, idCasuale, cent, formatNumero } from '../util.js';
import { rigaSpesa, rigaPareggio, inizialiDi, versoPareggio, giornoMese, leggibile, opzioniChi, etichettaChi, link } from './comuni.js';
import { schedaPrimoScontrino } from './aggiungi.js';
import { giorniA } from './ingresso.js';

const NB = ' '; // spazio che non va a capo

export function vistaConti(ctx) {
  const { dati } = ctx;
  if (!dati.scontrini.length) return primoAvvio(ctx);
  const s = saldoComplessivo(dati);
  const pareggiate = scontriniPareggiati(dati.rimborsi);
  const daAssegnare = daFare(dati).prodotti;
  return h('div', { class: 'contenuto-conti' },
    erroreLettura(ctx, { incolla: true }),
    avvisoChiave(ctx),
    biglietto(ctx, s, daAssegnare),
    !s.completo || !daAssegnare.length ? null : avvisoDaAssegnare(ctx, daAssegnare),
    elencoSpese(ctx, s, pareggiate));
}

// ---------- primo avvio: nessuno scontrino ----------

function primoAvvio(ctx) {
  return h('div', { class: 'contenuto-conti' },
    erroreLettura(ctx),
    h('section', { class: 'benvenuto-eroe' },
      h('p', { class: 'sezione-titolo' }, 'Benvenuti'),
      h('h2', {}, `${ctx.nome('lui')} e ${ctx.nome('lei')}, si comincia dal primo scontrino`),
      h('p', { class: 'nota' }, 'Da ogni scontrino Lidl Plus l\'app capisce chi ha preso cosa, quanto spende ciascuno e chi deve a chi. Le scelte si ricordano: dalla seconda spesa è quasi tutto già assegnato.')),
    schedaPrimoScontrino(ctx));
}

// ---------- avvisi ----------

/**
 * Una lettura degli screenshot finita male mentre si era altrove (indietro durante «Leggo lo scontrino»): la fascia rossa
 * si vede qui, una volta; cambiando pagina non resta. incolla: il collegamento alla pagina con il testo da incollare
 * (al primo avvio la casella è già in questa pagina).
 */
function erroreLettura(ctx, { incolla = false } = {}) {
  const b = ctx.app?.bozza;
  if (b?.fase !== 'scelta' || !b.errore) return null;
  b.visto = true;
  return h('div', { class: 'fascia errore', role: 'alert' }, icona('avviso'),
    h('span', {}, b.errore, incolla ? [' ', link(ctx, '#/aggiungi', { class: 'collegamento-ampio' }, 'Incolla il testo')] : null));
}

/** Come in Casa: la chiave scade entro 7 giorni (o è scaduta). Qui resta finché non si rinnova. */
function avvisoChiave(ctx) {
  const g = giorniA(ctx.config?.scadenza);
  if (g === null || g > 7) return null;
  const testo = g < 0 ? 'La chiave di GitHub è scaduta: rinnovala per salvare.' : `La chiave di GitHub scade ${g ? `tra ${g} ${g === 1 ? 'giorno' : 'giorni'}` : 'oggi'}.`;
  return h('section', { class: 'avviso attenzione', role: 'status' },
    icona('avviso'), h('p', { class: 'avviso-testo' }, testo),
    bottone('Rinnova', () => ctx.vai('#/impostazioni'), { tipo: 'primario' }));
}

function avvisoDaAssegnare(ctx, prodotti) {
  const n = prodotti.length;
  return h('section', { class: 'avviso attenzione' },
    icona('avviso'),
    h('p', { class: 'avviso-testo' }, h('b', {}, n === 1 ? '1 prodotto' : `${n} prodotti`), ` ancora da assegnare.`),
    bottone('Assegna', () => apriDaAssegnare(ctx), { tipo: 'primario' }));
}

// ---------- il biglietto: chi deve a chi ----------

function biglietto(ctx, s, daAssegnare) {
  const ini = inizialiDi(ctx);
  const aperte = s.aperti.length;
  const ultimo = s.ultimoPareggio;
  const dopo = ultimo?.chiude ? ` dopo il pareggio del ${giornoMese(ultimo.data).replace(' ', NB)}` : '';

  if (!s.completo) {
    // nelle spese aperte ci sono prodotti senza padrone: prima si assegnano (proprio quelli), poi i conti
    const n = senzaPadroneNelleAperte(ctx, s).size;
    return h('section', { class: 'biglietto saldo', 'aria-labelledby': 'titolo-saldo' },
      h('div', { class: 'biglietto-testa' }, h('h2', { class: 'biglietto-etichetta', id: 'titolo-saldo' }, 'Chi deve a chi')),
      h('p', { class: 'saldo-frase' }, h('b', {}, 'Mancano dei prodotti da assegnare')),
      h('p', { class: 'biglietto-nota' }, `${aperte === 1 ? 'Nella spesa' : `Nelle ${aperte} spese`} da pareggiare ${n === 1 ? 'c\'è 1 prodotto' : `ci sono ${n} prodotti`} senza padrone: assegnal${n === 1 ? 'o' : 'i'} e il conto è fatto.`),
      bottone(n === 1 ? 'Assegna il prodotto' : `Assegna ${n} prodotti`, () => apriDaAssegnare(ctx, { soloAperte: true }), { tipo: 'chiaro', classe: 'grande' }));
  }

  const x = s.leiDeveALui;
  if (Math.abs(x) < 1) {
    return h('section', { class: 'biglietto saldo pari', 'aria-labelledby': 'titolo-saldo' },
      h('div', { class: 'biglietto-testa' },
        h('h2', { class: 'biglietto-etichetta', id: 'titolo-saldo' }, 'Chi deve a chi'),
        h('span', { class: 'saldo-persone', 'aria-hidden': 'true' }, disco('lui', ini.lui), icona('uguale'), disco('lei', ini.lei))),
      h('p', { class: 'saldo-cifra pari' }, 'Siete pari'),
      h('div', { class: 'biglietto-taglio', 'aria-hidden': 'true' }),
      h('p', { class: 'biglietto-nota' }, aperte
        ? `${aperte === 1 ? '1 spesa' : `${aperte} spese`} da pareggiare, ma tornano al centesimo.`
        : ultimo ? ['Nessuna spesa da pareggiare. Ultimo pareggio: ', h('b', {}, `${versoPareggio(ctx, ultimo)}, ${formatEuro(cent(ultimo.importo))}`), `, il ${giornoMese(ultimo.data)}.`] : 'Nessuna spesa da pareggiare.'));
  }

  const [deve, riceve] = x > 0 ? ['lei', 'lui'] : ['lui', 'lei'];
  // senza spese aperte resta solo quello che l'ultimo pareggio non ha pareggiato
  const quali = !ultimo?.chiude ? 'Su tutte le spese, togliendo i pareggi.'
    : aperte ? `Su ${aperte === 1 ? '1 spesa' : `${aperte} spese`}${dopo}.`
      : `Resta dal pareggio del ${giornoMese(ultimo.data).replace(' ', NB)}: nessuna spesa da pareggiare.`;
  const dettaglio = contoDettaglio(ctx, s);
  const apri = bottone(`Come si arriva a ${formatEuro(Math.abs(x))}`, (e) => {
    const b = e.currentTarget;
    const aperto = b.getAttribute('aria-expanded') === 'true';
    b.setAttribute('aria-expanded', aperto ? 'false' : 'true');
    dettaglio.hidden = aperto;
  }, { tipo: 'testo' });
  apri.setAttribute('aria-expanded', 'false');
  apri.setAttribute('aria-controls', 'conto-dettaglio');
  apri.append(icona('giu'));
  return h('section', { class: 'biglietto saldo', 'aria-labelledby': 'titolo-saldo' },
    h('div', { class: 'biglietto-testa' },
      h('h2', { class: 'biglietto-etichetta', id: 'titolo-saldo' }, 'Chi deve a chi'),
      h('span', { class: 'saldo-persone', 'aria-hidden': 'true' }, disco(deve, ini[deve]), icona('freccia'), disco(riceve, ini[riceve]))),
    // testo in linea (non flex): «X deve a Y» resta una frase sola, anche per chi la ascolta
    h('p', { class: 'saldo-frase' }, h('b', {}, ctx.nome(deve)), ' deve a ', h('b', {}, ctx.nome(riceve))),
    h('p', { class: 'saldo-cifra' }, formatEuro(Math.abs(x))),
    h('p', { class: 'biglietto-nota' }, quali),
    h('div', { class: 'biglietto-taglio', 'aria-hidden': 'true' }),
    bottone('Segna il pareggio', () => segnaPareggio(ctx, deve, riceve, Math.abs(x)), { tipo: 'chiaro', classe: 'grande' }),
    apri,
    dettaglio);
}

/** Quanto ha pagato ciascuno e qual è la sua parte, sulle spese aperte; sotto, quello rimasto dall'ultimo pareggio. */
function contoDettaglio(ctx, s) {
  const aperte = s.aperti.length > 0;
  const riportato = Math.abs(s.riportato) >= 1;
  const m = ctx.nome('lui'), l = ctx.nome('lei');
  const riga = (chi) => h('tr', {},
    h('td', {}, etichettaChi(ctx, chi)),
    h('td', {}, formatEuro(s.pagato[chi])),
    h('td', {}, formatEuro(s.parte[chi])));
  return h('div', { class: 'conto-dettaglio', id: 'conto-dettaglio', hidden: true },
    h('table', {},
      aperte ? h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, h('span', { class: 'nascosto' }, 'Chi')),
        h('th', { scope: 'col' }, 'Ha pagato'),
        h('th', { scope: 'col' }, 'La sua parte'))) : null,
      h('tbody', {},
        aperte ? [riga('lui'), riga('lei')] : null,
        riportato ? h('tr', {},
          h('td', { colspan: '2' }, s.riportato > 0 ? `${l} doveva ancora a ${m}` : `${m} doveva ancora a ${l}`),
          h('td', {}, formatEuro(Math.abs(s.riportato)))) : null)),
    h('p', {}, 'La parte di ciascuno è quello che è solo suo più metà del diviso. Chi ha pagato più della sua parte riceve la differenza.'));
}

// ---------- segnare un pareggio ----------

/**
 * Quello che resta dopo un pareggio di c centesimi dato da «da», in centesimi interi (> 0 lei deve a lui, < 0 il
 * contrario; come leiDeveALui). Il saldo può avere mezzi centesimi (metà del diviso): si arrotonda il valore assoluto e
 * si tiene il segno, così l'anteprima («Resta da dare…») e il resto salvato (poi il biglietto) dicono la stessa cifra.
 * Sotto il centesimo il pareggio è pieno.
 */
export function restoDopo(leiDeveALui, da, c) {
  const r = leiDeveALui - (da === 'lei' ? c : -c);
  return Math.abs(r) < 1 ? 0 : Math.sign(r) * Math.round(Math.abs(r));
}

/**
 * Il pareggio chiude le spese aperte; l'importo si può cambiare (quello che non si pareggia resta: resto).
 * Stessi dati di prima: { id, data, da, a, importo, nota?, chiude, resto }.
 */
export function segnaPareggio(ctx, da, a, cents) {
  const ini = inizialiDi(ctx);
  const adesso = saldoComplessivo(ctx.dati);
  const aperte = adesso.aperti.length;
  apriFoglio({
    titolo: 'Segna il pareggio',
    contenuto: (chiudi) => {
      const importo = h('input', { id: 'rimborso-importo', type: 'text', inputmode: 'decimal', value: formatNumero(cents), autocomplete: 'off', 'aria-describedby': 'rimborso-resto' });
      const oggi = ctx.ora ? ctx.ora() : new Date();
      const data = h('input', { id: 'rimborso-data', type: 'date', value: `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}-${String(oggi.getDate()).padStart(2, '0')}` });
      const nota = h('textarea', { id: 'rimborso-nota', rows: '2', maxlength: '300', placeholder: 'Per esempio: come vi siete pareggiati, o cosa compensa' });
      const resto = h('p', { class: 'resto', id: 'rimborso-resto', 'aria-live': 'polite' });
      const aggiornaResto = () => {
        const c = leggiImporto(importo.value);
        if (c == null || c <= 0) { resto.replaceChildren('Scrivi quanto, per esempio ', h('b', {}, formatNumero(cents)), '.'); return; }
        // lo stesso calcolo del resto che si salva: quello che «da» deve ancora (< 0: ha dato di più)
        const r = restoDopo(adesso.leiDeveALui, da, c);
        const ancora = da === 'lei' ? r : -r;
        if (!ancora) resto.replaceChildren(h('b', {}, 'Pareggio pieno: '), 'il saldo torna a zero.');
        else if (ancora > 0) resto.replaceChildren(h('b', {}, `Resta da dare ${formatEuro(ancora)}`), `: ${ctx.nome(da)} a ${ctx.nome(a)}, dal prossimo saldo.`);
        else resto.replaceChildren(h('b', {}, `${formatEuro(-ancora)} in più`), `: il prossimo saldo parte con ${ctx.nome(a)} che deve a ${ctx.nome(da)}.`);
      };
      importo.addEventListener('input', aggiornaResto);
      aggiornaResto();
      return h('form', {
        class: 'modulo', id: 'modulo-pareggio',
        onSubmit: (e) => {
          e.preventDefault();
          const c = leggiImporto(importo.value);
          if (!c || c <= 0) { messaggio('Scrivi un importo, per esempio 23,40', 'errore'); importo.focus(); return; }
          const testo = nota.value.trim();
          // il pareggio chiude le spese aperte adesso; quello che non si pareggia resta (resto, in euro: > 0 lei deve a lui),
          // arrotondato come nell'anteprima
          const ora = saldoComplessivo(ctx.dati);
          ctx.modifica('rimborso', {
            rimborso: {
              id: idCasuale(), data: data.value || new Date().toISOString().slice(0, 10), da, a, importo: euro(c),
              ...(testo ? { nota: testo } : {}), chiude: ora.aperti, resto: euro(restoDopo(ora.leiDeveALui, da, c)),
            },
          });
          chiudi();
          messaggio(`Segnato: ${ctx.nome(da)} ha dato ${formatEuro(c)} a ${ctx.nome(a)}`, 'ok');
        },
      },
      h('p', { class: 'riga-pagante' }, disco(da, ini[da]), icona('freccia'), disco(a, ini[a]),
        h('span', {}, h('b', {}, ctx.nome(da)), ' dà a ', h('b', {}, ctx.nome(a)))),
      h('div', { class: 'campo campo-grande' }, h('label', { for: 'rimborso-importo' }, 'Quanto'), h('div', { class: 'campo-euro' }, importo)),
      resto,
      h('div', { class: 'campo' }, h('label', { for: 'rimborso-data' }, 'Quando'), data),
      h('div', { class: 'campo' }, h('label', { for: 'rimborso-nota' }, 'Nota (facoltativa)'), nota,
        h('p', { class: 'aiuto' }, 'Anche se avete pareggiato in un altro modo: scrivetelo qui.')),
      h('p', { class: 'nota' }, aperte
        ? `Il pareggio chiude ${aperte === 1 ? 'la spesa aperta' : `le ${aperte} spese aperte`}: il saldo riparte da qui.`
        : 'Nessuna spesa aperta: il pareggio salda quello che restava dall\'ultimo, e il saldo riparte da qui.'));
    },
    piede: () => h('button', { type: 'submit', form: 'modulo-pareggio', class: 'bottone primario' }, 'Segna il pareggio'),
  });
}

// ---------- assegnare i prodotti senza padrone ----------

/** I prodotti senza padrone nelle spese aperte (quelli che fermano il conto): i nomi sullo scontrino. */
function senzaPadroneNelleAperte(ctx, s = saldoComplessivo(ctx.dati)) {
  const aperte = new Set(s.aperti);
  const nomi = new Set();
  for (const sc of ctx.dati.scontrini) {
    if (!aperte.has(sc.id)) continue;
    for (const a of sc.articoli) if (!a.chi && !ctx.dati.regole[a.nome]) nomi.add(a.nome);
  }
  return nomi;
}

/**
 * Un foglio con solo i prodotti da assegnare: tre dischi per ognuno, e la riga si spunta.
 * soloAperte: solo quelli delle spese da pareggiare (dal biglietto: sono quelli che mancano al conto).
 */
export function apriDaAssegnare(ctx, { soloAperte = false } = {}) {
  const tutti = daFare(ctx.dati).prodotti;
  const nelleAperte = soloAperte ? senzaPadroneNelleAperte(ctx) : null;
  const prodotti = nelleAperte ? tutti.filter((p) => nelleAperte.has(p.nome)) : tutti;
  if (!prodotti.length) { messaggio('Non c\'è niente da assegnare', 'ok'); return; }
  let restano = prodotti.length;
  apriFoglio({
    titolo: prodotti.length === 1 ? '1 prodotto da assegnare' : `${prodotti.length} prodotti da assegnare`,
    contenuto: (chiudi) => {
      const esito = h('p', { class: 'nota', 'aria-live': 'polite' }, 'La scelta vale per tutti gli scontrini, anche quelli che verranno.');
      const righe = prodotti.map((p) => {
        const li = h('li', { class: 'riga-articolo' },
          h('div', { class: 'articolo-apri', role: 'group', 'aria-label': leggibile(ctx, p.nome) },
            h('span', { class: 'a-nome' }, leggibile(ctx, p.nome)),
            h('span', { class: 'a-importo' }, formatEuro(p.cents)),
            h('span', { class: 'a-dettagli' }, h('span', { class: 'cassa' }, p.nome), ` · ${p.volte === 1 ? '1 volta' : `${p.volte} volte`}`)),
          sceltaChi({
            opzioni: opzioniChi(ctx, { brevi: true }), valore: null, etichetta: `Di chi è ${leggibile(ctx, p.nome)}`, daScegliere: true,
            onCambia: (chi) => {
              ctx.modifica('regola', { nome: p.nome, chi });
              if (!li.classList.contains('fatto')) restano -= 1;
              li.classList.add('fatto');
              if (!restano) {
                esito.textContent = 'Fatto: i conti sono pronti.';
                setTimeout(chiudi, 700);
              }
            },
          }));
        return li;
      });
      return [esito, h('ul', { class: 'elenco' }, righe)];
    },
  });
}

// ---------- le spese: da pareggiare, poi lo storico per mese con i pareggi ----------

function elencoSpese(ctx, s, pareggiate) {
  const { dati } = ctx;
  const aperte = new Set(s.aperti);
  const ordinati = [...dati.scontrini].sort((x, y) => y.data.localeCompare(x.data) || y.id.localeCompare(x.id));
  // la spesa appena salvata lampeggia una volta (1,8 s), anche se nel frattempo la pagina si ridisegna
  const appena = ctx.app?.ultimaAggiunta;
  const da = appena ? Date.now() - appena.quando : Infinity;
  const nuova = (x) => (appena && x.id === appena.id && da < 1800 ? da : null);
  const blocchi = [];

  const daPareggiare = ordinati.filter((x) => aperte.has(x.id));
  if (daPareggiare.length) {
    blocchi.push(h('section', { class: 'sezione', 'aria-labelledby': 't-aperte' },
      h('h2', { class: 'sezione-titolo', id: 't-aperte' }, h('span', {}, 'Da pareggiare'), h('span', { class: 'conta' }, daPareggiare.length === 1 ? '1 spesa' : `${daPareggiare.length} spese`)),
      h('ul', { class: 'elenco spese' }, daPareggiare.map((x) => rigaSpesa(ctx, x, pareggiate, { nuova: nuova(x) })))));
  }

  // storico: le altre spese e i pareggi, per mese (il pareggio va sopra le spese dello stesso giorno: le chiude)
  const voci = [
    ...ordinati.filter((x) => !aperte.has(x.id)).map((x) => ({ tipo: 'spesa', quando: x.data, x })),
    ...pareggiInOrdine(dati.rimborsi).map((r, i) => ({ tipo: 'pareggio', quando: `${r.data}T23:59:${String(i).padStart(2, '0')}`, r })),
  ].sort((p, q) => q.quando.localeCompare(p.quando));
  const perMese = new Map();
  for (const v of voci) {
    const m = v.quando.slice(0, 7);
    if (!perMese.has(m)) perMese.set(m, []);
    perMese.get(m).push(v);
  }
  for (const [m, lista] of perMese) {
    // l'intestazione conta e somma le spese che ha sotto (quelle aperte stanno in «Da pareggiare»; la spesa di tutto il
    // mese è nelle Statistiche)
    const spese = lista.filter((v) => v.tipo === 'spesa');
    const t = spese.length ? { n: spese.length, cents: spese.reduce((c, v) => c + analizzaScontrino(v.x, dati.regole, dati.metodi).totale, 0) } : null;
    blocchi.push(h('section', { class: 'sezione sezione-mese', 'aria-label': formatMese(m) },
      h('h2', { class: 'sezione-titolo' }, h('span', {}, formatMese(m)),
        t ? h('span', { class: 'conta' }, `${t.n === 1 ? '1 spesa' : `${t.n} spese`} · ${formatEuro(t.cents)}`) : null),
      h('ul', { class: 'elenco spese' }, lista.map((v) => (v.tipo === 'spesa' ? rigaSpesa(ctx, v.x, pareggiate, { nuova: nuova(v.x) }) : rigaPareggio(ctx, v.r))))));
  }
  // id t-storico: il vecchio indirizzo #/scontrini porta qui
  return h('div', { class: 'spese-tutte', id: 't-storico' }, blocchi);
}
