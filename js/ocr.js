// Lettura del testo dagli screenshot, tutta sul telefono: le immagini non escono mai.
// Usa Tesseract.js (licenza Apache-2.0) con il modello italiano, copiati in vendor/.

const BASE = new URL('../vendor/tesseract/', import.meta.url).href;
const ALTEZZA_PEZZO = 2400; // pixel per ogni pezzo letto: i telefoni non reggono tele enormi
const LARGHEZZA_IDEALE = 1200;

let lavoratore = null;
let ascolta = null;
/** Cosa è successo nell'ultima lettura (righe recuperate), per i collaudi. */
export const diagnostica = [];

function caricaScript(src) {
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => ko(new Error('Non riesco a caricare il lettore di testo. Sei connesso?'));
    document.head.append(s);
  });
}

async function prendiLavoratore() {
  if (!lavoratore) {
    lavoratore = (async () => {
      if (!window.Tesseract) await caricaScript(`${BASE}tesseract.min.js`);
      const w = await window.Tesseract.createWorker('ita', 1 /* solo LSTM */, {
        workerPath: `${BASE}worker.min.js`,
        corePath: `${BASE}core`,
        langPath: `${BASE}lang`,
        workerBlobURL: false,
        logger: (m) => ascolta?.(m),
        errorHandler: (e) => console.error('[ocr]', e),
      });
      await w.setParameters({
        tessedit_pageseg_mode: '6', // un blocco di testo uniforme: una riga dello scontrino per riga
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });
      return w;
    })().catch((e) => {
      lavoratore = null;
      throw e;
    });
  }
  return lavoratore;
}

/** Libera la memoria del lettore (lo si ricarica alla prossima lettura). */
export async function chiudiLettore() {
  const w = lavoratore;
  lavoratore = null;
  if (w) (await w).terminate().catch(() => {});
}

/** Scala per avere caratteri della misura che Tesseract legge meglio. */
function scalaPer(larghezza) {
  if (larghezza < 900) return Math.min(3, LARGHEZZA_IDEALE / larghezza);
  if (larghezza > 1700) return 1440 / larghezza;
  return 1;
}

/** Riga più vuota (senza inchiostro) vicino a y, per tagliare tra una riga di testo e l'altra. */
function rigaVuotaVicina(bmp, scala, yTarget, larghezza) {
  const banda = 220;
  const y0 = Math.max(0, yTarget - banda);
  const h = Math.min(bmp.height * scala, yTarget + 40) - y0;
  if (h <= 0) return yTarget;
  const c = document.createElement('canvas');
  c.width = larghezza;
  c.height = Math.round(h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, y0 / scala, bmp.width, h / scala, 0, 0, larghezza, h);
  const d = ctx.getImageData(0, 0, larghezza, c.height).data;
  let migliore = yTarget, minimo = Infinity;
  for (let y = c.height - 1; y >= 0; y--) {
    let scuri = 0;
    for (let x = 0; x < larghezza; x += 2) {
      const i = (y * larghezza + x) * 4;
      if (Math.min(d[i], d[i + 1], d[i + 2]) < 170) scuri++;
    }
    if (scuri < minimo) { minimo = scuri; migliore = y0 + y; }
    if (scuri === 0) break;
  }
  return Math.round(migliore);
}

/** Un pezzo dell'immagine, in grigi presi dal canale più scuro (il blu degli sconti diventa nero). */
function pezzo(bmp, scala, y0, y1, larghezza) {
  const h = y1 - y0;
  const c = document.createElement('canvas');
  c.width = larghezza;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, larghezza, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, y0 / scala, bmp.width, h / scala, 0, 0, larghezza, h);
  const img = ctx.getImageData(0, 0, larghezza, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.min(d[i], d[i + 1], d[i + 2]);
    // un po' di contrasto: grigio chiaro -> bianco, grigio scuro -> nero
    const w = v > 200 ? 255 : v < 90 ? 0 : Math.round(((v - 90) / 110) * 255);
    d[i] = d[i + 1] = d[i + 2] = w;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Righe lette con la loro posizione, in ordine dall'alto. */
function righeDaBlocchi(data) {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    out.push({ testo: l.text.replace(/\n$/, ''), y0: l.bbox.y0, y1: l.bbox.y1 });
  }
  out.sort((a, b) => a.y0 - b.y0);
  return out;
}

/** Fasce di righe con inchiostro dentro [y0, y1) del pezzo: lì c'è una riga che l'OCR ha saltato. */
function fasceConInchiostro(canvas, y0, y1, altezzaMin) {
  if (y1 - y0 < altezzaMin) return [];
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const w = canvas.width;
  const d = ctx.getImageData(0, y0, w, y1 - y0).data;
  const fasce = [];
  let inizio = -1;
  for (let y = 0; y < y1 - y0; y++) {
    let scuri = 0;
    for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4] < 128) scuri++;
    const piena = scuri >= 3;
    if (piena && inizio < 0) inizio = y;
    if (!piena && inizio >= 0) {
      if (y - inizio >= altezzaMin) fasce.push([y0 + inizio, y0 + y]);
      inizio = -1;
    }
  }
  if (inizio >= 0 && y1 - y0 - inizio >= altezzaMin) fasce.push([y0 + inizio, y1]);
  return fasce;
}

/**
 * Cancella i segni che stanno solo nella parte alta della riga (asterischi, apici).
 * Una riga come "PAN: ************1234" fa saltare l'OCR: senza asterischi si legge.
 */
