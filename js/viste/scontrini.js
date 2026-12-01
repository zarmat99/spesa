// Elenco degli scontrini e dettaglio di uno scontrino, con chi ha preso cosa e chi ha pagato.
// Chi ha pagato lo dice finanze (vedi chiPagamento): qui si vede solo la persona, mai la carta.

import { h, bottone, apriFoglio, conferma, messaggio, sezione, scelta, pallino } from '../dom.js';
import { analizzaScontrino, chiRiga, scontriniPareggiati } from '../modello.js';
import { barraParti, legenda } from '../grafici.js';
import { formatEuro, formatGiorno, formatOra, formatMese, formatQuantita, cent, dataDa } from '../util.js';
import { leggibile, opzioniChi, vuoto, rigaSpesa, pagantiDi, etichettaStato, dettagliAlimentari } from './comuni.js';

const NB = ' '; // spazio che non va a capo

export function vistaScontrini(ctx) {
  const { dati } = ctx;
  if (!dati.scontrini.length) {
    return h('div', { class: 'vista' }, vuoto('Ancora nessuno scontrino', null, h('a', { href: '#/aggiungi', class: 'bottone primario' }, 'Aggiungi uno scontrino')));
  }
  const ordinati = [...dati.scontrini].sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id));
  const perMese = new Map();
  for (const s of ordinati) {
    const m = s.data.slice(0, 7);
    if (!perMese.has(m)) perMese.set(m, []);
    perMese.get(m).push(s);
  }
  const pareggiate = scontriniPareggiati(dati.rimborsi);
  // la stessa riga delle ultime spese del riepilogo, con in più la barra di come si divide
  return h('div', { class: 'vista' }, [...perMese.entries()].map(([mese, lista]) => {
    const totale = lista.reduce((t, s) => t + cent(s.totale), 0);
    return h('section', { class: 'sezione' },
      h('h2', { class: 'titolo-sezione con-totale' }, h('span', {}, formatMese(mese)), h('span', {}, formatEuro(totale))),
      h('ul', { class: 'lista scheda scontrini' }, lista.map((s) => rigaSpesa(ctx, s, pareggiate, { barra: true }))));
  }));
}

// ---------- dettaglio ----------

/** "2 pz × 0,79 €", "0,742 kg × 8,90 €": la quantità e il prezzo non si spezzano a metà. null se è un pezzo solo. */
function quantitaPerPrezzo(riga) {
  if (riga.quantita === 1 && riga.unita !== 'kg') return null;
  return `${formatQuantita(riga.quantita, riga.unita).replace(' ', NB)} ×${NB}${formatEuro(cent(riga.prezzo_unitario))}`;
}

/** Sotto il nome: quantità, prezzo e sconto; altrimenti il nome sullo scontrino. "solo qui" se la riga ha una scelta sua. */
function dettagliRiga(riga) {
  const sconto = riga.sconti.reduce((t, x) => t + cent(x.importo), 0);
  // lo sconto con il segno meno vero (−), come le etichette degli sconti
  const pezzi = [quantitaPerPrezzo(riga), sconto ? `sconto${NB}${formatEuro(sconto).replace('-', '−')}` : null].filter(Boolean);
  if (!pezzi.length) return riga.chi ? `${riga.nome} · solo qui` : riga.nome;
  return [...pezzi, riga.chi ? 'solo qui' : null].filter(Boolean).join(' · ');
}

