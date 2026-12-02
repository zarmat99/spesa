// Impostazioni: voi due (i nomi, con il loro colore), questo telefono, password e chiave e «questo browser»
// come nell'app Casa, i dati (aggiornare, scaricare la copia). I pareggi non stanno più qui: sono nei Conti,
// nell'elenco delle spese, dove si vedono, si annotano e si tolgono. Le carte non ci sono: chi ha pagato lo dice finanze.

import { h, icona, disco, conferma, messaggio, segmenti } from '../dom.js';
import { opzioniChi, inizialiDi } from './comuni.js';
import { apriCambiaPassword, apriRinnovaChiave, dataLunga, giorniA } from './ingresso.js';

/** Una voce a tutta riga: con la freccia se apre un foglio, con l'icona davanti se è un'azione. */
function voce(testo, onClick, { icona: ic = null, classe = '', valore = null } = {}) {
  return h('button', { type: 'button', class: `voce${classe ? ` ${classe}` : ''}`, onClick },
    ic ? icona(ic) : null, h('span', {}, testo), valore ? h('span', { class: 'voce-valore' }, valore) : null, ic || classe ? null : icona('avanti'));
}

export function vistaImpostazioni(ctx) {
  const { dati, config } = ctx;
  const ini = inizialiDi(ctx);
  const archivio = ctx.archivio;
  // senza dati (non si è riusciti a scaricarli) i nomi non si sanno: restano chiave, dati e browser
  const conDati = Boolean(archivio?.file?.size);

  // ognuno con il suo colore, lo stesso dei grafici: nell'app si vedono solo i nomi, mai «lui» e «lei»
  const COLORE = { lui: 'In blu', lei: 'In arancione' };
  const nomi = h('section', { class: 'gruppo', 'aria-labelledby': 't-nomi' },
    h('h2', { class: 'sezione-titolo', id: 't-nomi' }, 'Voi due'),
    h('div', { class: 'scheda nomi-persone' },
      ['lui', 'lei'].map((k) => h('div', { class: 'campo' },
        h('label', { for: `nome-${k}`, class: 'etichetta-colore' }, disco(k, ini[k], 'piccolo'), h('span', {}, COLORE[k])),
        h('input', {
          id: `nome-${k}`, type: 'text', value: dati.persone[k].nome, autocomplete: 'off', maxlength: '20',
          onChange: (e) => {
            const nome = e.target.value.trim();
            if (!nome || nome === dati.persone[k].nome) return;
            ctx.modifica('persona', { chiave: k, nome });
            messaggio('Nome salvato', 'ok');
          },
        })))),
    h('p', { class: 'nota-piccola' }, 'Le iniziali sui tre dischi (e il ½) vengono da questi nomi.'));

  const telefono = h('section', { class: 'gruppo', 'aria-labelledby': 't-telefono' },
    h('h2', { class: 'sezione-titolo', id: 't-telefono' }, 'Questo telefono'),
    h('div', { class: 'scheda' },
      h('p', { class: 'nota' }, 'Di chi è? Serve a firmare le modifiche nella storia dei dati.'),
      segmenti({
        opzioni: opzioniChi(ctx, { diviso: false }), valore: config.chi || null, etichetta: 'Di chi è questo telefono', persone: true,
        onCambia: (chi) => { ctx.salvaChi(chi); ctx.ridisegna(); },
      })));

  // ---- come in Casa: «Password e chiave» e «Questo browser» ----
  const g = giorniA(config.scadenza, ctx.ora ? ctx.ora() : new Date());
  const scadenza = config.scadenza
    ? (g != null && g <= 7 ? h('span', { class: 'manca' }, g < 0 ? `La chiave è scaduta il ${dataLunga(config.scadenza)}.` : `La chiave scade il ${dataLunga(config.scadenza)}: rinnovala.`) : `La chiave scade il ${dataLunga(config.scadenza)}.`)
    : 'La chiave non ha una scadenza scritta.';
  const accesso = h('section', { class: 'gruppo', 'aria-labelledby': 't-chiave' },
    h('h2', { class: 'sezione-titolo', id: 't-chiave' }, 'Password e chiave'),
    h('ul', { class: 'elenco' },
      h('li', {}, h('p', { class: 'riga-dato' }, h('span', {}, scadenza))),
      h('li', {}, voce('Cambia la password', () => apriCambiaPassword({ cambia: ctx.accesso.cambiaPassword, alFinire: () => messaggio('Password cambiata.', 'ok') }))),
      h('li', {}, voce('Rinnova la chiave', () => apriRinnovaChiave({
        nomi: ctx.accesso.nomi(),
        configura: async (d) => { await ctx.accesso.rinnova(d); messaggio('Chiave salvata.', 'ok'); ctx.ridisegna(); },
      })))));

  const ultimo = archivio?.ultimoAggiornamento ? archivio.ultimoAggiornamento.toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai';
  const inAttesa = archivio?.inAttesa || 0;
  const sincronia = h('section', { class: 'gruppo', 'aria-labelledby': 't-dati' },
    h('h2', { class: 'sezione-titolo', id: 't-dati' }, 'Dati'),
    h('ul', { class: 'elenco' },
      h('li', {}, h('p', { class: 'riga-dato' }, h('span', {}, 'Aggiornati'), h('span', {}, ultimo))),
      h('li', {}, h('p', { class: 'riga-dato' }, h('span', {}, 'Da salvare'), h('span', {}, inAttesa ? `${inAttesa} ${inAttesa === 1 ? 'modifica' : 'modifiche'}` : 'niente'))),
      h('li', {}, h('p', { class: 'riga-dato' }, h('span', {}, 'Repository'), h('a', { href: `https://github.com/${config.repo}/tree/${config.ramo || 'main'}/dati`, target: '_blank', rel: 'noopener' }, config.repo))),
      h('li', {}, voce('Aggiorna adesso', () => ctx.aggiorna(), { icona: 'aggiorna' })),
      h('li', {}, voce('Scarica la copia dei dati', () => ctx.scaricaCopia(), { icona: 'scarica' }))),
    h('p', { class: 'nota-piccola' }, 'La copia: tutti i dati in un file solo, da tenere da parte.'));

  const browser = h('section', { class: 'gruppo', 'aria-labelledby': 't-browser' },
    h('h2', { class: 'sezione-titolo', id: 't-browser' }, 'Questo browser'),
    h('ul', { class: 'elenco' },
      h('li', {}, voce('Scollega questo browser', async () => {
        if (inAttesa) {
          const ok = await conferma({ titolo: 'Ci sono modifiche non salvate', testo: `${inAttesa} modifiche non sono ancora su GitHub e andrebbero perse. Scollegare lo stesso?`, si: 'Scollega', pericolo: true });
          if (!ok) return;
        }
        ctx.scollega();
      }, { icona: 'offline', classe: 'pericolo' }))),
    h('p', { class: 'nota-piccola' }, 'Toglie la chiave e i dati della spesa da questo browser: per riaprirla serve di nuovo la password. Nei repository non cambia niente.'));

  // in fondo, in piccolo: versione e licenze (le licenze del carattere e dei dati chiedono di essere citate)
  const info = h('div', { class: 'testo-piccolo' },
    h('p', {}, `Spesa ${ctx.versione}. I dati stanno nel vostro repository privato su GitHub; le immagini degli scontrini si leggono sul telefono e non vengono caricate.`),
    h('p', {}, 'Lettura del testo con Tesseract.js (licenza Apache 2.0). Carattere Figtree (licenza SIL OFL 1.1).'),
    h('p', {}, 'Valori nutrizionali, ingredienti e allergeni da Open Food Facts (licenza ODbL); per gli alimenti senza etichetta, valori tipici dalla tabella Ciqual 2025 dell\'ANSES (Licence Ouverte 2.0).'));

  return h('div', { class: 'contenuto-impostazioni' }, conDati ? nomi : null, conDati ? telefono : null, accesso, sincronia, browser, info);
}
