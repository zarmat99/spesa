// Password della spesa: stessa logica, stessi fogli e stessi testi dell'app Casa.
//  - "Configura la spesa": una volta sola, dal PC. Chiave di GitHub + password: la chiave resta salvata
//    solo cifrata con la password (chiave.json, accanto all'app).
//  - "La spesa è privata": sui telefoni basta la password; il telefono se la ricorda.
//  - Impostazioni: "Cambia la password", "Rinnova la chiave", "Scollega questo browser".

import { h, apriFoglio, icona } from '../dom.js';
import { cifra, decifra } from '../cifra.js';
import { testoFile, Archivio } from '../archivio.js';

export const MINIMO = 10;
const REGOLA = `Almeno ${MINIMO} caratteri; meglio una frase di parole a caso.`;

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

const nomi = () => {
  const app = (repoApp() || 'utente/spesa').split('/')[1];
  return { app, dati: `${app}-dati` };
};

/** Giorni da oggi a una data "AAAA-MM-GG" (negativi se è passata), come in Casa. */
export function giorniA(data) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) return null;
  const oggi = new Date().toISOString().slice(0, 10);
  return Math.round((new Date(`${data}T12:00:00`) - new Date(`${oggi}T12:00:00`)) / 864e5);
}

export function dataLunga(data) {
  return new Date(`${data}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Messaggio d'errore come in Casa, a partire dallo stato HTTP o dal tipo di errore. */
export function messaggioErrore(e, cosa = 'dati') {
  const { app, dati } = nomi();
  const stato = e?.stato ?? ({ chiave: 401, permessi: 403, 'non-trovato': 404 })[e?.tipo];
  if (e instanceof TypeError || e?.tipo === 'rete' || !navigator.onLine) return 'Sei offline: riprova quando c\'è rete.';
  if (stato === 401) return 'La chiave non è valida o è scaduta.';
  if (stato === 403) return `La chiave non ha il permesso di scrivere (Contents: Read and write, su ${app} e ${dati}).`;
  if (stato === 404) return cosa === 'app' ? `La chiave non vede i repository ${app} e ${dati}.` : `La chiave non vede il repository ${dati}.`;
  return e?.message || 'Qualcosa è andato storto.';
}

// ---------- pezzi dei fogli (aspetto di Spesa, logica di Casa) ----------

/**
 * Etichetta corta e campo; le regole stanno sotto, in un aiuto (non più tra parentesi nell'etichetta).
 * Quelli delle password hanno l'occhio dentro al campo, per vedere cosa si scrive.
 */
function campo(id, etichetta, tipo = 'password', attributi = {}, aiuto = null) {
  const input = h('input', { id, type: tipo, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': aiuto ? `${id}-aiuto` : null, ...attributi });
  let corpo = input;
  if (tipo === 'password') {
    const occhio = h('button', {
      type: 'button', class: 'bottone-icona', 'aria-label': 'Mostra', 'aria-pressed': 'false',
      onClick: () => {
        const vede = input.type === 'text';
        input.type = vede ? 'password' : 'text';
        occhio.setAttribute('aria-pressed', vede ? 'false' : 'true');
      },
    }, icona('occhio'));
    corpo = h('div', { class: 'campo-con-bottone' }, input, occhio);
  }
  return {
    input,
    elemento: h('div', { class: 'modulo' }, h('label', { for: id }, etichetta), corpo, aiuto ? h('p', { class: 'aiuto', id: `${id}-aiuto` }, aiuto) : null),
  };
}

function testata(titolo, ic = null) {
  return h('h2', { class: 'titolo-scheda' }, ic ? icona(ic) : null, titolo);
}

/** Pulsante principale che mostra "Salvo…"/"Controllo…" mentre lavora, e un paragrafo per gli errori. */
function azione(testo) {
  const errore = h('p', { class: 'esito', role: 'alert', hidden: true });
  const bottone = h('button', { type: 'submit', class: 'bottone primario grande' }, testo);
  return {
    errore, bottone,
    occupato: (t) => { bottone.disabled = true; bottone.textContent = t; errore.hidden = true; },
    sbaglio: (msg, campoDaSelezionare) => {
      errore.textContent = msg;
      errore.hidden = false;
      bottone.disabled = false;
      bottone.textContent = testo;
      campoDaSelezionare?.select();
    },
  };
}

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

// ---------- i fogli ----------

/**
 * "Configura la spesa" (o "Rinnova la chiave" dalle impostazioni).
 * alFinire({ token, repo, ramo, scadenza }) quando la chiave è salvata.
 */
export function foglioConfigura({ rinnova = false, chiudi = null, alFinire }) {
  const { app, dati } = nomi();
  const chiave = campo('d-chiave', 'Chiave di GitHub', 'password', {}, `Contents in lettura e scrittura, su ${app} e ${dati}.`);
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
      const config = { token, repo: repoDati(), ramo: 'main', scadenza: scadenza.input.value || '' };
      try {
        await new Archivio(config).verifica();
      } catch (err) {
        return a.sbaglio(messaggioErrore(err, 'dati'));
      }
      try {
        await cifraESalva(config, password, config.scadenza);
      } catch (err) {
        return a.sbaglio(messaggioErrore(err, 'app'));
      }
      return alFinire(config);
    },
  },
  rinnova ? null : testata('Configura la spesa'),
  h('p', { class: 'nota' }, 'Si fa una volta sola, dal PC. Incolla la chiave creata su ',
    h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'GitHub'),
    ' e scegli la password della spesa: la chiave resta salvata solo cifrata con la password. Sui telefoni poi basta la password.'),
  chiave.elemento, scadenza.elemento, nuova.elemento, ripeti.elemento,
  a.errore, a.bottone);
}

/**
 * "La spesa è privata": la password apre chiave.json.
 * alFinire({ token, repo, ramo, scadenza }) se la password è giusta; dimenticata() per configurare di nuovo.
 */
export function foglioPrivata({ blob, alFinire, dimenticata }) {
  const password = campo('d-password', 'Password', 'password', { autocomplete: 'current-password' });
  const a = azione('Apri la spesa');
  const modulo = h('form', {
    class: 'modulo foglio-chiave',
    onSubmit: async (e) => {
      e.preventDefault();
      const p = password.input.value;
      if (!p) return undefined;
      a.occupato('Controllo…');
      const segreto = await decifra(blob, p);
      if (!segreto?.t) return a.sbaglio('Password sbagliata.', password.input);
      const config = { token: segreto.t, repo: segreto.r, ramo: segreto.b || 'main', scadenza: blob.scadenza || '' };
      try {
        await new Archivio(config).verifica();
      } catch (err) {
        return a.sbaglio(messaggioErrore(err, 'dati'));
      }
      return alFinire(config);
    },
  },
  testata('La spesa è privata', 'lucchetto'),
  h('p', { class: 'nota' }, 'Scrivi la password della spesa: questo telefono se la ricorda.'),
  // il gestore delle password del telefono la può ricordare (utente "Spesa")
  h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'Spesa', hidden: true, 'aria-hidden': 'true', tabindex: '-1' }),
  password.elemento,
  a.errore, a.bottone,
  h('p', { class: 'nota piccola' }, 'Hai dimenticato la password? ',
    h('a', { href: '#', onClick: (e) => { e.preventDefault(); dimenticata(); } }, 'Configura di nuovo con la chiave'), '.'));
  setTimeout(() => password.input.focus(), 50);
  return modulo;
}

/** "Cambia la password" (impostazioni): stessa chiave, password nuova. */
export function apriCambiaPassword(config, alFinire) {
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
          if (!config?.token) return a.sbaglio('Questo browser non ha la chiave: riaprilo con la password.');
          a.occupato('Salvo…');
          try {
            await cifraESalva(config, password, config.scadenza);
          } catch (err) {
            return a.sbaglio(messaggioErrore(err, 'app'));
          }
          chiudi();
          return alFinire?.();
        },
      },
      h('p', { class: 'nota' }, 'La nuova password vale per tutti: gli altri telefoni che sono già aperti restano aperti; quelli nuovi la chiederanno.'),
      nuova.elemento, ripeti.elemento, a.errore, a.bottone);
    },
  });
}

/** "Rinnova la chiave" (impostazioni): lo stesso foglio di "Configura la spesa", con la X per chiudere. */
export function apriRinnovaChiave(alFinire) {
  apriFoglio({
    titolo: 'Rinnova la chiave',
    contenuto: (chiudi) => foglioConfigura({ rinnova: true, chiudi, alFinire: (config) => { chiudi(); alFinire(config); } }),
  });
}
