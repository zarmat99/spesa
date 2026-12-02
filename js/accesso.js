// Password della spesa: la logica dell'app Casa, senza interfaccia (l'aspetto sta in viste/ingresso.js).
//  - «Configura la spesa»: una volta sola, dal PC. Chiave di GitHub + password: la chiave resta salvata
//    solo cifrata con la password (chiave.json, accanto all'app).
//  - «La spesa è privata»: sui telefoni basta la password; il telefono se la ricorda.
//  - Impostazioni: «Cambia la password», «Rinnova la chiave».
// Ogni funzione restituisce la configurazione o rifiuta con un Error il cui message è quello da mostrare
// (campo: true se va riselezionata la password). I testi sono quelli di sempre.

import { cifra, decifra } from './cifra.js';
import { testoFile, Archivio } from './archivio.js';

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

/** I nomi brevi dei due repository, per i testi («su spesa e spesa-dati»). */
export function nomiRepo() {
  const app = (repoApp() || 'utente/spesa').split('/')[1];
  return { app, dati: `${app}-dati` };
}

/** Messaggio d'errore come in Casa, a partire dallo stato HTTP o dal tipo di errore. */
export function messaggioErrore(e, cosa = 'dati') {
  const { app, dati } = nomiRepo();
  const stato = e?.stato ?? ({ chiave: 401, permessi: 403, 'non-trovato': 404 })[e?.tipo];
  if (e instanceof TypeError || e?.tipo === 'rete' || !navigator.onLine) return 'Sei offline: riprova quando c\'è rete.';
  if (stato === 401) return 'La chiave non è valida o è scaduta.';
  if (stato === 403) return `La chiave non ha il permesso di scrivere (Contents: Read and write, su ${app} e ${dati}).`;
  if (stato === 404) return cosa === 'app' ? `La chiave non vede i repository ${app} e ${dati}.` : `La chiave non vede il repository ${dati}.`;
  return e?.message || 'Qualcosa è andato storto.';
}

const errore = (messaggio, extra = {}) => Object.assign(new Error(messaggio), extra);

// ---------- chiave.json ----------

/** Scrive chiave.json (la chiave cifrata) nel repository dell'app. */
async function salvaChiaveCifrata(token, contenuto) {
  const repo = repoApp();
  if (!repo) throw new Error('La spesa si configura dall\'app pubblicata su GitHub Pages.');
  const url = `https://api.github.com/repos/${repo}/contents/chiave.json`;
  const intestazioni = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const g = await fetch(`${url}?ref=main`, { headers: intestazioni, cache: 'no-store' });
  let sha;
  if (g.ok) sha = (await g.json()).sha;
  else if (g.status !== 404) throw Object.assign(new Error(`errore ${g.status}`), { stato: g.status });
  const p = await fetch(url, {
    method: 'PUT',
    headers: { ...intestazioni, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'La chiave per entrare nella spesa (cifrata con la password della spesa)',
      content: btoa(String.fromCharCode(...new TextEncoder().encode(testoFile(contenuto)))),
      branch: 'main',
      ...(sha ? { sha } : {}),
    }),
  });
  if (!p.ok) throw Object.assign(new Error(`errore ${p.status}`), { stato: p.status });
}

async function cifraESalva(config, password, scadenza) {
  const blob = await cifra({ t: config.token, r: config.repo, b: config.ramo || 'main' }, password, { scadenza: scadenza || '' });
  if ((await decifra(blob, password))?.t !== config.token) throw new Error('Controllo della cifratura non riuscito.');
  await salvaChiaveCifrata(config.token, blob);
}

/** La chiave apre il repository dei dati e ci può scrivere? Se no, il messaggio giusto. */
async function verificaDati(config) {
  try {
    await new Archivio(config).verifica();
  } catch (e) {
    throw errore(messaggioErrore(e, 'dati'));
  }
}

// ---------- le quattro azioni ----------

/**
 * «Configura la spesa» (anche «Rinnova la chiave»): prova la chiave sui dati, la cifra con la password e scrive chiave.json.
 * Restituisce { token, repo, ramo, scadenza }.
 */
export async function configura({ token, scadenza = '', password }) {
  const config = { token, repo: repoDati(), ramo: 'main', scadenza: scadenza || '' };
  await verificaDati(config);
  try {
    await cifraESalva(config, password, config.scadenza);
  } catch (e) {
    throw errore(messaggioErrore(e, 'app'));
  }
  return config;
}

/** «La spesa è privata»: la password apre chiave.json; la chiave deve vedere ancora i dati. */
export async function apri(blob, password) {
  const segreto = await decifra(blob, password);
  if (!segreto?.t) throw errore('Password sbagliata.', { campo: true });
  const config = { token: segreto.t, repo: segreto.r, ramo: segreto.b || 'main', scadenza: blob.scadenza || '' };
  await verificaDati(config);
  return config;
}

/** «Cambia la password»: la stessa chiave, cifrata con la password nuova. */
export async function cambiaPassword(config, password) {
  if (!config?.token) throw errore('Questo browser non ha la chiave: riaprilo con la password.');
  try {
    await cifraESalva(config, password, config.scadenza);
  } catch (e) {
    throw errore(messaggioErrore(e, 'app'));
  }
}

/** «Rinnova la chiave»: come configurare, con la chiave nuova. Restituisce la configurazione nuova. */
export const rinnova = configura;
