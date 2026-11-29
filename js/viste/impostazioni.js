// Impostazioni: nomi, carte, rimborsi, collegamento con GitHub, copia dei dati.

import { h, icona, bottone, conferma, messaggio, sezione, scelta, copia } from '../dom.js';
import { nomeMetodo } from '../modello.js';
import { formatEuro, formatGiorno, cent } from '../util.js';
import { salvaChi, cancellaTutto, linkCollegamento, testoFile } from '../archivio.js';
import { opzioniChi } from './comuni.js';
import { VERSIONE } from '../versione.js';
import { leggiChiaveCifrata } from '../cifra.js';
import { apriPreparaPassword } from './password.js';

export function vistaImpostazioni(ctx) {
  const { dati, archivio, config } = ctx;

  const nomi = sezione('Nomi', h('div', { class: 'scheda modulo griglia' },
    ['lui', 'lei'].map((k) => h('div', {},
      h('label', { for: `nome-${k}` }, k === 'lui' ? 'Lui' : 'Lei'),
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
    ? sezione('Soldi restituiti', h('ul', { class: 'lista scheda' }, [...dati.rimborsi].reverse().map((r) => h('li', { class: 'riga-impostazione' },
      h('div', { class: 'riga-principale' },
        h('span', {}, `${ctx.nome(r.da)} → ${ctx.nome(r.a)}`),
        h('span', { class: 'nota' }, formatGiorno(`${r.data}T00:00`, true))),
      h('span', { class: 'importo' }, formatEuro(cent(r.importo))),
      h('button', {
        type: 'button', class: 'bottone-icona', 'aria-label': 'Togli questo rimborso',
        onClick: async () => {
          if (await conferma({ titolo: 'Togliere il rimborso?', testo: `${ctx.nome(r.da)} → ${ctx.nome(r.a)}, ${formatEuro(cent(r.importo))}.`, si: 'Togli', pericolo: true })) {
            ctx.modifica('togliRimborso', { id: r.id });
          }
        },
      }, icona('cestino'))))))
    : null;

  const ultimo = archivio.ultimoAggiornamento ? archivio.ultimoAggiornamento.toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai';
  const collegamento = sezione('Collegamento', h('div', { class: 'scheda' },
    h('dl', { class: 'dati-tecnici' },
      h('dt', {}, 'Dati'), h('dd', {}, h('a', { href: `https://github.com/${config.repo}/tree/${config.ramo}/dati`, target: '_blank', rel: 'noopener' }, config.repo)),
      h('dt', {}, 'Aggiornati'), h('dd', {}, ultimo),
      h('dt', {}, 'Da salvare'), h('dd', {}, archivio.inAttesa ? `${archivio.inAttesa} modifiche` : 'niente')),
    h('div', { class: 'azioni colonna' },
      bottone('Aggiorna adesso', () => ctx.aggiorna(), { tipo: 'secondario', icona: 'aggiorna' }),
      h('a', { href: '#/collega', class: 'bottone secondario' }, icona('link'), h('span', {}, 'Collega un altro telefono')),
      bottone('Scollega questo telefono', async () => {
        const avviso = archivio.inAttesa ? ` Attenzione: ${archivio.inAttesa} modifiche non sono ancora su GitHub e andrebbero perse.` : '';
        const ok = await conferma({ titolo: 'Scollegare il telefono?', testo: `Tolgo la chiave e la copia dei dati da questo telefono. I dati su GitHub restano.${avviso}`, si: 'Scollega', pericolo: true });
        if (!ok) return;
        await cancellaTutto();
        location.hash = '';
        location.reload();
      }, { tipo: 'pericolo' }))));

  const statoPassword = h('p', { class: 'nota' }, 'Controllo…');
  leggiChiaveCifrata().then((blob) => {
    statoPassword.textContent = blob
      ? `Sui telefoni si entra con la password della spesa (impostata il ${blob.impostato ? formatGiorno(`${blob.impostato}T00:00`, true) : '—'}).`
      : 'Non c\'è ancora: preparala, così sui telefoni basta la password.';
  });
  const accesso = sezione('Password per entrare', h('div', { class: 'scheda' },
    statoPassword,
    h('div', { class: 'azioni colonna' },
      bottone('Prepara o cambia la password', () => apriPreparaPassword(config), { tipo: 'secondario', icona: 'link' }))));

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
    h('p', {}, 'Lettura del testo con Tesseract.js (licenza Apache 2.0). Codici QR con qrcode-generator di Kazuhiko Arase (licenza MIT).')));

  return h('div', { class: 'vista' }, nomi, telefono, carte, rimborsi, accesso, collegamento, copiaDati, info);
}

export function vistaCollega(ctx) {
  const base = location.origin + location.pathname;
  const link = linkCollegamento(base, ctx.config);
  const zona = h('div', { class: 'qr', hidden: true });
  const mostra = bottone('Mostra il codice', async () => {
    const { default: qrcode } = await import('../../vendor/qrcode/qrcode.mjs');
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    zona.replaceChildren(h('img', { src: qr.createDataURL(8, 3), alt: 'Codice QR per collegare un altro telefono', width: '260', height: '260' }));
    zona.hidden = false;
    mostra.hidden = true;
  }, { tipo: 'primario' });
  return h('div', { class: 'vista' },
    h('a', { href: '#/impostazioni', class: 'indietro' }, icona('indietro'), 'Impostazioni'),
    h('section', { class: 'scheda' },
      h('h2', { class: 'titolo-scheda' }, 'Collega un altro telefono'),
      h('p', {}, 'Il modo più semplice: sull\'altro telefono apri l\'app e scrivi la password della spesa. Senza password, usa il codice:'),
      h('ol', { class: 'passi' },
        h('li', {}, 'Mostra il codice qui sotto.'),
        h('li', {}, 'Inquadralo con la fotocamera dell\'altro telefono e apri il link.'),
        h('li', {}, 'Sul telefono nuovo: menu del browser → «Aggiungi a schermata Home» (o «Installa app»).')),
      h('p', { class: 'nota avviso-forte' }, icona('avviso'), 'Il codice contiene la chiave dei vostri dati: mostralo solo al telefono da collegare.'),
      mostra, zona,
      h('div', { class: 'azioni' }, bottone('Copia il link', async () => {
        messaggio(await copia(link) ? 'Link copiato: mandalo solo all\'altro telefono' : 'Non riesco a copiare', 'info', 4500);
      }, { tipo: 'secondario', icona: 'copia' }))));
}
