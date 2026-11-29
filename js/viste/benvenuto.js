// Primo avvio, come nell'app Casa:
//  - se la spesa non è ancora configurata: "Configura la spesa" (una volta sola, dal PC): chiave di GitHub + password;
//  - poi, su ogni telefono: "Entra" con la password.

import { h, scelta, bottone } from '../dom.js';
import { statoChiaveCifrata } from '../cifra.js';
import { moduloEntra, moduloConfigura, repoDati } from './password.js';

function sceltaPersona() {
  let chi = '';
  const elemento = h('div', {});
  const disegna = () => elemento.replaceChildren(scelta({
    opzioni: [{ valore: 'lui', testo: 'Lui', pallino: 'lui' }, { valore: 'lei', testo: 'Lei', pallino: 'lei' }],
    valore: chi || null, etichetta: 'Di chi è questo telefono',
    onCambia: (v) => {
      chi = v;
      disegna();
      elemento.querySelector('[aria-checked=true]')?.focus();
    },
  }));
  disegna();
  return { elemento, leggi: () => chi };
}

/** Entrare con la chiave di GitHub, senza password (per chi ce l'ha a portata di mano). */
function moduloChiave({ collega, persona }) {
  const token = h('input', { id: 'chiave-diretta', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'github_pat_…' });
  const esito = h('p', { class: 'esito', role: 'alert' });
  const invia = h('button', { type: 'submit', class: 'bottone secondario' }, 'Entra con la chiave');
  return h('form', {
    class: 'modulo',
    onSubmit: async (e) => {
      e.preventDefault();
      esito.textContent = '';
      if (!token.value.trim()) { esito.textContent = 'Incolla la chiave di GitHub.'; return; }
      if (!repoDati()) { esito.textContent = 'Apri l\'app dal suo indirizzo su GitHub Pages.'; return; }
      invia.disabled = true;
      try {
        await collega({ token: token.value.trim(), repo: repoDati(), ramo: 'main', chi: persona.leggi() });
      } catch (err) {
        esito.textContent = err.message || 'Non funziona.';
        invia.disabled = false;
      }
    },
  }, h('label', { for: 'chiave-diretta' }, 'Chiave di GitHub'), token, esito, invia);
}

export function vistaBenvenuto({ collega }) {
  const persona = sceltaPersona();
  const corpo = h('div', { class: 'benvenuto-corpo' }, h('div', { class: 'attesa-piccola' }, h('div', { class: 'girella', 'aria-hidden': 'true' })));

  const disegna = async () => {
    const stato = await statoChiaveCifrata();
    if (stato.errore) {
      corpo.replaceChildren(h('section', { class: 'scheda' },
        h('h2', { class: 'titolo-scheda' }, 'Sei senza rete'),
        h('p', {}, 'Per entrare la prima volta serve la connessione.'),
        bottone('Riprova', () => disegna(), { tipo: 'primario', icona: 'aggiorna' })));
      return;
    }
    if (stato.assente) {
      corpo.replaceChildren(h('section', { class: 'scheda' },
        h('h2', { class: 'titolo-scheda' }, 'Configura la spesa'),
        h('p', {}, 'Si fa una volta sola, dal PC. Incolla la chiave di GitHub e scegli la password della spesa: la chiave resta salvata solo cifrata con la password. Sui telefoni poi basta la password.'),
        h('span', { class: 'etichetta-campo' }, 'Di chi è questo dispositivo?'), persona.elemento,
        await moduloConfigura({ collega, sceltaChi: persona.leggi })));
      return;
    }
    corpo.replaceChildren(
      h('section', { class: 'scheda' },
        h('h2', { class: 'titolo-scheda' }, 'Entra'),
        h('p', {}, 'Scrivi la password della spesa: questo telefono se la ricorda.'),
        h('span', { class: 'etichetta-campo' }, 'Di chi è questo telefono?'), persona.elemento,
        moduloEntra({ blob: stato.blob, collega, sceltaChi: persona.leggi })),
      h('details', { class: 'scheda' },
        h('summary', {}, 'Altri modi per entrare'),
        h('p', {}, 'Con un link o un codice QR dall\'altro telefono: aprilo e basta. Oppure con la chiave di GitHub:'),
        moduloChiave({ collega, persona })));
  };
  disegna();

  return h('div', { class: 'benvenuto' },
    h('div', { class: 'marchio' }, h('img', { src: 'icone/icona-192.png', alt: '', width: '72', height: '72' }), h('h1', {}, 'Spesa')),
    h('p', { class: 'sotto' }, 'Chi ha preso cosa, quanto spende ciascuno, chi deve a chi: dagli scontrini Lidl Plus.'),
    corpo,
    h('p', { class: 'nota centro' }, 'La chiave resta cifrata. Le immagini degli scontrini non vengono caricate da nessuna parte.'));
}
