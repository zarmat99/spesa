// Ingresso, con la logica delle pagine di Casa (l'aspetto è di Spesa 3):
//  - c'è chiave.json -> «La spesa è privata»: la password, e il telefono se la ricorda;
//    «Hai dimenticato la password?» porta a configurare di nuovo con la chiave;
//  - non c'è -> «Configura la spesa»: una volta sola, dal PC: chiave di GitHub, scadenza, password due volte.
// Qui c'è solo l'aspetto: il lavoro vero (cifrare, provare la chiave, scrivere chiave.json) lo fanno le funzioni
// passate da fuori (quelle di accesso.js, collegate da app.js). I testi e i messaggi d'errore sono quelli di Casa.

import { h, s, icona, apriFoglio, bottone } from '../dom.js';

export const MINIMO = 10;
const REGOLA = `Almeno ${MINIMO} caratteri; meglio una frase di parole a caso.`;

/** Giorni da oggi a una data «AAAA-MM-GG» (negativi se è passata), come in Casa. */
export function giorniA(data, oggi = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) return null;
  const o = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}-${String(oggi.getDate()).padStart(2, '0')}`;
  return Math.round((new Date(`${data}T12:00:00`) - new Date(`${o}T12:00:00`)) / 864e5);
}

export function dataLunga(data) {
  return new Date(`${data}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Il marchio: la borsa della spesa, metà blu e metà arancione (l'icona dell'app). */
export function marchio() {
  return h('div', { class: 'marchio' },
    h('span', { class: 'marchio-segno', 'aria-hidden': 'true' },
      s('svg', { viewBox: '0 0 48 48' },
        s('path', { d: 'M17 16v-3a7 7 0 0 1 14 0v3', fill: 'none', stroke: 'currentColor', 'stroke-width': '3.2', 'stroke-linecap': 'round' }),
        s('path', { d: 'M9.5 16h14.5v26H9.6a2 2 0 0 1-2-2.2L9.5 16Z', class: 'marchio-lui' }),
        s('path', { d: 'M24 16h14.5l1.9 23.8a2 2 0 0 1-2 2.2H24V16Z', class: 'marchio-lei' }))),
    h('h1', {}, 'Spesa'));
}

/** Etichetta corta e campo; la regola sotto; le password con l'occhio dentro al campo. */
function campo(id, etichetta, tipo = 'password', attributi = {}, aiuto = null) {
  const input = h('input', { id, type: tipo, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': aiuto ? `${id}-aiuto` : null, ...attributi });
  let corpo = input;
  if (tipo === 'password') {
    const occhio = h('button', {
      type: 'button', class: 'icona-bottone', 'aria-label': 'Mostra la password', 'aria-pressed': 'false',
      onClick: () => {
        const vede = input.type === 'text';
        input.type = vede ? 'password' : 'text';
        occhio.setAttribute('aria-pressed', vede ? 'false' : 'true');
      },
    }, icona('occhio'));
    corpo = h('div', { class: 'campo-con-bottone' }, input, occhio);
  }
  return { input, elemento: h('div', { class: 'campo' }, h('label', { for: id }, etichetta), corpo, aiuto ? h('p', { class: 'aiuto', id: `${id}-aiuto` }, aiuto) : null) };
}

/** Pulsante principale che mostra «Salvo…»/«Controllo…» mentre lavora, e un paragrafo per gli errori. */
function azione(testo) {
  const errore = h('p', { class: 'esito', role: 'alert', hidden: true });
  const pulsante = h('button', { type: 'submit', class: 'bottone primario grande' }, testo);
  return {
    errore, pulsante,
    occupato: (t) => { pulsante.disabled = true; pulsante.textContent = t; errore.hidden = true; },
    sbaglio: (msg, campoDaSelezionare) => {
      errore.textContent = msg;
      errore.hidden = false;
      pulsante.disabled = false;
      pulsante.textContent = testo;
      campoDaSelezionare?.select();
    },
  };
}

/**
 * «Configura la spesa» (o «Rinnova la chiave» dalle Impostazioni).
 * configura({ token, scadenza, password }) fa il lavoro e rifiuta con un Error il cui message è quello da mostrare.
 */
export function foglioConfigura({ rinnova = false, nomi = { app: 'spesa', dati: 'spesa-dati' }, configura }) {
  const chiave = campo('d-chiave', 'Chiave di GitHub', 'password', {}, `Contents in lettura e scrittura, su ${nomi.app} e ${nomi.dati}.`);
  const scadenza = campo('d-scadenza', 'La chiave scade il', 'date');
  const nuova = campo('d-nuova', 'Password della spesa', 'password', { autocomplete: 'new-password' }, REGOLA);
  const ripeti = campo('d-ripeti', 'Ripeti la password', 'password', { autocomplete: 'new-password' });
  const a = azione(rinnova ? 'Salva' : 'Configura e apri la spesa');
  return h('form', {
    class: 'modulo foglio-chiave',
    onSubmit: async (e) => {
      e.preventDefault();
      const token = chiave.input.value.trim();
      const password = nuova.input.value;
      if (!token) return a.sbaglio('Manca la chiave.');
      if (password.length < MINIMO) return a.sbaglio(`La password deve avere almeno ${MINIMO} caratteri.`);
      if (password !== ripeti.input.value) return a.sbaglio('Le due password non sono uguali.');
      a.occupato('Salvo…');
      try {
        await configura({ token, scadenza: scadenza.input.value || '', password });
      } catch (err) {
        return a.sbaglio(err.message);
      }
      return undefined;
    },
  },
  rinnova ? null : h('h2', {}, 'Configura la spesa'),
  h('p', { class: 'nota' }, 'Si fa una volta sola, dal PC. Incolla la chiave creata su ',
    h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'GitHub'),
    ' e scegli la password della spesa: la chiave resta salvata solo cifrata con la password. Sui telefoni poi basta la password.'),
  chiave.elemento, scadenza.elemento, nuova.elemento, ripeti.elemento,
  a.errore, a.pulsante);
}

/**
 * «La spesa è privata»: la password apre chiave.json.
 * apri(password) rifiuta con un Error (message da mostrare; campo: true se va riselezionata la password).
 */
export function foglioPrivata({ apri, dimenticata, motivo = null }) {
  const password = campo('d-password', 'Password', 'password', { autocomplete: 'current-password' });
  // motivo 'chiave': l'app è tornata qui perché GitHub ha rifiutato la chiave (401/404). Prima succedeva in silenzio.
  const perche = motivo === 'chiave'
    ? h('div', { class: 'fascia attenzione', role: 'alert' }, icona('avviso'),
      h('span', {}, 'GitHub non accetta più la chiave salvata: forse è scaduta o è stata revocata. Scrivi la password; se non basta, configura di nuovo con una chiave nuova.'))
    : null;
  const a = azione('Apri la spesa');
  const modulo = h('form', {
    class: 'modulo foglio-chiave',
    onSubmit: async (e) => {
      e.preventDefault();
      const p = password.input.value;
      if (!p) return undefined;
      a.occupato('Controllo…');
      try {
        await apri(p);
      } catch (err) {
        return a.sbaglio(err.message, err.campo ? password.input : null);
      }
      return undefined;
    },
  },
  h('h2', {}, icona('lucchetto'), 'La spesa è privata'),
  perche,
  h('p', { class: 'nota' }, 'Scrivi la password della spesa: questo telefono se la ricorda.'),
  // il gestore delle password del telefono la può ricordare (utente «Spesa»)
  h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'Spesa', hidden: true, 'aria-hidden': 'true', tabindex: '-1' }),
  password.elemento,
  a.errore, a.pulsante,
  h('p', { class: 'nota centro' }, 'Hai dimenticato la password? ',
    h('a', { href: '#', class: 'collegamento-ampio', onClick: (e) => { e.preventDefault(); dimenticata(); } }, 'Configura di nuovo con la chiave')));
  setTimeout(() => password.input.focus(), 50);
  return modulo;
}

