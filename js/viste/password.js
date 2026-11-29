// Accesso con password (come nell'app Casa): una volta sola si mette la chiave di GitHub e si genera
// la password; la chiave finisce cifrata in chiave.json, accanto all'app. Sui telefoni basta la password.

import { h, icona, bottone, scelta, apriFoglio, messaggio, copia } from '../dom.js';
import { cifra, decifra, generaPassword, bitPassword, leggiChiaveCifrata, normalizzaPassword } from '../cifra.js';
import { testoFile } from '../archivio.js';

/** Dove sta l'app su GitHub: utente.github.io/repo/ -> utente/repo. */
export function repoApp() {
  if (!location.hostname.endsWith('.github.io')) return null;
  const utente = location.hostname.split('.')[0];
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return repo ? `${utente}/${repo}` : null;
}

function campoPassword(id, attributi = {}) {
  const campo = h('input', { id, type: 'password', autocomplete: 'current-password', autocapitalize: 'none', spellcheck: 'false', ...attributi });
  const occhio = h('button', {
    type: 'button', class: 'bottone-icona', 'aria-label': 'Mostra la password', 'aria-pressed': 'false',
    onClick: () => {
      const vede = campo.type === 'text';
      campo.type = vede ? 'password' : 'text';
      occhio.setAttribute('aria-pressed', vede ? 'false' : 'true');
    },
  }, icona('occhio'));
  return { campo, involucro: h('div', { class: 'campo-con-bottone' }, campo, occhio) };
}

/** Modulo "Entra con la password" (schermata di benvenuto). */
export function moduloPassword({ collega, sceltaChi }) {
  const { campo, involucro } = campoPassword('password-spesa', { placeholder: 'parola-parola-parola-…' });
  const esito = h('p', { class: 'esito', role: 'alert' });
  const entra = h('button', { type: 'submit', class: 'bottone primario grande' }, 'Entra');
  return h('form', {
    class: 'modulo',
    onSubmit: async (e) => {
      e.preventDefault();
      if (!campo.value.trim()) { esito.textContent = 'Scrivi la password.'; return; }
      // il gestore delle password del telefono la può ricordare (utente "Spesa")
      entra.disabled = true;
      entra.textContent = 'Controllo…';
      esito.textContent = '';
      try {
        const blob = await leggiChiaveCifrata();
        if (!blob) throw new Error('L\'accesso con password non è ancora pronto. Entra con la chiave di GitHub, qui sotto, e preparalo.');
        const segreto = await decifra(blob, campo.value);
        if (!segreto?.t) throw new Error('Password sbagliata.');
        await collega({ token: segreto.t, repo: segreto.r, ramo: segreto.b || 'main', chi: sceltaChi() });
      } catch (err) {
        esito.textContent = err.message || 'Non funziona.';
        entra.disabled = false;
        entra.textContent = 'Entra';
      }
    },
  },
  h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'Spesa', hidden: true, 'aria-hidden': 'true', tabindex: '-1' }),
  h('label', { for: 'password-spesa' }, 'Password della spesa'), involucro, esito, entra);
}

/** Scrive chiave.json nel repository dell'app con la chiave data (serve il permesso di scrittura lì). */
async function salvaChiaveCifrata(token, contenuto) {
  const repo = repoApp();
  if (!repo) throw new Error('La password si può preparare solo dall\'app pubblicata su GitHub Pages.');
  const url = `https://api.github.com/repos/${repo}/contents/chiave.json`;
  const intestazioni = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  let sha;
  const g = await fetch(`${url}?ref=main`, { headers: intestazioni, cache: 'no-store' }).catch(() => null);
  if (!g) throw new Error('Sei senza rete.');
  if (g.ok) sha = (await g.json()).sha;
  else if (g.status === 401) throw new Error('La chiave di GitHub non funziona.');
  const testo = testoFile(contenuto);
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(testo)));
  const p = await fetch(url, {
    method: 'PUT',
    headers: { ...intestazioni, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Accesso con password: nuova chiave cifrata', content: b64, branch: 'main', ...(sha ? { sha } : {}) }),
  });
  if (p.status === 403 || p.status === 404) {
    throw new Error(`La chiave può scrivere solo nei dati. Per salvare la password deve poter scrivere anche in ${repo}: aggiungilo alla chiave su GitHub (Repository access) e riprova.`);
  }
  if (!p.ok) throw new Error(`GitHub ha risposto con un errore (${p.status}).`);
}

