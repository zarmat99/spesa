// Impostazioni: nomi, carte, pareggi (con le note); password e chiave e "questo browser" come nell'app Casa; copia dei dati.

import { h, icona, bottone, conferma, messaggio, sezione, scelta, pallino } from '../dom.js';
import { nomeMetodo } from '../modello.js';
import { formatEuro, formatGiorno, cent } from '../util.js';
import { salvaChi, salvaConfig, cancellaTutto, testoFile } from '../archivio.js';
import { opzioniChi, apriNotaPareggio } from './comuni.js';
import { VERSIONE } from '../versione.js';
import { apriCambiaPassword, apriRinnovaChiave, dataLunga } from './password.js';

export function vistaImpostazioni(ctx) {
  const { dati, archivio, config } = ctx;

  // ognuno con il suo colore, lo stesso dei grafici: nell'app si vedono solo i nomi, mai "lui" e "lei"
  const COLORE = { lui: 'In blu', lei: 'In arancione' };
  const nomi = sezione('Nomi', h('div', { class: 'scheda modulo griglia' },
    ['lui', 'lei'].map((k) => h('div', {},
      h('label', { for: `nome-${k}`, class: 'etichetta-colore' }, pallino(k), h('span', {}, COLORE[k])),
      h('input', {
        id: `nome-${k}`, type: 'text', value: dati.persone[k].nome, autocomplete: 'off', maxlength: '20',
        onChange: (e) => {
          const nome = e.target.value.trim();
          if (!nome || nome === dati.persone[k].nome) return;
          ctx.modifica('persona', { chiave: k, nome });
          messaggio('Nome salvato', 'ok');
        },
      })))));

  const telefono = sezione('Questo telefono', h('div', { class: 'scheda' },
    h('p', {}, 'Di chi è? Serve a firmare le modifiche nella storia dei dati.'),
    scelta({
      opzioni: opzioniChi(ctx, { diviso: false }), valore: config.chi || null, etichetta: 'Di chi è questo telefono',
      onCambia: (chi) => { salvaChi(chi); config.chi = chi; archivio.chiScrive = ctx.nome(chi); ctx.ridisegna(); },
    })));

  const metodi = Object.entries(dati.metodi);
  const carte = sezione('Carte e buoni pasto', metodi.length
    ? h('ul', { class: 'lista scheda' }, metodi.map(([chiave, m]) => h('li', { class: 'riga-impostazione' },
      h('div', { class: 'riga-principale' }, h('span', {}, nomeMetodo(chiave, dati.metodi)), m.nota ? h('span', { class: 'nota' }, m.nota) : null),
      scelta({
        opzioni: opzioniChi(ctx, { diviso: false, brevi: true }), valore: m.chi || null, etichetta: `Di chi è ${nomeMetodo(chiave, dati.metodi)}`, piccola: true,
        onCambia: (chi) => ctx.modifica('padroneMetodo', { metodo: chiave, chi, nome: m.nome }),
      }))))
    : h('p', { class: 'nota fuori' }, 'Le carte compaiono quando aggiungi uno scontrino.'));

  const rimborsi = dati.rimborsi.length
    ? sezione('Pareggi', h('ul', { class: 'lista scheda pareggi' }, [...dati.rimborsi].reverse().map((r) => h('li', { class: 'riga-impostazione riga-pareggio' },
      h('div', { class: 'riga-principale' },
        h('span', {}, `${ctx.nome(r.da)} → ${ctx.nome(r.a)}`),
        h('span', { class: 'nota' }, formatGiorno(`${r.data}T00:00`, true)),
        r.nota ? h('span', { class: 'nota nota-pareggio' }, r.nota) : null),
      h('span', { class: 'importo' }, formatEuro(cent(r.importo))),
      h('div', { class: 'azioni-riga' },
        h('button', {
          type: 'button', class: 'bottone-icona', 'aria-label': r.nota ? 'Cambia la nota del pareggio' : 'Scrivi una nota sul pareggio',
          onClick: () => apriNotaPareggio(ctx, r),
        }, icona('matita')),
        h('button', {
          type: 'button', class: 'bottone-icona', 'aria-label': 'Togli questo pareggio',
          onClick: async () => {
            if (await conferma({ titolo: 'Togliere il pareggio?', testo: `${ctx.nome(r.da)} → ${ctx.nome(r.a)}, ${formatEuro(cent(r.importo))}.`, si: 'Togli', pericolo: true })) {
              ctx.modifica('togliRimborso', { id: r.id });
            }
          },
        }, icona('cestino')))))))
    : null;

  // ---- come in Casa: "Password e chiave" e "Questo browser" ----
  const scadenza = config.scadenza ? `La chiave scade il ${dataLunga(config.scadenza)}.` : 'La chiave non ha una scadenza scritta.';
  const accesso = sezione('Password e chiave', h('div', { class: 'scheda' },
    h('p', { class: 'nota' }, scadenza),
    h('div', { class: 'azioni colonna' },
      bottone('Cambia la password', () => apriCambiaPassword(config, () => messaggio('Password cambiata.', 'ok')), { tipo: 'secondario' }),
      bottone('Rinnova la chiave', () => apriRinnovaChiave((nuova) => {
        Object.assign(config, { token: nuova.token, scadenza: nuova.scadenza || '' });
        archivio.token = nuova.token;
        salvaConfig(config);
        messaggio('Chiave salvata.', 'ok');
        ctx.ridisegna();
      }), { tipo: 'secondario' }))));

  const browser = sezione('Questo browser', h('div', { class: 'scheda' },
    h('div', { class: 'azioni colonna' }, bottone('Scollega questo browser', async () => {
      if (archivio.inAttesa) {
        const ok = await conferma({ titolo: 'Ci sono modifiche non salvate', testo: `${archivio.inAttesa} modifiche non sono ancora su GitHub e andrebbero perse. Scollegare lo stesso?`, si: 'Scollega', pericolo: true });
        if (!ok) return;
      }
      await cancellaTutto();
      location.hash = '';
      location.reload();
    }, { tipo: 'pericolo' })),
    h('p', { class: 'nota' }, 'Toglie la chiave e i dati della spesa da questo browser: per riaprirla serve di nuovo la password. Nei repository non cambia niente.')));

  const ultimo = archivio.ultimoAggiornamento ? archivio.ultimoAggiornamento.toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai';
  const sincronia = sezione('Dati', h('div', { class: 'scheda' },
    h('dl', { class: 'dati-tecnici' },
      h('dt', {}, 'Repository'), h('dd', {}, h('a', { href: `https://github.com/${config.repo}/tree/${config.ramo}/dati`, target: '_blank', rel: 'noopener' }, config.repo)),
      h('dt', {}, 'Aggiornati'), h('dd', {}, ultimo),
      h('dt', {}, 'Da salvare'), h('dd', {}, archivio.inAttesa ? `${archivio.inAttesa} modifiche` : 'niente')),
    bottone('Aggiorna adesso', () => ctx.aggiorna(), { tipo: 'secondario', icona: 'aggiorna' })));

  const copiaDati = sezione('Copia dei dati', h('div', { class: 'scheda' },
    h('p', {}, 'Tutti i dati in un file solo, da tenere da parte.'),
    bottone('Scarica la copia', () => {
      const tutto = {};
      for (const [nome, d] of archivio.vista()) tutto[nome] = d;
      const blob = new Blob([testoFile(tutto)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `spesa-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }, { tipo: 'secondario' })));

  const info = sezione('Informazioni', h('div', { class: 'scheda testo-piccolo' },
    h('p', {}, `Spesa ${VERSIONE}. I dati stanno nel vostro repository privato su GitHub; le immagini degli scontrini si leggono sul telefono e non vengono caricate.`),
    h('p', {}, 'Lettura del testo con Tesseract.js (licenza Apache 2.0).')));

  return h('div', { class: 'vista' }, nomi, telefono, carte, rimborsi, accesso, browser, sincronia, copiaDati, info);
}
