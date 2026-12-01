// Aggiungere uno scontrino dagli screenshot dell'app Lidl Plus (o dal testo incollato).
// Le immagini si leggono sul telefono; prima di salvare si controlla che tutto torni.

import { h, icona, bottone, apriFoglio, conferma, messaggio, sezione, scelta, pallino } from '../dom.js';
import { leggiScontrino, unisciRighe } from '../lettura.js';
import { allineaNomi, indovinaCategoria, nomeLeggibile, chiPagamento } from '../modello.js';
import { formatEuro, formatGiorno, cent, euro, leggiImporto, formatNumero } from '../util.js';
import { leggibile, opzioniChi } from './comuni.js';
import { chiDaLidl } from '../offerte.js';

const NB = ' '; // spazio che non va a capo

/** Per un prodotto mai visto: di chi è secondo la scelta fatta prima sul prodotto Lidl corrispondente, se c'è. */
const sceltaDaLidl = (ctx, a) => (ctx.dati.regole[a.nome] ? null : chiDaLidl(leggibile(ctx, a.nome), ctx.dati.regoleLidl));

export function vistaAggiungi(ctx) {
  const b = ctx.app.bozza;
  if (!b || b.fase === 'scelta') return faseScelta(ctx, b?.errore);
  if (b.fase === 'lettura') return faseLettura(ctx);
  return faseRevisione(ctx);
}

// ---------- 1. scelta ----------

function faseScelta(ctx, errore) {
  const input = h('input', {
    type: 'file', accept: 'image/*', multiple: true, id: 'scegli-foto', class: 'nascosto',
    onChange: (e) => { const files = [...e.target.files]; e.target.value = ''; leggiFoto(ctx, files); },
  });
  const testo = h('textarea', { id: 'testo-incollato', rows: '8', placeholder: 'Incolla qui il testo dello scontrino…', 'aria-label': 'Testo dello scontrino' });
  return h('div', { class: 'vista' },
    errore ? h('div', { class: 'banda errore', role: 'alert' }, icona('avviso'), h('span', {}, errore)) : null,
    h('section', { class: 'scheda aggiungi' },
      h('span', { class: 'aggiungi-segno', 'aria-hidden': 'true' }, icona('scontrini')),
      // "Aggiungi" è già nella testata: qui si dice da dove
      h('h2', { class: 'titolo-scheda' }, 'Dagli screenshot di Lidl Plus'),
      // i passi sono numerati dal CSS (cerchi con i numeri)
      h('ol', { class: 'passi' },
        h('li', {}, 'Nell\'app Lidl Plus apri lo scontrino.'),
        h('li', {}, 'Fai uno screenshot lungo, a scorrimento, oppure più screenshot di seguito, dall\'inizio alla fine.'),
        h('li', {}, 'Sceglili qui sotto.')),
      h('label', { for: 'scegli-foto', class: 'bottone primario grande', role: 'button', tabindex: '0', onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } } },
        icona('foto'), h('span', {}, 'Scegli gli screenshot')),
      input,
      h('p', { class: 'nota' }, 'Il testo si legge qui sul telefono: le immagini non vengono caricate da nessuna parte.')),
    h('details', { class: 'scheda' },
      h('summary', {}, 'Oppure incolla il testo dello scontrino'),
      h('div', { class: 'modulo' }, testo,
        h('div', { class: 'azioni' }, bottone('Leggi il testo', () => {
          const righe = testo.value.split(/\r?\n/);
          if (righe.filter((r) => r.trim()).length < 5) { messaggio('Incolla tutto il testo dello scontrino', 'errore'); return; }
          preparaBozza(ctx, righe, 'testo');
        }, { tipo: 'primario', icona: 'testo' })))));
}

async function leggiFoto(ctx, files) {
  if (!files.length) return;
  const bozza = { fase: 'lettura', avanzamento: { fase: 'Preparo il lettore di testo…', quota: 0 } };
  ctx.app.bozza = bozza;
  ctx.ridisegna();
  window.scrollTo(0, 0); // una fase nuova comincia dall'alto
  try {
    const { leggiImmagini } = await import('../ocr.js');
    const gruppi = await leggiImmagini(files, (av) => {
      bozza.avanzamento = av;
      aggiornaAvanzamento(av);
    });
    if (ctx.app.bozza !== bozza) return; // annullato
    preparaBozza(ctx, unisciRighe(gruppi), 'foto');
  } catch (e) {
    if (ctx.app.bozza !== bozza) return;
    console.error(e);
    ctx.app.bozza = { fase: 'scelta', errore: e.message || 'Non sono riuscito a leggere le immagini.' };
    ctx.ridisegna();
  }
}