/** La pagina d'ingresso: il marchio, la frase, la scheda (configura, privata o «sei offline»). */
export function vistaIngresso({ modo, configura, apri, nomi, riprova, motivo = null }) {
  const scheda = h('section', { class: 'scheda' });
  const mostraConfigura = () => scheda.replaceChildren(foglioConfigura({ nomi, configura }));
  const mostraPrivata = () => scheda.replaceChildren(foglioPrivata({ apri, dimenticata: mostraConfigura, motivo }));
  if (modo === 'configura') mostraConfigura();
  else if (modo === 'privata') mostraPrivata();
  else {
    scheda.replaceChildren(
      h('h2', {}, icona('offline'), 'Sei offline'),
      h('p', {}, 'Sei offline: riprova quando c\'è rete.'),
      bottone('Riprova', riprova, { tipo: 'primario', icona: 'aggiorna', classe: 'grande' }));
  }
  return h('div', { class: 'ingresso' },
    marchio(),
    h('p', { class: 'ingresso-frase' }, 'Chi ha preso cosa, quanto spende ciascuno, chi deve a chi: dagli scontrini Lidl Plus.'),
    scheda,
    h('p', { class: 'ingresso-piede' }, 'La chiave resta salvata solo cifrata. Le immagini degli scontrini non vengono caricate da nessuna parte.'));
}

/** «Cambia la password» (Impostazioni): stessa chiave, password nuova. cambia(password) rifiuta con un Error. */
export function apriCambiaPassword({ cambia, alFinire }) {
  apriFoglio({
    titolo: 'Cambia la password',
    contenuto: (chiudi) => {
      const nuova = campo('d-nuova', 'Nuova password', 'password', { autocomplete: 'new-password' }, REGOLA);
      const ripeti = campo('d-ripeti', 'Ripeti la nuova password', 'password', { autocomplete: 'new-password' });
      const a = azione('Cambia la password');
      return h('form', {
        class: 'modulo foglio-chiave',
        onSubmit: async (e) => {
          e.preventDefault();
          const password = nuova.input.value;
          if (password.length < MINIMO) return a.sbaglio(`La password deve avere almeno ${MINIMO} caratteri.`);
          if (password !== ripeti.input.value) return a.sbaglio('Le due password non sono uguali.');
          a.occupato('Salvo…');
          try { await cambia(password); } catch (err) { return a.sbaglio(err.message); }
          chiudi();
          return alFinire?.();
        },
      },
      h('p', { class: 'nota' }, 'La nuova password vale per tutti: gli altri telefoni che sono già aperti restano aperti; quelli nuovi la chiederanno.'),
      nuova.elemento, ripeti.elemento, a.errore, a.pulsante);
    },
  });
}

/** «Rinnova la chiave» (Impostazioni): lo stesso modulo di «Configura la spesa». */
export function apriRinnovaChiave({ nomi, configura }) {
  apriFoglio({
    titolo: 'Rinnova la chiave',
    contenuto: (chiudi) => foglioConfigura({ rinnova: true, nomi, configura: async (dati) => { await configura(dati); chiudi(); } }),
  });
}
