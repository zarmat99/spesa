// Accesso con password: la chiave di GitHub sta cifrata in chiave.json (pubblico, accanto all'app).
// Stesso schema dell'app Casa: PBKDF2-SHA256 da 600.000 giri e AES-GCM a 256 bit, tutto nel browser.
// Senza la password il file non serve a niente; la password non è scritta da nessuna parte.

const GIRI = 600000;

const a64 = (u8) => btoa(String.fromCharCode(...u8));
const da64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Stessa password anche scritta con maiuscole o con spazi al posto dei trattini (tastiere dei telefoni). */
export function normalizzaPassword(p) {
  return String(p).normalize('NFKC').toLowerCase().trim().replace(/[\s\-_.,;:]+/g, '-');
}

async function chiaveDa(password, sale, giri) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normalizzaPassword(password)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sale, iterations: giri, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Cifra un oggetto con la password: restituisce il contenuto di chiave.json. */
export async function cifra(segreto, password, extra = {}) {
  const sale = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const testo = new TextEncoder().encode(JSON.stringify(segreto));
  const cifrato = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chiaveDa(password, sale, GIRI), testo));
  return { versione: 1, kdf: 'PBKDF2-SHA256', giri: GIRI, sale: a64(sale), iv: a64(iv), cifrato: a64(cifrato), impostato: new Date().toISOString().slice(0, 10), ...extra };
}

/** Decifra chiave.json con la password. null se la password è sbagliata. */
export async function decifra(blob, password) {
  try {
    const chiave = await chiaveDa(password, da64(blob.sale), blob.giri || GIRI);
    const chiaro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: da64(blob.iv) }, chiave, da64(blob.cifrato));
    return JSON.parse(new TextDecoder().decode(chiaro));
  } catch {
    return null;
  }
}

/** Un numero a caso in [0, n) senza preferenze (niente resto della divisione sbilanciato). */
function caso(n) {
  const limite = Math.floor(0x100000000 / n) * n;
  const u = new Uint32Array(1);
  do crypto.getRandomValues(u); while (u[0] >= limite);
  return u[0] % n;
}

/** Password di parole a caso, per esempio "mela-treno-sole-libro-vento". */
export function generaPassword(parole, quante = 5) {
  const scelte = [];
  while (scelte.length < quante) {
    const p = parole[caso(parole.length)];
    if (!scelte.includes(p)) scelte.push(p);
  }
  return scelte.join('-');
}

/** Bit di casualità di una password generata (per il messaggio di sicurezza). */
export function bitPassword(parole, quante = 5) {
  let bit = 0;
  for (let i = 0; i < quante; i++) bit += Math.log2(parole.length - i);
  return Math.floor(bit);
}

/**
 * Legge chiave.json accanto all'app, sempre dalla rete (anche oltre la cache di GitHub Pages).
 * { blob } se c'è, { assente: true } se la spesa non è ancora configurata, { errore: true } senza rete.
 */
export async function statoChiaveCifrata(base = './') {
  try {
    const r = await fetch(`${base}chiave.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.status === 404) return { assente: true };
    if (!r.ok) return { errore: true };
    const j = await r.json();
    return j?.cifrato && j?.sale && j?.iv ? { blob: j } : { assente: true };
  } catch {
    return { errore: true };
  }
}

/** Solo il contenuto di chiave.json, o null. */
export async function leggiChiaveCifrata(base = './') {
  return (await statoChiaveCifrata(base)).blob || null;
}