// ---------- 2. lettura ----------

function faseLettura(ctx) {
  const av = ctx.app.bozza.avanzamento;
  return h('div', { class: 'vista' }, h('section', { class: 'scheda lettura' },
    h('h2', { class: 'titolo-scheda' }, 'Leggo lo scontrino'),
    h('div', { id: 'avanzamento', class: 'avanzamento', role: 'progressbar', 'aria-label': 'Lettura', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(av.quota * 100)) },
      h('div', { class: 'avanzamento-pieno', style: { width: `${Math.round(av.quota * 100)}%` } })),
    h('p', { id: 'avanzamento-testo' }, av.fase),
    h('p', { class: 'nota' }, 'La prima volta scarico il lettore di testo (circa 6 MB): poi resta sul telefono.'),
    h('div', { class: 'azioni fuori' }, bottone('Annulla', async () => {
      ctx.app.bozza = null;
      const { chiudiLettore } = await import('../ocr.js');
      chiudiLettore();
      ctx.ridisegna();
    }, { tipo: 'secondario' }))));
}

function aggiornaAvanzamento(av) {
  const barra = document.getElementById('avanzamento');
  if (!barra) return;
  const pct = Math.round(av.quota * 100);
  barra.setAttribute('aria-valuenow', String(pct));
  barra.firstChild.style.width = `${pct}%`;
  const t = document.getElementById('avanzamento-testo');
  if (t) t.textContent = av.fase;
}

// ---------- preparazione della bozza ----------

function preparaBozza(ctx, righe, fonte) {
  const { dati } = ctx;
  const prezziNoti = {};
  for (const s of dati.scontrini) for (const a of s.articoli) (prezziNoti[a.nome] ||= []).push(cent(a.prezzo_unitario));
  const carteNote = Object.keys(dati.metodi).map((k) => k.split(':')[1]).filter(Boolean);
  const esito = leggiScontrino(righe, { prezziNoti, carteNote, fonte });
  const noti = [...new Set([...Object.keys(dati.regole), ...Object.keys(dati.catalogo), ...dati.scontrini.flatMap((s) => s.articoli.map((a) => a.nome))])];
  const scontiNoti = dati.scontrini.flatMap((s) => s.articoli.flatMap((a) => a.sconti.map((x) => x.descrizione)));
  const cambi = allineaNomi(esito.scontrino, noti, scontiNoti);
  const documenti = new Set(righe.map((r) => (String(r).match(/DOCUMENTO\s*N\D{0,3}(\d{4})\s*-\s*(\d{4})/i) || []).slice(1, 3).join('-')).filter((x) => x.length === 9));
  ctx.app.bozza = {
    fase: 'revisione', fonte, ...esito, cambi, righe, documentiDiversi: documenti.size > 1,
    scelte: { righe: {} },
  };
  ricontrolla(ctx.app.bozza);
  ctx.ridisegna();
  // la revisione comincia dall'alto, con gli articoli nel primo schermo (anche dopo aver incollato il testo più in basso)
  window.scrollTo(0, 0);
}

/** Ricalcola netti, totali e controlli dopo ogni modifica a mano. */
function ricontrolla(b) {
  const s = b.scontrino;
  s.articoli.forEach((a, i) => {
    a.riga = i + 1;
    a.netto = euro(cent(a.importo) + a.sconti.reduce((t, x) => t + cent(x.importo), 0));
  });
  const somma = s.articoli.reduce((t, a) => t + cent(a.netto), 0);
  const pagato = s.pagamenti.reduce((t, p) => t + cent(p.importo), 0);
  const totale = s.totale == null ? null : cent(s.totale);
  b.controlli = {
    ...b.controlli, somma, pagato, totale,
    differenza: totale == null ? null : somma - totale,
    differenzaPagamenti: totale == null ? null : pagato - totale,
  };
  b.controlli.torna = b.controlli.differenza === 0;
  b.controlli.tornanoPagamenti = b.controlli.differenzaPagamenti === 0;
  const giorno = (s.data || '').slice(0, 10);
  s.id = `${giorno || 'senza-data'}_${s.documento || (totale != null ? `tot${totale}` : 'x')}`;
}

// ---------- 3. revisione ----------