export function vistaScontrino(ctx, id) {
  const { dati } = ctx;
  const s = dati.scontrini.find((x) => x.id === id);
  if (!s) {
    return h('div', { class: 'vista' }, vuoto('Scontrino non trovato', 'Forse è stato tolto.', h('a', { href: '#/scontrini', class: 'bottone secondario' }, 'Torna agli scontrini')));
  }
  const a = analizzaScontrino(s, dati.regole, dati.metodi);
  const d = dataDa(s.data);
  const quando = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const intestazione = h('section', { class: 'scheda' },
    h('p', { class: 'etichetta' }, `${quando.charAt(0).toUpperCase()}${quando.slice(1)}, ${formatOra(s.data)}`),
    h('p', { class: 'cifra-eroe' }, formatEuro(a.totale)),
    h('p', { class: 'sotto' }, s.indirizzo || (s.negozio ? `Lidl, negozio ${s.negozio}` : 'Lidl'),
      // il numero del documento non si spezza al trattino (‑ che non va a capo)
      s.documento ? [' · documento ', h('span', { class: 'senza-a-capo' }, String(s.documento).replace(/-/g, '‑'))] : null),
    etichettaStato(s, scontriniPareggiati(dati.rimborsi), { tag: 'p', classe: 'nota', fine: '.' }),
    barraParti([
      { chi: 'lui', cents: a.proprio.lui, nome: ctx.nome('lui') },
      { chi: 'diviso', cents: a.diviso, nome: 'Diviso' },
      { chi: 'lei', cents: a.proprio.lei, nome: ctx.nome('lei') },
      { chi: 'nessuno', cents: a.nessuno, nome: 'Da assegnare' },
    ], { alta: true, descrizione: 'Divisione dello scontrino' }),
    legenda([
      { chi: 'lui', nome: ctx.nome('lui'), valore: formatEuro(a.parte.lui), nota: a.diviso ? `${formatEuro(a.proprio.lui)} suoi + ${formatEuro(a.diviso / 2)} del diviso` : null },
      { chi: 'diviso', nome: 'Diviso', valore: formatEuro(a.diviso) },
      { chi: 'lei', nome: ctx.nome('lei'), valore: formatEuro(a.parte.lei), nota: a.diviso ? `${formatEuro(a.proprio.lei)} suoi + ${formatEuro(a.diviso / 2)} del diviso` : null },
      ...(a.nessuno ? [{ chi: 'nessuno', nome: 'Da assegnare', valore: formatEuro(a.nessuno) }] : []),
    ]));

  // chi ha pagato: solo la persona e quanto (lo dice finanze: niente carte, niente domande)
  const pagamenti = sezione('Chi ha pagato', h('ul', { class: 'lista scheda pagato-da' }, pagantiDi(s, dati.metodi).map((x) => h('li', {},
    h('span', { class: `chip chi-${x.chi}` }, pallino(x.chi), ctx.nome(x.chi)),
    h('span', { class: 'importo' }, formatEuro(x.cents))))));

  // due fasce per riga: il nome con l'importo (sempre in colonna), sotto i dettagli con la persona
  const articoli = sezione(`Articoli (${s.articoli.length})`, h('ul', { class: 'lista scheda articoli' }, a.righe.map(({ riga, chi, cents }) => h('li', {},
    h('button', { type: 'button', class: 'riga-tocco', onClick: () => cambiaRiga(ctx, s, riga, cents) },
      h('div', { class: 'riga-principale' },
        h('span', {}, leggibile(ctx, riga.nome)),
        h('span', { class: 'nota' }, dettagliRiga(riga))),
      h('span', { class: 'importo' }, formatEuro(cents)),
      h('span', { class: `chip chi-${chi || 'nessuno'}` }, pallino(chi), chi ? (chi === 'diviso' ? 'Diviso' : ctx.nome(chi)) : 'Chi?'))))));

  const elimina = h('div', { class: 'in-fondo' }, bottone('Togli questo scontrino', async () => {
    const ok = await conferma({ titolo: 'Togliere lo scontrino?', testo: `Lo scontrino del ${formatGiorno(s.data, true)} (${formatEuro(a.totale)}) sparisce dai conti. Resta nella storia del repository, se serve recuperarlo.`, si: 'Togli', pericolo: true });
    if (!ok) return;
    await ctx.modifica('eliminaScontrino', { id: s.id });
    messaggio('Scontrino tolto', 'ok');
    ctx.vai('#/scontrini');
  }, { tipo: 'pericolo', icona: 'cestino' }));

  return h('div', { class: 'vista' }, intestazione, pagamenti, articoli, elimina);
}

function cambiaRiga(ctx, s, riga, cents) {
  const { regole } = ctx.dati;
  const regola = regole[riga.nome] || null;
  const attuale = chiRiga(riga, regole);
  apriFoglio({
    titolo: leggibile(ctx, riga.nome),
    contenuto: (chiudi) => h('div', { class: 'foglio-riga' }, h('div', { class: 'scelte-foglio' },
      h('p', { class: 'nota' }, `Sullo scontrino: ${[riga.nome, quantitaPerPrezzo(riga), formatEuro(cents)].filter(Boolean).join(' · ')}`),
      h('h3', {}, 'Sempre, in tutti gli scontrini'),
      scelta({
        opzioni: opzioniChi(ctx), valore: riga.chi ? null : regola, etichetta: 'Di chi è sempre',
        onCambia: (chi) => {
          ctx.modifica('regola', { nome: riga.nome, chi });
          if (riga.chi) ctx.modifica('chiRiga', { id: s.id, riga: riga.riga, chi: null });
          chiudi();
          messaggio(`${leggibile(ctx, riga.nome)}: ${chi === 'diviso' ? 'diviso' : `di ${ctx.nome(chi)}`}, sempre`, 'ok');
        },
      }),
      h('h3', {}, 'Solo in questo scontrino'),
      scelta({
        opzioni: opzioniChi(ctx), valore: riga.chi || null, etichetta: 'Di chi è solo qui',
        onCambia: (chi) => {
          ctx.modifica('chiRiga', { id: s.id, riga: riga.riga, chi: chi === regola ? null : chi });
          chiudi();
          messaggio(`Solo in questo scontrino: ${chi === 'diviso' ? 'diviso' : `di ${ctx.nome(chi)}`}`, 'ok');
        },
      }),
      h('p', { class: 'nota' }, '"Solo qui" cambia questa riga e lascia com\'è la regola per gli altri scontrini.'),
      riga.chi ? h('div', { class: 'azioni fuori' }, bottone(`Torna alla regola (${regola ? (regola === 'diviso' ? 'diviso' : ctx.nome(regola)) : 'da assegnare'})`, () => {
        ctx.modifica('chiRiga', { id: s.id, riga: riga.riga, chi: null });
        chiudi();
      }, { tipo: 'testo' })) : null,
      attuale ? null : h('p', { class: 'nota' }, 'Prodotto nuovo: scegli di chi è.')),
    // valori nutrizionali, allergeni e ingredienti dell'articolo
    dettagliAlimentari(ctx, { chiave: riga.nome })),
  });
}
