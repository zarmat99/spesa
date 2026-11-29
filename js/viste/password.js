// Accesso con password, come nell'app Casa.
// Una volta sola, dal PC: si incolla la chiave di GitHub e si sceglie la password della spesa;
// la chiave viene salvata cifrata con la password in chiave.json, accanto all'app.
// Sui telefoni poi basta la password: ognuno se la ricorda.

import { h, icona, bottone, apriFoglio, messaggio, copia } from '../dom.js';
import { cifra, decifra, generaPassword, normalizzaPassword } from '../cifra.js';
import { testoFile, Archivio } from '../archivio.js';

const MINIMO = 10;

/** Dove sta l'app su GitHub: utente.github.io/repo/ -> utente/repo. */
export function repoApp() {
  if (window.__repoApp) return window.__repoApp; // solo per i collaudi
  if (!location.hostname.endsWith('.github.io')) return null;
  const utente = location.hostname.split('.')[0];
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return repo ? `${utente}/${repo}` : null;
}

/** Repository dei dati: accanto a quello dell'app, con "-dati" in fondo. */
export function repoDati() {
  const app = repoApp();
  return app ? `${app}-dati` : '';
}

/** Link per creare la chiave su GitHub, con i campi già compilati. */
export function linkNuovaChiave() {
  const [utente = '', app = 'spesa'] = (repoApp() || '').split('/');
  return 'https://github.com/settings/personal-access-tokens/new'
    + `?name=${encodeURIComponent('Spesa')}`
    + `&description=${encodeURIComponent(`App Spesa: dati in ${app}-dati, password in ${app}`)}`
    + `${utente ? `&target_name=${encodeURIComponent(utente)}` : ''}&expires_in=none&contents=write`;
}

function campoSegreto(id, attributi = {}, etichettaOcchio = 'Mostra la password') {
  const campo = h('input', { id, type: 'password', autocapitalize: 'none', spellcheck: 'false', autocomplete: 'off', ...attributi });
  const occhio = h('button', {
    type: 'button', class: 'bottone-icona', 'aria-label': etichettaOcchio, 'aria-pressed': 'false',
    onClick: () => {
      const vede = campo.type === 'text';
      campo.type = vede ? 'password' : 'text';
      occhio.setAttribute('aria-pressed', vede ? 'false' : 'true');
    },
  }, icona('occhio'));
  return { campo, involucro: h('div', { class: 'campo-con-bottone' }, campo, occhio) };
}

// ---------- entrare con la password ----------

/** Modulo "Entra": la password apre chiave.json e collega il telefono. */
export function moduloEntra({ blob, collega, sceltaChi }) {
  const { campo, involucro } = campoSegreto('password-spesa', { autocomplete: 'current-password', placeholder: 'la password della spesa' });
  const esito = h('p', { class: 'esito', role: 'alert' });
  const entra = h('button', { type: 'submit', class: 'bottone primario grande' }, 'Entra');
  return h('form', {
    class: 'modulo',
    onSubmit: async (e) => {
      e.preventDefault();
      if (!campo.value.trim()) { esito.textContent = 'Scrivi la password.'; return; }
      entra.disabled = true;
      entra.textContent = 'Controllo…';
      esito.textContent = '';
      try {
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
  // il gestore delle password del telefono la può ricordare (utente "Spesa")
  h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'Spesa', hidden: true, 'aria-hidden': 'true', tabindex: '-1' }),
  h('label', { for: 'password-spesa' }, 'Password della spesa'), involucro, esito, entra);
}

// ---------- salvare la chiave cifrata ----------

/** Scrive chiave.json nel repository dell'app: la chiave deve poterci scrivere (come in Casa). */
async function salvaChiaveCifrata(token, contenuto) {
  const repo = repoApp();
  if (!repo) throw new Error('La password si imposta dall\'app pubblicata su GitHub Pages.');
  const url = `https://api.github.com/repos/${repo}/contents/chiave.json`;
  const intestazioni = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const g = await fetch(`${url}?ref=main`, { headers: intestazioni, cache: 'no-store' }).catch(() => null);
  if (!g) throw new Error('Sei senza rete.');
  let sha;
  if (g.ok) sha = (await g.json()).sha;
  else if (g.status === 401) throw new Error('La chiave di GitHub non funziona.');
  const testo = testoFile(contenuto);
  const p = await fetch(url, {
    method: 'PUT',
    headers: { ...intestazioni, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Password della spesa: chiave di GitHub cifrata',
      content: btoa(String.fromCharCode(...new TextEncoder().encode(testo))),
      branch: 'main',
      ...(sha ? { sha } : {}),
    }),
  }).catch(() => null);
  if (!p) throw new Error('Sei senza rete.');
  if (p.status === 403 || p.status === 404) {
    throw new Error(`Questa chiave non può scrivere in ${repo}. Su GitHub, nella chiave, scegli tutti e due i repository: ${repo.split('/')[1]} e ${repo.split('/')[1]}-dati, con «Contents: Read and write».`);
  }
  if (!p.ok) throw new Error(`GitHub ha risposto con un errore (${p.status}).`);
}

// ---------- scegliere la password ----------

/**
 * Campi "password" e "ripeti", con il pulsante che ne propone una a caso.
 * Restituisce { elemento, leggi() } dove leggi() lancia un errore se non va.
 */