function faseRevisione(ctx) {
  const b = ctx.app.bozza;
  const s = b.scontrino;
  const { dati } = ctx;
  const c = b.controlli;
  const esistente = dati.scontrini.find((x) => x.id === s.id);

  let banda;
  if (b.documentiDiversi) {
    banda = h('div', { class: 'banda errore', role: 'alert' }, icona('avviso'), h('span', {}, 'Sembrano screenshot di scontrini diversi: aggiungine uno alla volta.'));
  } else if (esistente) {
    banda = h('div', { class: 'banda attenzione', role: 'alert' }, icona('avviso'), h('span', {}, `Questo scontrino c'è già (${formatGiorno(esistente.data, true)}). `, h('a', { href: `#/scontrino/${encodeURIComponent(esistente.id)}` }, 'Aprilo')));
  } else if (c.torna && c.tornanoPagamenti) {
    banda = h('div', { class: 'banda ok', role: 'status' }, icona('ok'), h('span', {}, `Torna al centesimo: ${s.articoli.length} articoli, ${formatEuro(c.totale)}.`));
  } else {
    const parti = [];
    if (c.totale == null) parti.push('Non ho trovato il totale: scrivilo con «Correggi».');
    else {
      if (!c.torna) parti.push(`Gli articoli fanno ${formatEuro(c.somma)}, ma il totale stampato è ${formatEuro(c.totale)}.`);
      if (!c.tornanoPagamenti) parti.push(`I pagamenti fanno ${formatEuro(c.pagato)}.`);
      parti.push('Controlla gli importi toccando le righe.');
    }
    banda = h('div', { class: 'banda attenzione', role: 'alert' }, icona('avviso'), h('span', {}, parti.join(' ')));
  }

  const note = [
    ...(c.correzioni || []).map((x) => `Corretto ${x.nome}: ${formatNumero(x.da)} → ${formatNumero(x.a)} (${x.perche === 'totale' ? 'per far tornare il totale' : x.perche === 'pagamenti' ? 'per far tornare i pagamenti' : x.perche}).`),
    ...b.cambi.map((x) => `Letto "${x.letto}": è ${x.nome}.`),
    ...b.avvisi.map((a) => a.testo),
  ];

  const articoli = sezione(`Articoli (${s.articoli.length})`,
    h('ul', { class: 'lista scheda articoli revisione' }, s.articoli.map((a, i) => rigaArticolo(ctx, b, a, i))),
    h('div', { class: 'azioni fuori' }, bottone('Aggiungi una riga', () => modificaArticolo(ctx, b, null), { tipo: 'testo', icona: 'piu' })));

  // chi ha pagato lo dice finanze: qui solo gli importi da controllare e la persona a cui contano
  const pagamenti = sezione('Chi ha pagato', s.pagamenti.length
    ? h('ul', { class: 'lista scheda pagamento' }, s.pagamenti.map((p, i) => rigaPagamento(ctx, b, p, i)))
    : h('p', { class: 'nota fuori' }, 'Non ho trovato i pagamenti.'));

  const nuovi = s.articoli.filter((a) => !dati.regole[a.nome] && !b.scelte.righe[a.riga] && !sceltaDaLidl(ctx, a)).length;
  const salvabile = !esistente && !b.documentiDiversi && s.data && s.articoli.length && s.totale != null;

  // prima la fascia e i dati in una riga, poi gli articoli (il lavoro vero); "Ricomincia", che cancella la lettura,
  // in fondo e lontano da "Salva", che resta sempre in vista sopra la barra delle pagine
  return h('div', { class: 'vista' },
    banda,
    rigaDati(ctx, b),
    note.length ? h('details', { class: 'scheda note-lettura', open: !c.torna },
      // il numero resta attaccato all'ultima parola: "controllare (2)" non si spezza
      h('summary', {}, h('span', {}, `Cosa ho sistemato e cosa controllare${NB}`, h('span', { class: 'conta' }, `(${note.length})`))),
      h('ul', {}, note.map((n) => h('li', {}, n)))) : null,
    articoli,
    pagamenti,
    b.nonCapite?.length ? h('details', { class: 'scheda' },
      h('summary', {}, h('span', {}, `Righe che non ho capito${NB}`, h('span', { class: 'conta' }, `(${b.nonCapite.length})`))),
      h('ul', { class: 'testo-grezzo' }, b.nonCapite.map((r) => h('li', {}, r)))) : null,
    b.righe?.length ? h('details', { class: 'scheda' }, h('summary', {}, 'Testo letto'), h('pre', { class: 'testo-grezzo' }, b.righe.join('\n'))) : null,
    h('div', { class: 'in-fondo' }, bottone('Ricomincia', async () => {
      if (await conferma({ titolo: 'Ricominciare?', testo: 'La lettura di questo scontrino si perde.', si: 'Ricomincia', pericolo: true })) {
        ctx.app.bozza = null;
        ctx.ridisegna();
      }
    }, { tipo: 'pericolo', icona: 'aggiorna' })),
    h('div', { class: 'azioni in-fondo' },
      bottone(nuovi ? `Salva (${nuovi} da assegnare dopo)` : 'Salva lo scontrino', () => salva(ctx), { tipo: 'primario', disabilitato: !salvabile, icona: 'ok' })));
}