/**
 * Foglio "Prepara la password": genera (o fa scrivere) la password e salva la chiave cifrata.
 * config: { token, repo, ramo } della chiave da cifrare.
 */
export async function apriPreparaPassword(config) {
  const { PAROLE } = await import('../parole.js');
  let generata = generaPassword(PAROLE);
  let mia = false;
  apriFoglio({
    titolo: 'Password per entrare',
    contenuto: (chiudi) => {
      const corpo = h('div', { class: 'modulo' });
      const disegna = () => {
        const mostra = h('div', { class: 'password-generata', 'aria-live': 'polite' }, generata);
        const altro = campoPassword('password-mia', { autocomplete: 'new-password', placeholder: 'almeno 12 caratteri' });
        const ripeti = campoPassword('password-ripeti', { autocomplete: 'new-password' });
        const esito = h('p', { class: 'esito', role: 'alert' });
        const salva = h('button', { type: 'submit', class: 'bottone primario grande' }, 'Salva la password');
        corpo.replaceChildren(h('form', {
          class: 'modulo',
          onSubmit: async (e) => {
            e.preventDefault();
            let password = generata;
            if (mia) {
              password = altro.campo.value;
              if (normalizzaPassword(password).length < 12) { esito.textContent = 'Almeno 12 caratteri: meglio una frase di parole a caso.'; return; }
              if (normalizzaPassword(password) !== normalizzaPassword(ripeti.campo.value)) { esito.textContent = 'Le due password non sono uguali.'; return; }
            }
            salva.disabled = true;
            salva.textContent = 'Cifro e salvo…';
            esito.textContent = '';
            try {
              const blob = await cifra({ t: config.token, r: config.repo, b: config.ramo || 'main' }, password);
              const prova = await decifra(blob, password);
              if (prova?.t !== config.token) throw new Error('Controllo della cifratura non riuscito.');
              await salvaChiaveCifrata(config.token, blob);
              chiudi();
              apriFoglio({
                titolo: 'Password salvata',
                contenuto: () => h('div', { class: 'modulo' },
                  h('p', {}, 'Da qui a un paio di minuti, sui telefoni basta aprire l\'app e scrivere:'),
                  h('div', { class: 'password-generata' }, password),
                  h('p', { class: 'nota' }, 'Segnatela: senza password non si entra. Maiuscole e spazi al posto dei trattini vanno bene lo stesso.'),
                  bottone('Copia la password', async () => messaggio(await copia(password) ? 'Password copiata' : 'Non riesco a copiare'), { tipo: 'secondario', icona: 'copia' })),
              });
            } catch (err) {
              esito.textContent = err.message;
              salva.disabled = false;
              salva.textContent = 'Salva la password';
            }
          },
        },
        h('p', {}, 'La chiave di GitHub viene salvata cifrata con questa password, accanto all\'app. Sui telefoni poi basta la password: ogni telefono se la ricorda.'),
        scelta({
          opzioni: [{ valore: false, testo: 'Generata' }, { valore: true, testo: 'La scrivo io' }],
          valore: mia, etichetta: 'Che password',
          onCambia: (v) => { mia = v; disegna(); },
        }),
        mia
          ? h('div', { class: 'modulo' }, h('label', { for: 'password-mia' }, 'Password'), altro.involucro, h('label', { for: 'password-ripeti' }, 'Ripeti la password'), ripeti.involucro)
          : h('div', { class: 'modulo' }, mostra,
            h('p', { class: 'nota' }, `Cinque parole a caso: circa ${bitPassword(PAROLE)} bit, con 600.000 giri di PBKDF2 per ogni tentativo.`),
            h('div', { class: 'azioni fuori' },
              bottone('Generane un\'altra', () => { generata = generaPassword(PAROLE); disegna(); }, { tipo: 'secondario', icona: 'aggiorna' }),
              bottone('Copia', async () => messaggio(await copia(generata) ? 'Password copiata' : 'Non riesco a copiare'), { tipo: 'testo', icona: 'copia' }))),
        esito, salva));
      };
      disegna();
      return corpo;
    },
  });
}
