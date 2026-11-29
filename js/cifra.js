// Chiave di GitHub cifrata con la password della spesa, come nell'app Casa:
// PBKDF2-SHA256 da 600.000 giri e AES-GCM a 256 bit, tutto nel browser.
// Il file chiave.json è pubblico ma senza la password non serve a niente; la password non è scritta da nessuna parte.

const GIRI = 600000;

const a64 = (u8) => btoa(String.fromCharCode(...u8));
const da64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function chiaveDa(password, sale, giri) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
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

/**
 * Le versioni 1.1–1.3 dell'app, prima di cifrare, toglievano maiuscole e spazi dalla password:
 * un chiave.json salvato da loro si apre con la password passata per la stessa trasformazione.
 */
function comeVersioniVecchie(p) {
  return String(p).normalize('NFKC').toLowerCase().trim().replace(/[\s\-_.,;:]+/g, '-');
}

async function prova(blob, password) {
  try {
    const chiave = await chiaveDa(password, da64(blob.sale), blob.giri || GIRI);
    const chiaro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: da64(blob.iv) }, chiave, da64(blob.cifrato));
    return JSON.parse(new TextDecoder().decode(chiaro));
  } catch {
    return null;
  }
}

/** Decifra chiave.json con la password (esatta, come in Casa). null se la password è sbagliata. */
export async function decifra(blob, password) {
  const esatta = await prova(blob, password);
  if (esatta) return esatta;
  const vecchia = comeVersioniVecchie(password);
  return vecchia !== password ? prova(blob, vecchia) : null;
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