/** I dati dello scontrino in una riga (giorno e ora, documento, totale): si cambiano di rado, con "Correggi". */
function rigaDati(ctx, b) {
  const s = b.scontrino;
  const ora = (s.data || '').slice(11, 16);
  return h('section', { class: 'scheda bozza-riga', 'aria-label': 'Scontrino letto' },
    h('p', { class: 'forte' }, s.data ? `${formatGiorno(s.data, true)}${ora ? `, ${ora}` : ''}` : h('span', { class: 'manca' }, 'Data da scrivere')),
    h('p', { class: 'nota' },
      // "documento 0412‑0093" e "totale 25,92 €" non si spezzano (‑ è un trattino che non va a capo): si va a capo solo al punto
      s.documento ? [`documento${NB}`, h('span', { class: 'senza-a-capo' }, String(s.documento).replace(/-/g, '‑')), ' · '] : null,
      s.totale == null ? h('span', { class: 'manca' }, 'totale da scrivere') : `totale${NB}${formatEuro(cent(s.totale))}`),
    bottone('Correggi', () => correggiDati(ctx, b), { tipo: 'testo', icona: 'matita' }));
}

/** "Dati dello scontrino": i quattro campi di sempre (stessi id). Ogni cambio vale subito; "Fatto" chiude. */
function correggiDati(ctx, b) {
  const s = b.scontrino;
  apriFoglio({
    titolo: 'Dati dello scontrino',
    contenuto: (chiudi) => {
      // si legge sempre da tutti e quattro i campi: cambiare l'ora non riporta indietro la data appena cambiata
      const applica = () => {
        const giorno = data.value;
        s.data = giorno ? `${giorno}T${ora.value || '00:00'}` : null;
        s.documento = documento.value.trim() || null;
        const v = leggiImporto(totale.value);
        s.totale = v == null ? null : euro(v);
        ricontrolla(b);
        ctx.ridisegna();
      };
      // data e ora valgono anche a ogni "input": i selettori dei telefoni (Safari) cambiano il valore prima del "change"
      const data = h('input', { id: 'bozza-data', type: 'date', value: (s.data || '').slice(0, 10), onChange: applica, onInput: applica });
      const ora = h('input', { id: 'bozza-ora', type: 'time', value: (s.data || '').slice(11, 16), onChange: applica, onInput: applica });
      const documento = h('input', { id: 'bozza-doc', type: 'text', value: s.documento || '', placeholder: '0000-0000', autocomplete: 'off', onChange: applica });
      const totale = h('input', { id: 'bozza-totale', type: 'text', inputmode: 'decimal', value: s.totale == null ? '' : formatNumero(cent(s.totale)), autocomplete: 'off', onChange: applica });
      return h('form', { class: 'modulo', onSubmit: (e) => { e.preventDefault(); applica(); chiudi(); } },
        h('div', { class: 'modulo griglia' },
          h('div', {}, h('label', { for: 'bozza-data' }, 'Data'), data),
          h('div', {}, h('label', { for: 'bozza-ora' }, 'Ora'), ora),
          h('div', {}, h('label', { for: 'bozza-doc' }, 'Documento'), documento),
          h('div', {}, h('label', { for: 'bozza-totale' }, 'Totale'), h('div', { class: 'campo-euro' }, totale))),
        h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Fatto')));
    },
  });
}

function rigaArticolo(ctx, b, a, i) {
  const { regole } = ctx.dati;
  const regola = regole[a.nome] || null;
  const daLidl = sceltaDaLidl(ctx, a);
  const scelto = b.scelte.righe[a.riga] || regola || daLidl;
  const nuovo = !regola;
  const sconto = a.sconti.reduce((t, x) => t + cent(x.importo), 0);
  const corretto = (b.controlli.correzioni || []).some((x) => x.riga === a.riga || (x.nome || '').startsWith(a.nome));
  const sceltaChi = scelta({
    opzioni: opzioniChi(ctx, { brevi: true }), valore: scelto, etichetta: `Di chi è ${leggibile(ctx, a.nome)}`, piccola: true,
    onCambia: (chi) => { b.scelte.righe[a.riga] = chi; ctx.ridisegna(); },
  });
  // una riga nuova ancora senza scelta: tratteggio color attenzione
  if (nuovo && !scelto) sceltaChi.classList.add('da-scegliere');
  return h('li', { class: `${nuovo ? 'nuovo' : ''}${corretto ? ' corretto' : ''}` },
    h('button', { type: 'button', class: 'riga-tocco', onClick: () => modificaArticolo(ctx, b, i) },
      h('div', { class: 'riga-principale' },
        h('span', {}, leggibile(ctx, a.nome), nuovo ? h('span', { class: 'etichetta-nuovo' }, 'nuovo') : null),
        h('span', { class: 'nota' }, [
          a.nome,
          // quantità e prezzo non si spezzano a metà ("2 pz", "× 0,79")
          a.quantita !== 1 || a.unita === 'kg' ? `${a.unita === 'kg' ? `${a.quantita.toLocaleString('it-IT')}${NB}kg` : `${a.quantita}${NB}pz`} ×${NB}${formatNumero(cent(a.prezzo_unitario))}` : null,
          sconto ? `sconto${NB}${formatNumero(sconto).replace('-', '−')}` : null,
          daLidl && !b.scelte.righe[a.riga] ? 'scelto nei prodotti Lidl' : null,
        ].filter(Boolean).join(' · '))),
      h('span', { class: 'importo' }, formatEuro(cent(a.netto)))),
    sceltaChi);
}

function rigaPagamento(ctx, b, p, i) {
  const chi = chiPagamento(p, ctx.dati.metodi);
  const quanti = b.scontrino.pagamenti.length;
  return h('li', {},
    h('button', { type: 'button', class: 'riga-tocco', onClick: () => modificaPagamento(ctx, b, i) },
      h('div', { class: 'riga-principale' },
        h('span', {}, quanti > 1 ? `Pagamento ${i + 1}` : 'Pagamento'),
        h('span', { class: 'nota' }, 'tocca per correggere l\'importo')),
      h('span', { class: 'importo' }, formatEuro(cent(p.importo))),
      h('span', { class: `chip chi-${chi}` }, pallino(chi), ctx.nome(chi))));
}

/** Modifica (o aggiunge, se i è null) una riga dello scontrino. */
function modificaArticolo(ctx, b, i) {
  const s = b.scontrino;
  const a = i == null ? { riga: s.articoli.length + 1, nome: '', iva: null, quantita: 1, unita: 'pz', prezzo_unitario: 0, importo: 0, sconti: [], netto: 0 } : s.articoli[i];
  apriFoglio({
    titolo: i == null ? 'Nuova riga' : leggibile(ctx, a.nome),
    contenuto: (chiudi) => {
      const nome = h('input', { id: 'riga-nome', type: 'text', value: a.nome, autocomplete: 'off', autocapitalize: 'characters' });
      const importo = h('input', { id: 'riga-importo', type: 'text', inputmode: 'decimal', value: a.importo ? formatNumero(cent(a.importo)) : '' });
      const quantita = h('input', { id: 'riga-quantita', type: 'text', inputmode: 'decimal', value: String(a.quantita).replace('.', ',') });
      const sconti = a.sconti.map((x) => ({ descrizione: x.descrizione, campo: h('input', { type: 'text', inputmode: 'decimal', value: formatNumero(cent(x.importo)), 'aria-label': `Sconto ${x.descrizione}` }) }));
      return h('form', {
        class: 'modulo',
        onSubmit: (e) => {
          e.preventDefault();
          const v = leggiImporto(importo.value);
          if (!nome.value.trim() || v == null) { messaggio('Servono nome e importo', 'errore'); return; }
          const q = Number(quantita.value.replace(',', '.')) || 1;
          const nuovo = {
            ...a,
            nome: nome.value.trim().toUpperCase(),
            quantita: q,
            importo: euro(v),
            prezzo_unitario: euro(Math.round(v / q)),
            sconti: sconti.map((x) => ({ descrizione: x.descrizione, importo: euro(-Math.abs(leggiImporto(x.campo.value) || 0)) })).filter((x) => x.importo),
          };
          if (a.unita === 'kg') nuovo.prezzo_unitario = a.prezzo_unitario;
          if (i == null) s.articoli.push(nuovo); else s.articoli[i] = nuovo;
          ricontrolla(b);
          chiudi();
          ctx.ridisegna();
        },
      },
      h('label', { for: 'riga-nome' }, 'Nome sullo scontrino'), nome,
      // gli importi hanno l'euro dentro al campo, a destra
      h('div', { class: 'griglia' },
        h('div', {}, h('label', { for: 'riga-importo' }, 'Importo'), h('div', { class: 'campo-euro' }, importo)),
        h('div', {}, h('label', { for: 'riga-quantita' }, a.unita === 'kg' ? 'Chili' : 'Pezzi'), quantita)),
      sconti.length ? h('fieldset', {}, h('legend', {}, 'Sconti'), sconti.map((x) => h('label', { class: 'sconto' }, h('span', {}, x.descrizione), h('span', { class: 'campo-euro' }, x.campo)))) : null,
      h('div', { class: 'azioni' },
        i == null ? null : bottone('Togli la riga', () => { s.articoli.splice(i, 1); ricontrolla(b); chiudi(); ctx.ridisegna(); }, { tipo: 'pericolo', icona: 'cestino' }),
        h('button', { type: 'submit', class: 'bottone primario' }, 'Fatto')));
    },
  });
}

function modificaPagamento(ctx, b, i) {
  const p = b.scontrino.pagamenti[i];
  apriFoglio({
    titolo: b.scontrino.pagamenti.length > 1 ? `Pagamento ${i + 1}` : 'Pagamento',
    contenuto: (chiudi) => {
      const importo = h('input', { id: 'pagamento-importo', type: 'text', inputmode: 'decimal', value: formatNumero(cent(p.importo)) });
      return h('form', {
        class: 'modulo',
        onSubmit: (e) => {
          e.preventDefault();
          const v = leggiImporto(importo.value);
          if (v == null) { messaggio('Scrivi un importo', 'errore'); return; }
          p.importo = euro(v);
          ricontrolla(b);
          chiudi();
          ctx.ridisegna();
        },
      },
      h('label', { for: 'pagamento-importo' }, 'Importo'), h('div', { class: 'campo-euro' }, importo),
      h('div', { class: 'azioni' }, h('button', { type: 'submit', class: 'bottone primario' }, 'Fatto')));
    },
  });
}

// ---------- salvataggio ----------

async function salva(ctx) {
  const b = ctx.app.bozza;
  const { dati } = ctx;
  const c = b.controlli;
  if (!c.torna || !c.tornanoPagamenti) {
    const diff = !c.torna ? c.differenza : c.differenzaPagamenti;
    const ok = await conferma({
      titolo: 'I conti non tornano',
      testo: `C'è una differenza di ${formatEuro(Math.abs(diff))}. Puoi salvare lo stesso e correggere dopo, oppure controllare ancora le righe.`,
      si: 'Salva lo stesso', no: 'Controllo',
    });
    if (!ok) return;
  }
  const s = structuredClone(b.scontrino);
  s.fonte = b.fonte === 'testo' ? 'testo' : 'foto';
  s.aggiunto = new Date().toISOString();
  const regoleNuove = new Map();
  for (const a of s.articoli) {
    const regola = dati.regole[a.nome];
    const scelto = b.scelte.righe[a.riga] || (regola ? null : sceltaDaLidl(ctx, a));
    if (!regola) { if (scelto) regoleNuove.set(a.nome, scelto); } else if (scelto && scelto !== regola) a.chi = scelto;
  }
  // chi ha pagato non si sceglie qui: lo dice finanze (vedi chiPagamento)
  await ctx.modifica('aggiungiScontrino', { scontrino: s });
  for (const [nome, chi] of regoleNuove) await ctx.modifica('regola', { nome, chi });
  const giaNelCatalogo = new Set(Object.keys(dati.catalogo));
  for (const a of s.articoli) {
    if (giaNelCatalogo.has(a.nome)) continue;
    giaNelCatalogo.add(a.nome);
    await ctx.modifica('prodotto', { nome: a.nome, info: { nome: nomeLeggibile(a.nome), categoria: indovinaCategoria(a.nome, dati.catalogo) } });
  }

  ctx.app.bozza = null;
  messaggio('Scontrino aggiunto', 'ok');
  ctx.vai(`#/scontrino/${encodeURIComponent(s.id)}`);
}
