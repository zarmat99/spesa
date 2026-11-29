// Primo avvio: si collega il telefono al repository privato dei dati con una chiave di GitHub.

import { h, icona, scelta, messaggio } from '../dom.js';

export function vistaBenvenuto({ collega }) {
  const proprietario = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '';
  const repoPredefinito = proprietario ? `${proprietario}/spesa-dati` : '';
  const nomeRepo = repoPredefinito.split('/')[1] || 'spesa-dati';
  const urlChiave = 'https://github.com/settings/personal-access-tokens/new'
    + `?name=${encodeURIComponent('Spesa (telefono)')}`
    + `&description=${encodeURIComponent(`App Spesa: legge e scrive i dati della spesa in ${nomeRepo}`)}`
    + '&expires_in=none&contents=write';

  let chi = '';
  const token = h('input', { id: 'chiave', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'github_pat_…', required: true });
  const repo = h('input', { id: 'repo', type: 'text', value: repoPredefinito, autocomplete: 'off', spellcheck: 'false', placeholder: 'utente/spesa-dati', required: true });
  const occhio = h('button', {
    type: 'button', class: 'bottone-icona', 'aria-label': 'Mostra la chiave', 'aria-pressed': 'false',
    onClick: () => {
      const vede = token.type === 'text';
      token.type = vede ? 'password' : 'text';
      occhio.setAttribute('aria-pressed', vede ? 'false' : 'true');
    },
  }, icona('occhio'));
  const esito = h('p', { class: 'esito', role: 'alert' });
  const invia = h('button', { type: 'submit', class: 'bottone primario grande' }, 'Collega');
  const sceltaChi = h('div', {});
  const disegnaChi = () => sceltaChi.replaceChildren(scelta({
    opzioni: [{ valore: 'lui', testo: 'Lui', pallino: 'lui' }, { valore: 'lei', testo: 'Lei', pallino: 'lei' }],
    valore: chi || null, etichetta: 'Di chi è questo telefono',
    onCambia: (v) => {
      chi = v;
      disegnaChi();
      sceltaChi.querySelector('[aria-checked=true]')?.focus();
    },
  }));
  disegnaChi();

  const modulo = h('form', {
    class: 'modulo',
    onSubmit: async (e) => {
      e.preventDefault();
      const t = token.value.trim();
      const r = repo.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
      if (!/^[\w.-]+\/[\w.-]+$/.test(r)) { esito.textContent = `Il repository va scritto come utente/nome, per esempio ${repoPredefinito || 'utente/spesa-dati'}.`; return; }
      invia.disabled = true;
      invia.textContent = 'Controllo…';
      esito.textContent = '';
      try {
        await collega({ token: t, repo: r, ramo: 'main', chi });
        messaggio('Telefono collegato', 'ok');
      } catch (err) {
        esito.textContent = err.message || 'Non funziona.';
        invia.disabled = false;
        invia.textContent = 'Collega';
      }
    },
  },
  h('label', { for: 'chiave' }, 'Chiave di GitHub'),
  h('div', { class: 'campo-con-bottone' }, token, occhio),
  h('label', { for: 'repo' }, 'Repository dei dati'), repo,
  h('span', { class: 'etichetta-campo' }, 'Di chi è questo telefono?'), sceltaChi,
  esito, invia);

  return h('div', { class: 'benvenuto' },
    h('div', { class: 'marchio' }, h('img', { src: 'icone/icona-192.png', alt: '', width: '72', height: '72' }), h('h1', {}, 'Spesa')),
    h('p', { class: 'sotto' }, 'Chi ha preso cosa, quanto spende ciascuno, chi deve a chi: dagli scontrini Lidl Plus.'),
    h('section', { class: 'scheda' },
      h('h2', { class: 'titolo-scheda' }, 'Collega questo telefono'),
      h('p', {}, 'Se hai un link o un codice QR dall\'altro telefono, aprilo e basta. Altrimenti, una volta sola:'),
      h('ol', { class: 'passi' },
        h('li', {}, h('a', { href: urlChiave, target: '_blank', rel: 'noopener' }, 'Crea la chiave su GitHub'), '. In «Repository access» scegli «Only select repositories» e poi ', h('strong', {}, nomeRepo), '. Il permesso «Contents: Read and write» è già scelto.'),
        h('li', {}, 'Premi «Generate token», copia la chiave e incollala qui sotto.')),
      modulo),
    h('p', { class: 'nota centro' }, 'La chiave resta su questo telefono. Le immagini degli scontrini non vengono caricate da nessuna parte.'));
}