async function sceltaPassword() {
  const { PAROLE } = await import('../parole.js');
  const nuova = campoSegreto('password-nuova', { autocomplete: 'new-password', placeholder: `almeno ${MINIMO} caratteri` });
  const ripeti = campoSegreto('password-ripeti', { autocomplete: 'new-password' });
  const proposta = h('p', { class: 'nota', 'aria-live': 'polite' });
  const elemento = h('div', { class: 'modulo' },
    h('label', { for: 'password-nuova' }, `Password della spesa (almeno ${MINIMO} caratteri; meglio una frase di parole a caso)`),
    nuova.involucro,
    h('label', { for: 'password-ripeti' }, 'Ripeti la password'),
    ripeti.involucro,
    h('div', { class: 'azioni fuori' }, bottone('Proponimene una', () => {
      const p = generaPassword(PAROLE);
      nuova.campo.value = p;
      ripeti.campo.value = p;
      nuova.campo.type = 'text';
      ripeti.campo.type = 'text';
      proposta.textContent = 'Proposta: cinque parole a caso. Puoi cambiarla come vuoi. Segnatela.';
    }, { tipo: 'testo', icona: 'aggiorna' })),
    proposta);
  const leggi = () => {
    const p = nuova.campo.value;
    if (normalizzaPassword(p).length < MINIMO) throw new Error(`La password deve avere almeno ${MINIMO} caratteri.`);
    if (normalizzaPassword(p) !== normalizzaPassword(ripeti.campo.value)) throw new Error('Le due password non sono uguali.');
    return p;
  };
  return { elemento, leggi };
}

/** Cifra la chiave con la password, controlla e salva chiave.json. */
async function cifraESalva(config, password) {
  const blob = await cifra({ t: config.token, r: config.repo, b: config.ramo || 'main' }, password);
  const prova = await decifra(blob, password);
  if (prova?.t !== config.token) throw new Error('Controllo della cifratura non riuscito.');
  await salvaChiaveCifrata(config.token, blob);
}

/** Schermata "Configura la spesa": si fa una volta sola, dal PC (come in Casa). */
export async function moduloConfigura({ collega, sceltaChi }) {
  const chiave = campoSegreto('chiave', { placeholder: 'github_pat_…' }, 'Mostra la chiave');
  const password = await sceltaPassword();
  const esito = h('p', { class: 'esito', role: 'alert' });
  const salva = h('button', { type: 'submit', class: 'bottone primario grande' }, 'Salva ed entra');
  const app = (repoApp() || 'utente/spesa').split('/')[1];
  return h('form', {
    class: 'modulo',
    onSubmit: async (e) => {
      e.preventDefault();
      esito.textContent = '';
      try {
        const token = chiave.campo.value.trim();
        if (!token) throw new Error('Incolla la chiave di GitHub.');
        const p = password.leggi();
        salva.disabled = true;
        salva.textContent = 'Controllo la chiave…';
        const config = { token, repo: repoDati(), ramo: 'main' };
        await new Archivio(config).verifica();
        salva.textContent = 'Cifro e salvo…';
        await cifraESalva(config, p);
        await collega({ ...config, chi: sceltaChi() });
        messaggio('Fatto: da adesso sui telefoni basta la password', 'ok', 6000);
      } catch (err) {
        esito.textContent = err.message || 'Non funziona.';
        salva.disabled = false;
        salva.textContent = 'Salva ed entra';
      }
    },
  },
  h('ol', { class: 'passi' },
    h('li', {}, h('a', { href: linkNuovaChiave(), target: '_blank', rel: 'noopener' }, 'Crea la chiave su GitHub'),
      ' (o usa quella che hai): in «Repository access» scegli «Only select repositories» e poi ', h('strong', {}, app), ' e ', h('strong', {}, `${app}-dati`), '. «Contents: Read and write» è già scelto.'),
    h('li', {}, 'Incolla la chiave qui sotto e scegli la password della spesa.')),
  h('label', { for: 'chiave' }, `Chiave di GitHub (Contents in lettura e scrittura su ${app} e ${app}-dati)`),
  chiave.involucro,
  password.elemento,
  esito, salva);
}

/** Foglio "Cambia la password" (Impostazioni): stessa chiave, password nuova. */
export async function apriCambiaPassword(config) {
  const password = await sceltaPassword();
  apriFoglio({
    titolo: 'Cambia la password',
    contenuto: (chiudi) => {
      const esito = h('p', { class: 'esito', role: 'alert' });
      const salva = h('button', { type: 'submit', class: 'bottone primario grande' }, 'Salva la password');
      return h('form', {
        class: 'modulo',
        onSubmit: async (e) => {
          e.preventDefault();
          esito.textContent = '';
          try {
            const p = password.leggi();
            salva.disabled = true;
            salva.textContent = 'Cifro e salvo…';
            await cifraESalva(config, p);
            chiudi();
            messaggio('Password cambiata: sui telefoni nuovi vale quella nuova', 'ok', 6000);
          } catch (err) {
            esito.textContent = err.message;
            salva.disabled = false;
            salva.textContent = 'Salva la password';
          }
        },
      },
      h('p', {}, 'La chiave di GitHub resta la stessa: cambia solo la password che la apre. I telefoni già collegati non se ne accorgono.'),
      password.elemento, esito, salva,
      h('div', { class: 'azioni fuori' }, bottone('Copia la password', async () => {
        try { messaggio(await copia(password.leggi()) ? 'Password copiata' : 'Non riesco a copiare'); } catch (err) { messaggio(err.message, 'errore'); }
      }, { tipo: 'testo', icona: 'copia' })));
    },
  });
}
