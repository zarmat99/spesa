// Funzioni di base condivise. Niente DOM: le usano anche i test con Node.

export const PERSONE = ['lui', 'lei'];
export const CHI = ['lui', 'lei', 'diviso'];

/** Euro (numero con 2 decimali) -> centesimi interi. */
export function cent(euro) {
  return Math.round(Number(euro) * 100);
}

/** Centesimi -> euro con 2 decimali (per salvare nei file). */
export function euro(cents) {
  return Math.round(cents) / 100;
}

/** "1.234,56" | "1,79" | "-0,25" | "1.79" -> centesimi. null se non è un importo. */
export function leggiImporto(testo) {
  if (testo == null) return null;
  const t = String(testo).trim().replace(/\s+/g, '').replace(/[−–—~]/g, '-').replace(/€/g, '');
  const m = t.match(/^(-?)(\d{1,3}(?:\.\d{3})*|\d+)[,.](\d{2})$/);
  if (!m) return null;
  const intero = Number(m[2].replace(/\./g, ''));
  const c = intero * 100 + Number(m[3]);
  return m[1] ? -c : c;
}

const FORMATO_EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const FORMATO_NUMERO = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Centesimi -> "94,09 €" (arrotonda i mezzi centesimi). */
export function formatEuro(cents) {
  return FORMATO_EURO.format(Math.round(cents) / 100);
}

/** Centesimi -> "94,09" (senza simbolo, per i campi da modificare). */
export function formatNumero(cents) {
  return FORMATO_NUMERO.format(Math.round(cents) / 100);
}

/** "kg 1,462" o "3 pz" */
export function formatQuantita(quantita, unita) {
  if (unita === 'kg') return `${quantita.toLocaleString('it-IT', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg`;
  return `${quantita.toLocaleString('it-IT', { maximumFractionDigits: 2 })} pz`;
}

const GIORNO = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const GIORNO_ANNO = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const MESE = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' });
const MESE_BREVE = new Intl.DateTimeFormat('it-IT', { month: 'short' });

/** "2026-11-28T21:12" -> Date locale (senza fuso: è l'ora dello scontrino). */
export function dataDa(iso) {
  const [d, t = '00:00'] = iso.split('T');
  const [y, mo, g] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return new Date(y, mo - 1, g, h || 0, mi || 0);
}

export function formatGiorno(iso, conAnno = false) {
  const s = (conAnno ? GIORNO_ANNO : GIORNO).format(dataDa(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatOra(iso) {
  return iso.split('T')[1] || '';
}

/** "2026-11" -> "Novembre 2026" */
export function formatMese(chiave) {
  const [y, m] = chiave.split('-').map(Number);
  const s = MESE.format(new Date(y, m - 1, 1));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "2026-11" -> "nov" */
export function formatMeseBreve(chiave) {
  const [y, m] = chiave.split('-').map(Number);
  return MESE_BREVE.format(new Date(y, m - 1, 1)).replace('.', '');
}

/** Per confronti tolleranti: maiuscole, senza accenti né punteggiatura. */
export function normalizza(nome) {
  return String(nome)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

/** Distanza di Levenshtein, con un tetto per uscire presto. */
export function distanza(a, b, tetto = Infinity) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > tetto) return tetto + 1;
  let prec = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let minimo = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prec[j] + 1, cur[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < minimo) minimo = v;
    }
    if (minimo > tetto) return tetto + 1;
    prec = cur;
  }
  return prec[b.length];
}

/** Ordina per chiave in modo stabile, numeri o stringhe. */
export function ordinaPer(lista, chiave, decrescente = false) {
  const f = typeof chiave === 'function' ? chiave : (x) => x[chiave];
  const s = decrescente ? -1 : 1;
  return [...lista].sort((a, b) => {
    const va = f(a), vb = f(b);
    if (va < vb) return -s;
    if (va > vb) return s;
    return 0;
  });
}

/**
 * Le iniziali delle due persone, per la scelta breve delle righe (iniziale, ½, iniziale) e per le frasi che la spiegano.
 * Vengono sempre dai nomi: la prima lettera, maiuscola; se i due nomi cominciano con la stessa lettera, le prime due.
 */
export function iniziali(nomeLui, nomeLei) {
  const lettere = (n) => [...String(n ?? '').trim()];
  const prima = (n) => (lettere(n)[0] || '').toUpperCase();
  const uguali = prima(nomeLui) === prima(nomeLei);
  const di = (n) => prima(n) + (uguali ? lettere(n).slice(1, 2).join('') : '');
  return { lui: di(nomeLui), lei: di(nomeLei) };
}

/** Chiave casuale breve (per id temporanei). */
export function idCasuale() {
  return Math.random().toString(36).slice(2, 10);
}