function senzaSegniAlti(c) {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = c;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const nero = new Uint8Array(w * h);
  let alto = h, basso = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4] < 150) {
        nero[y * w + x] = 1;
        if (y < alto) alto = y;
        if (y > basso) basso = y;
      }
    }
  }
  if (basso < 0) return c;
  const soglia = alto + (basso - alto) * 0.62;
  // ogni segno staccato (componente connessa): se sta tutto in alto, lo cancello
  const visto = new Uint8Array(w * h);
  const pila = [];
  for (let i = 0; i < w * h; i++) {
    if (!nero[i] || visto[i]) continue;
    const punti = [];
    let yMax = 0;
    pila.push(i);
    visto[i] = 1;
    while (pila.length) {
      const p = pila.pop();
      punti.push(p);
      const y = (p / w) | 0, x = p - y * w;
      if (y > yMax) yMax = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (nero[q] && !visto[q]) { visto[q] = 1; pila.push(q); }
        }
      }
    }
    if (yMax < soglia) for (const p of punti) d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Ritaglia una riga e la mette su un foglio bianco con un bordo largo: Tesseract vuole aria intorno. */
function ritaglia(canvas, y0, y1) {
  const a = Math.max(0, y0 - 2), b = Math.min(canvas.height, y1 + 2);
  const bordo = Math.max(24, Math.round((b - a) * 0.8));
  const c = document.createElement('canvas');
  c.width = canvas.width + 2 * bordo;
  c.height = b - a + 2 * bordo;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(canvas, 0, a, canvas.width, b - a, bordo, bordo, canvas.width, b - a);
  return c;
}

/** Legge un pezzo; poi rilegge da sole le righe con inchiostro che l'OCR ha saltato. */
async function leggiPezzo(w, canvas) {
  const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
  const righe = righeDaBlocchi(data).filter((r) => r.testo.trim());
  if (righe.length < 3) return data.text.split('\n');
  const altezze = righe.map((r) => r.y1 - r.y0).sort((a, b) => a - b);
  const hTipica = altezze[Math.floor(altezze.length / 2)];
  const recuperate = [];
  const bordi = [{ y1: 0 }, ...righe, { y0: canvas.height }];
  for (let i = 0; i + 1 < bordi.length; i++) {
    const da = bordi[i].y1 + 2, a = bordi[i + 1].y0 - 2;
    for (const [f0, f1] of fasceConInchiostro(canvas, da, a, Math.round(hTipica * 0.45))) {
      if (f1 - f0 > hTipica * 2.2) { diagnostica.push({ f0, f1, saltata: 'troppo alta' }); continue; } // codice a barre, logo
      await w.setParameters({ tessedit_pageseg_mode: '7' }); // una riga sola
      const r1 = ritaglia(canvas, f0, f1);
      const primo = (await w.recognize(r1)).data.text.trim();
      const r2 = primo ? null : senzaSegniAlti(ritaglia(canvas, f0, f1));
      const secondo = r2 ? (await w.recognize(r2)).data.text.trim() : '';
      await w.setParameters({ tessedit_pageseg_mode: '6' });
      const testo = primo || secondo;
      diagnostica.push({ f0, f1, hTipica, primo, secondo, ...(diagnostica.immagini ? { r1: r1.toDataURL(), r2: r2?.toDataURL() } : {}) });
      if (testo) recuperate.push({ testo, y0: f0, y1: f1 });
    }
  }
  return [...righe, ...recuperate].sort((a, b) => a.y0 - b.y0).map((r) => r.testo);
}

/**
 * Legge il testo di uno o più screenshot dello stesso scontrino.
 * avanzamento({ fase, quota }) con quota da 0 a 1.
 * Restituisce un array di righe di testo per ogni immagine.
 */
export async function leggiImmagini(files, avanzamento = () => {}, parametri = null) {
  avanzamento({ fase: 'Preparo il lettore di testo…', quota: 0 });
  diagnostica.length = 0;
  // prima le immagini e i pezzi, così l'avanzamento è giusto
  const piani = [];
  for (const f of files) {
    const bmp = await createImageBitmap(f);
    const scala = scalaPer(bmp.width);
    const larghezza = Math.round(bmp.width * scala);
    const altezza = Math.round(bmp.height * scala);
    const tagli = [0];
    while (altezza - tagli.at(-1) > ALTEZZA_PEZZO * 1.25) {
      tagli.push(rigaVuotaVicina(bmp, scala, tagli.at(-1) + ALTEZZA_PEZZO, larghezza));
    }
    tagli.push(altezza);
    piani.push({ bmp, scala, larghezza, tagli });
  }
  const totalePezzi = piani.reduce((s, p) => s + p.tagli.length - 1, 0);

  const w = await prendiLavoratore().catch((e) => {
    for (const p of piani) p.bmp.close?.();
    throw e;
  });
  const risultati = [];
  let fatti = 0;
  await w.setParameters({ tessedit_pageseg_mode: '6', ...(parametri || {}) });
  try {
    for (const p of piani) {
      const righe = [];
      for (let k = 0; k < p.tagli.length - 1; k++) {
        const canvas = pezzo(p.bmp, p.scala, p.tagli[k], p.tagli[k + 1], p.larghezza);
        ascolta = (m) => {
          if (m.status === 'recognizing text') avanzamento({ fase: 'Leggo lo scontrino…', quota: (fatti + m.progress) / totalePezzi });
        };
        righe.push(...(await leggiPezzo(w, canvas)));
        fatti += 1;
        avanzamento({ fase: 'Leggo lo scontrino…', quota: fatti / totalePezzi });
      }
      risultati.push(righe.map((r) => r.replace(/\s+$/, '')).filter((r) => r.trim()));
    }
  } finally {
    ascolta = null;
    for (const p of piani) p.bmp.close?.();
  }
  return risultati;
}
