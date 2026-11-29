// Dal testo di uno scontrino Lidl Plus (letto da uno screenshot o incollato)
// allo scontrino strutturato, con i controlli che tutto torni al centesimo.
// Il formato è quello del "Riepilogo digitale di acquisto" di Lidl Italia.

import { leggiImporto, euro } from './util.js';
import { chiaveMetodo } from './modello.js';

// Lettere che l'OCR scambia per cifre, valide solo dentro un importo.
const COME_CIFRA = { O: '0', o: '0', D: '0', Q: '0', '@': '0', 'Ø': '0', 'ø': '0', l: '1', I: '1', '|': '1', i: '1', '!': '1', S: '5', s: '5', B: '8', Z: '2', z: '2', G: '6', b: '6', g: '9', q: '9' };
const CARATTERE_CIFRA = '0-9OoDQ@Øøl|Ii!SsBZzGbgq';
// Importo in fondo alla riga: 2 decimali, oppure 3 quando l'OCR legge uno zero barrato come due cifre.
const RE_IMPORTO_FINE = new RegExp(`(^|[^${CARATTERE_CIFRA}])([-~]?)\\s?([${CARATTERE_CIFRA}]{1,4})\\s?[,.]\\s?([${CARATTERE_CIFRA}]{2,3})\\s*[€]?\\s*$`);
// IVA prima del prezzo: "22%" (anche attaccata al nome, "wür10%"), oppure senza simbolo ma staccata.
const RE_IVA_SIMBOLO = /^(.*?)\s*(4|5|10|22)\s?(%|X|x|96|°|\*)$/;
const RE_IVA_NUDA = /^(.*\S)\s+(4|5|10|22)$/;
const IVE = new Set([4, 5, 10, 22]);

function ivaInFondo(testo) {
  const s = testo.match(RE_IVA_SIMBOLO);
  if (s && s[1].trim()) return { nome: s[1], iva: Number(s[2]), simbolo: true };
  const n = testo.match(RE_IVA_NUDA);
  if (n) return { nome: n[1], iva: Number(n[2]), simbolo: false };
  return null;
}

// Un importo dentro la riga, con le lettere che l'OCR legge al posto delle cifre.
const IMP = `[${CARATTERE_CIFRA}]+[,.][${CARATTERE_CIFRA}]{2}`;

const RE = {
  intestazione: /DESCRIZ|PREZZO\s*\(/i,
  fineArticoli: /VALORE\s*SCONT|SUBTOTAL|TOTALE\s*COMPLESS/i,
  cad: new RegExp(`^[CG]a[dl]\\.?\\s*(${IMP})\\s*P[zZ2][.,]?\\s*([0-9Oo@]{1,3})\\s*$`, 'i'),
  peso: /^([0-9]+[,.][0-9]{3})\s*kg\s*[xX×*]\s*([0-9]+[,.][0-9]{2})\s*(?:EUR|€|E)?\s*\/?\s*kg/i,
  descrizioneSconto: /^(sconto|offerta|coupon|promo|riduz|buono\s*sconto|lidl\s*plus)/i,
  valoreSconti: /VALORE\s*SCONTI/i,
  subtotale: /SUBTOTALE/i,
  totale: /TOTALE\s*COMPLESSIVO/i,
  iva: /DI\s*CUI\s*IVA/i,
  buoniPasto: /^Buoni\s*Pasto\b/i,
  elettronico: /^Pagamento\s*elettronico/i,
  contanti: /^Contant/i,
  resto: /^Resto\b/i,
  data: /\b(\d{2})[-/.](\d{2})[-/.](\d{4})\s+(\d{1,2})[:.](\d{2})(?![:.]\d)/,
  dataArt: /^ART\S*\s+\S+\s+(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*$/i,
  documento: new RegExp(`DOCUMENTO\\s*N\\s*[.,:°]?\\s*([${CARATTERE_CIFRA}]{4})\\s*[-–]\\s*([${CARATTERE_CIFRA}]{4})`, 'i'),
  cdc: /cdc\s*[:.]?\s*(\d{3,5})/i,
  dettaglio: /Dettaglio\s*forme\s*di\s*pagamento/i,
  rigaDettaglio: new RegExp(`^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .]*?)\\s*:\\s*(${IMP})\\s*$`),
  edenred: /EDENRED/i,
  cartaEdenred: /N\.?\s*carta\s*[:.]?\s*([0-9A-Z]+)/i,
  buoniUsati: new RegExp(`([0-9Oo]{1,3})\\s*buoni\\s*da\\s*E?\\s*€?\\s*(${IMP})`, 'i'),
  circuito: /^(BANCOMAT|PAGOBANCOMAT|MASTERCARD|MAESTRO|VISA|V\s?PAY|AMERICAN\s+EXPRESS|AMEX)\s*$/i,
  acquisto: /ACQUISTO/i,
  pan: /^\W{0,3}PAN\b.*?([0-9A-Z@|]{4})\W{0,2}$/i,
  abi: /C\.?\s*ABI\s*[:.]?\s*(\d{5})/i,
  dataPos: /DATA\s*(\d{2})\/(\d{2})\/(\d{2,4})\s*ORA\s*(\d{1,2})[:.](\d{2})/i,
  importoPos: new RegExp(`IMPORTO\\s*EUR\\s*(${IMP})`, 'i'),
  fineSlip: /Transazione|ARRIVEDERCI/i,
  tratteggio: /^[-=_.]{8,}$/,
  ticket: /Ticket\s*non\s*riscoss/i,
  euroEdenred: new RegExp(`^Euro\\s+(${IMP})\\s*$`, 'i'),
  totaleEdenred: new RegExp(`TOTALE\\s*E\\s*(${IMP})`, 'i'),
  importoPagato: /^Importo\s*pagato/i,
};

/** Il valore che compare più volte tra le letture dello stesso importo (a pari merito, i preferiti). */
function moda(valori, preferiti = []) {
  const conta = new Map();
  for (const v of valori) if (v != null && v > 0) conta.set(v, (conta.get(v) || 0) + 1);
  if (!conta.size) return null;
  const massimo = Math.max(...conta.values());
  const primi = [...conta.keys()].filter((k) => conta.get(k) === massimo);
  return primi.find((v) => preferiti.includes(v)) ?? primi[0];
}

const TIPO_CIRCUITO = [
  [/BANCOMAT/i, 'pagobancomat'], [/MASTERCARD/i, 'mastercard'], [/MAESTRO/i, 'maestro'],
  [/V\s?PAY/i, 'vpay'], [/VISA/i, 'visa'], [/AMERICAN|AMEX/i, 'amex'],
];

// Cifre che l'OCR confonde più spesso con un carattere a spaziatura fissa.
const CONFUSIONI = { 0: '869', 8: '0693', 6: '085', 9: '08', 5: '63', 3: '85', 1: '7', 7: '1', 2: '7' };

function pulisci(riga) {
  return String(riga)
    .replace(/[‘’´`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function soloCifre(s) {
  return s.replace(/./g, (ch) => COME_CIFRA[ch] ?? ch);
}

/**
 * Importo in fondo alla riga, tollerando le lettere lette al posto delle cifre.
 * Con tre decimali ("2,094") una cifra è di troppo: propone tutte le letture
 * possibili, prima quelle che tolgono una cifra vicina a uno zero.
 */
function importoFinale(riga) {
  const m = riga.match(RE_IMPORTO_FINE);
  if (!m) return null;
  const interi = soloCifre(m[3]);
  const dec = soloCifre(m[4]);
  if (!/^\d+$/.test(interi) || !/^\d{2,3}$/.test(dec)) return null;
  const segno = m[2] ? -1 : 1;
  const prima = riga.slice(0, m.index + m[1].length).trim();
  const letteraDubbia = /[^0-9]/.test(m[3] + m[4]);
  if (dec.length === 2) return { cents: segno * (Number(interi) * 100 + Number(dec)), prima, dubbio: letteraDubbia, alternative: [] };
  const letture = [];
  for (let i = 0; i < 3; i++) {
    const vicinoZero = dec[i - 1] === '0' || dec[i + 1] === '0';
    letture.push({ v: segno * (Number(interi) * 100 + Number(dec.slice(0, i) + dec.slice(i + 1))), voto: vicinoZero && dec[i] !== '0' ? 0 : 1 });
  }
  letture.sort((a, b) => a.voto - b.voto);
  const valori = [...new Set(letture.map((l) => l.v))];
  return { cents: valori[0], prima, dubbio: true, alternative: valori.slice(1) };
}

function cents(testo) {
  return leggiImporto(soloCifre(testo));
}

/**
 * Ultime 4 cifre della carta. Se la lettura è sporca ("G610"), la confronta con
 * le carte già viste: se ne differisce per un solo carattere, è quella.
 * Restituisce null se non è sicura: meglio chiedere che sbagliare carta.
 */
function ultimeCifreCarta(letto, note = []) {
  const grezzo = letto.toUpperCase();
  const cifre = soloCifre(letto);
  if (/^\d{4}$/.test(grezzo)) {
    if (!note.length || note.includes(grezzo)) return grezzo;
    // cifre pulite ma nuove: se una carta nota differisce per una sola cifra che si confonde spesso, è lei
    const simili = note.filter((n) => {
      const diverse = [...n].map((c, i) => [c, grezzo[i]]).filter(([a, b]) => a !== b);
      return diverse.length === 1 && (CONFUSIONI[diverse[0][0]] || '').includes(diverse[0][1]);
    });
    return simili.length === 1 ? simili[0] : grezzo;
  }
  const vicine = note.filter((n) => [...n].filter((c, i) => c !== grezzo[i] && c !== cifre[i]).length <= 1);
  if (vicine.length === 1) return vicine[0];
  return null;
}

function numero(testo) {
  return Number(soloCifre(testo).replace(',', '.'));
}

/** Toglie le righe ripetute dove due screenshot dello stesso scontrino si sovrappongono. */
export function unisciRighe(gruppi) {
  const out = [];
  for (const gruppo of gruppi) {
    const righe = gruppo.map(pulisci).filter(Boolean);
    let salto = 0;
    const massimo = Math.min(out.length, righe.length, 40);
    for (let k = massimo; k >= 2; k--) {
      let uguali = true;
      for (let i = 0; i < k; i++) {
        if (normale(out[out.length - k + i]) !== normale(righe[i])) { uguali = false; break; }
      }
      if (uguali) { salto = k; break; }
    }
    out.push(...righe.slice(salto));
  }
  return out;
}

function normale(s) {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Legge lo scontrino dalle righe di testo.
 * Restituisce { scontrino, controlli, avvisi, nonCapite }.
 */
export function leggiScontrino(righeGrezze, opzioni = {}) {
  const righe = righeGrezze.map(pulisci).filter(Boolean);
  const avvisi = [];
  const nonCapite = [];
  const articoli = [];
  const r = {
    data: null, documento: null, negozio: null, indirizzo: null, citta: null,
    totale: null, subtotale: null, valoreSconti: 0, iva: null,
    buoniPasto: null, elettronico: null, contanti: null, resto: null, importoPagato: null,
    dettaglio: [], edenred: null, pos: [], dataArt: null,
    fontiBuoni: [], fontiCarta: [], // lo stesso importo stampato in più punti: si vota
  };

  // --- dove stanno gli articoli
  let inizio = righe.findIndex((x) => RE.intestazione.test(x) && /IVA/i.test(x));
  let fine = righe.findIndex((x, i) => i > inizio && RE.fineArticoli.test(x));
  if (inizio < 0) {
    // intestazione persa: parto dalla prima riga che sembra un articolo
    const primo = righe.findIndex((x) => { const imp = importoFinale(x); return imp && imp.cents > 0 && ivaInFondo(imp.prima)?.simbolo; });
    inizio = Math.max(-1, primo - 1);
  }
  if (fine < 0) fine = righe.length;

  // --- intestazione del negozio
  for (let i = 0; i < Math.max(inizio, 0); i++) {
    const x = righe[i];
    const cdc = x.match(RE.cdc);
    if (cdc) {
      r.negozio = cdc[1];
      const citta = x.split(/[-–]/)[0].trim();
      if (citta && !/cdc/i.test(citta)) r.citta = citta.replace(/\s+/g, ' ');
      const via = (righe[i + 1] || '').match(/^\d{5}\s*-?\s*(.+)$/);
      if (via) r.indirizzo = via[1].trim();
    }
  }

  // --- articoli e sconti
  let ultimo = null;
  for (let i = inizio + 1; i < fine; i++) {
    const x = righe[i];
    if (RE.intestazione.test(x)) continue;

    const cad = x.match(RE.cad);
    if (cad && ultimo) {
      ultimo._unitario = cents(cad[1]);
      ultimo.quantita = Number(soloCifre(cad[2]));
      ultimo.unita = 'pz';
      continue;
    }
    const peso = x.match(RE.peso);
    if (peso && ultimo) {
      ultimo.quantita = numero(peso[1]);
      ultimo.unita = 'kg';
      ultimo._unitario = cents(peso[2]);
      continue;
    }

    const imp = importoFinale(x);
    if (!imp) { nonCapite.push(x); continue; }
    let nome = imp.prima, iva = null;
    const mi = ivaInFondo(imp.prima);
    if (mi) {
      nome = mi.nome;
      iva = mi.iva;
      if (!mi.simbolo) avvisi.push({ tipo: 'dubbio', riga: articoli.length, testo: `Non ho visto il simbolo % dell'IVA in "${x}"` });
    }
    nome = nome.replace(/[|_]+/g, ' ').replace(/\s+/g, ' ').replace(/\s+\./g, '.')
      .replace(/[ .,:;-]+$/, (m) => (m.includes('.') ? '.' : '')).trim();
    if (!nome) { nonCapite.push(x); continue; }

    if (imp.cents < 0 || (RE.descrizioneSconto.test(nome) && ultimo)) {
      if (!ultimo) { nonCapite.push(x); continue; }
      ultimo.sconti.push({ descrizione: nome, _importo: -Math.abs(imp.cents), _dubbio: imp.dubbio, _alternative: imp.alternative.map((v) => -Math.abs(v)) });
      continue;
    }
    if (iva == null) avvisi.push({ tipo: 'dubbio', riga: articoli.length, testo: `Manca l'IVA in "${x}"` });
    ultimo = {
      riga: articoli.length + 1, nome: nome.toUpperCase(), iva: IVE.has(iva) ? iva : null,
      quantita: 1, unita: 'pz', _unitario: null, _importo: imp.cents, _dubbio: imp.dubbio, _alternative: imp.alternative, sconti: [],
    };
    articoli.push(ultimo);
  }

  // --- totali, data, pagamenti
  let inDettaglio = false;
  for (let i = fine; i < righe.length; i++) {
    const x = righe[i];
    const imp = importoFinale(x);
    if (RE.valoreSconti.test(x) && imp) r.valoreSconti = imp.cents;
    else if (RE.subtotale.test(x) && imp) r.subtotale = imp.cents;
    else if (RE.totale.test(x) && imp) r.totale = imp.cents;
    else if (RE.iva.test(x) && imp) r.iva = imp.cents;
    else if (!inDettaglio && RE.buoniPasto.test(x) && imp && r.buoniPasto == null) { r.buoniPasto = imp.cents; r.fontiBuoni.push(imp.cents); }
    else if (RE.elettronico.test(x) && imp) { r.elettronico = imp.cents; r.fontiCarta.push(imp.cents); }
    else if (!inDettaglio && RE.contanti.test(x) && imp) r.contanti = imp.cents;
    else if (RE.resto.test(x) && imp) r.resto = imp.cents;
    else if (RE.importoPagato.test(x) && imp) r.importoPagato = imp.cents;
    else if (RE.ticket.test(x) && imp) r.fontiBuoni.push(imp.cents);

    if (RE.dettaglio.test(x)) { inDettaglio = true; continue; }
    if (inDettaglio) {
      const d = x.match(RE.rigaDettaglio);
      if (d) {
        const voce = { voce: d[1].trim(), cents: cents(d[2]) };
        r.dettaglio.push(voce);
        if (/buoni/i.test(voce.voce)) r.fontiBuoni.push(voce.cents);
        else if (/bancomat|carta|credit|debit/i.test(voce.voce)) r.fontiCarta.push(voce.cents);
        continue;
      }
      if (RE.tratteggio.test(x) || RE.edenred.test(x) || /Num\s*tel/i.test(x)) inDettaglio = false;
    }

    if (!r.data) {
      const d = x.match(RE.data);
      if (d) r.data = { g: d[1], m: d[2], a: d[3], h: d[4].padStart(2, '0'), mi: d[5] };
    }
    const doc = x.match(RE.documento);
    if (doc) r.documento = `${soloCifre(doc[1])}-${soloCifre(doc[2])}`;
    const art = x.match(RE.dataArt);
    if (art) r.dataArt = { g: art[1], m: art[2], a: `20${art[3]}`, h: art[4], mi: art[5] };

    if (RE.edenred.test(x) && !r.edenred) {
      r.edenred = { carta: null, buoni: null, valore: null };
      for (let j = i + 1; j < Math.min(i + 25, righe.length); j++) {
        const c = righe[j].match(RE.cartaEdenred);
        if (c && !r.edenred.carta) r.edenred.carta = soloCifre(c[1]).replace(/\D/g, '').slice(-4);
        const b = righe[j].match(RE.buoniUsati);
        if (b) {
          r.edenred.buoni = Number(soloCifre(b[1]));
          r.edenred.valore = cents(b[2]);
          if (r.edenred.buoni && r.edenred.valore) r.fontiBuoni.push(r.edenred.buoni * r.edenred.valore);
        }
        const eu = righe[j].match(RE.euroEdenred); if (eu) r.fontiBuoni.push(cents(eu[1]));
        const te = righe[j].match(RE.totaleEdenred); if (te) r.fontiBuoni.push(cents(te[1]));
        if (/Num\s*tel/i.test(righe[j]) || RE.circuito.test(righe[j])) break;
      }
    }

    if (RE.circuito.test(x) && righe.slice(i + 1, i + 4).some((y) => RE.acquisto.test(y))) {
      const slip = { circuito: x.toUpperCase(), pan: null, abi: null, ora: null, importo: null, dettaglio: '' };
      for (let j = i + 1; j < Math.min(i + 45, righe.length); j++) {
        const y = righe[j];
        if (j > i + 3 && RE.circuito.test(y) && righe.slice(j + 1, j + 4).some((z) => RE.acquisto.test(z))) break;
        const p = y.match(RE.pan); if (p) slip.pan = ultimeCifreCarta(p[1], opzioni.carteNote);
        const a = y.match(RE.abi); if (a) slip.abi = a[1];
        const o = y.match(RE.dataPos); if (o) slip.ora = `${o[4].padStart(2, '0')}:${o[5]}`;
        const im = y.match(RE.importoPos); if (im) slip.importo = cents(im[1]);
        if (/pagobancomat|contactless|c-?less/i.test(y) && !slip.dettaglio) slip.dettaglio = y;
        if (RE.fineSlip.test(y) && slip.importo != null) break;
      }
      r.pos.push(slip);
    }
  }

  // --- data dello scontrino
  const d = r.data || r.dataArt;
  let data = null;
  if (d) {
    const ok = Number(d.g) >= 1 && Number(d.g) <= 31 && Number(d.m) >= 1 && Number(d.m) <= 12 && Number(d.h) <= 23 && Number(d.mi) <= 59;
    if (ok) data = `${d.a}-${d.m}-${d.g}T${d.h}:${d.mi}`;
  }
  if (!data) avvisi.push({ tipo: 'manca', testo: 'Non ho trovato data e ora dello scontrino' });
  if (!r.documento) avvisi.push({ tipo: 'manca', testo: 'Non ho trovato il numero del documento' });
  if (r.totale == null) {
    if (r.subtotale != null) {
      r.totale = r.subtotale;
      avvisi.push({ tipo: 'dubbio', testo: 'Totale complessivo non trovato: uso il subtotale' });
    } else avvisi.push({ tipo: 'manca', testo: 'Non ho trovato il totale' });
  }

  // --- pagamenti: ogni importo è stampato più volte, vince la lettura più frequente
  const pagamenti = [];
  const e = r.edenred;
  const buoni = moda(r.fontiBuoni, e?.buoni && e?.valore ? [e.buoni * e.valore] : []);
  if (buoni) {
    let dettagli = '';
    if (e?.carta) dettagli = `Edenred ${e.carta}`;
    if (e?.buoni && e?.valore) dettagli += `${dettagli ? ' | ' : ''}${e.buoni} x ${(e.valore / 100).toFixed(2).replace('.', ',')}`;
    pagamenti.push({ tipo: 'buoni_pasto', _importo: buoni, dettagli, _fonti: r.fontiBuoni });
  }
  if (r.importoPagato != null && !r.contanti) r.fontiCarta.push(r.importoPagato);
  let elettronici = 0;
  for (const s of r.pos) {
    const tipo = (TIPO_CIRCUITO.find(([re]) => re.test(s.circuito)) || [null, 'carta'])[1];
    const dettagli = s.pan || (s.abi ? `ABI ${s.abi}` : '');
    const fonti = r.pos.length === 1 ? [s.importo, ...r.fontiCarta] : [s.importo];
    const importo = r.pos.length === 1 ? moda(fonti, [s.importo]) : s.importo;
    if (importo == null) { avvisi.push({ tipo: 'dubbio', testo: `Non ho letto l'importo del pagamento ${s.circuito.toLowerCase()}` }); continue; }
    if (tipo !== 'pagobancomat' && !s.pan) avvisi.push({ tipo: 'dubbio', testo: `Non ho letto le ultime cifre della carta ${s.circuito.toLowerCase()}` });
    const p = { tipo, _importo: importo, dettagli, _fonti: fonti };
    if (s.ora) p.ora_pos = s.ora;
    pagamenti.push(p);
    elettronici += importo;
  }
  const attesoElettronico = r.elettronico ?? r.dettaglio.filter((x) => /bancomat|carta|credit|debit/i.test(x.voce)).reduce((a, x) => a + x.cents, 0);
  if (attesoElettronico && elettronici < attesoElettronico) {
    pagamenti.push({ tipo: 'carta', _importo: attesoElettronico - elettronici, dettagli: '' });
    if (!r.pos.length) avvisi.push({ tipo: 'dubbio', testo: 'Pagamento con carta senza ricevuta del POS: non so quale carta' });
  }
  const contanti = r.contanti ?? r.dettaglio.find((x) => /contant/i.test(x.voce))?.cents ?? null;
  if (contanti) pagamenti.push({ tipo: 'contanti', _importo: contanti - (r.resto || 0), dettagli: '' });

  // --- controlli e correzioni
  const fatte = correggi(articoli, r, avvisi, opzioni.prezziNoti);
  if (r.totale != null) {
    // se i pagamenti non danno il totale, uno di loro può averlo in un'altra delle sue letture
    const tot = () => pagamenti.reduce((a, p) => a + p._importo, 0);
    for (const p of pagamenti) {
      if (tot() === r.totale) break;
      const serve = r.totale - (tot() - p._importo);
      if (serve > 0 && (p._fonti || []).includes(serve)) {
        fatte.push({ nome: `pagamento ${p.tipo}`, da: p._importo, a: serve, perche: 'pagamenti' });
        p._importo = serve;
      }
    }
  }
  const somma = sommaArticoli(articoli);
  const pagato = pagamenti.reduce((a, p) => a + p._importo, 0);
  const controlli = {
    articoli: articoli.length,
    somma,
    totale: r.totale,
    differenza: r.totale == null ? null : somma - r.totale,
    pagato,
    differenzaPagamenti: r.totale == null ? null : pagato - r.totale,
    correzioni: fatte,
  };
  controlli.torna = controlli.differenza === 0;
  controlli.tornanoPagamenti = controlli.differenzaPagamenti === 0;
  if (r.valoreSconti != null) {
    const scontiRiga = -articoli.reduce((a, x) => a + x.sconti.reduce((b, s) => b + s._importo, 0), 0);
    if (r.valoreSconti < scontiRiga) avvisi.push({ tipo: 'dubbio', testo: 'Il valore degli sconti è più basso degli sconti in riga' });
  }
  if (r.iva != null && articoli.length) {
    const ivaCalcolata = calcolaIva(articoli);
    if (ivaCalcolata != null && Math.abs(ivaCalcolata - r.iva) > Math.max(3, articoli.length / 4)) {
      avvisi.push({ tipo: 'dubbio', testo: `L'IVA calcolata dalle righe (${(ivaCalcolata / 100).toFixed(2)}) non è quella stampata (${(r.iva / 100).toFixed(2)}): controlla le percentuali` });
    }
  }

  // --- scontrino nel formato salvato
  const scontiRighe = -articoli.reduce((a, x) => a + x.sconti.reduce((b, s) => b + s._importo, 0), 0);
  const scontrino = {
    id: `${data ? data.slice(0, 10) : 'senza-data'}_${r.documento || (r.totale != null ? `tot${r.totale}` : 'x')}`,
    fonte: opzioni.fonte || 'foto',
    data: data || '',
    negozio: r.negozio,
    documento: r.documento,
    totale: r.totale == null ? null : euro(r.totale),
    iva: r.iva == null ? null : euro(r.iva),
    valore_sconti: euro(r.valoreSconti || 0),
    ribassi_nel_prezzo: euro(Math.max(0, (r.valoreSconti || 0) - scontiRighe)),
    punti: null,
    articoli: articoli.map(versoSalvato),
    pagamenti: pagamenti.map((p) => {
      const out = { tipo: p.tipo, importo: euro(p._importo), dettagli: p.dettagli };
      out.metodo = chiaveMetodo(out);
      if (p.ora_pos) out.ora_pos = p.ora_pos;
      return out;
    }),
  };
  if (r.indirizzo || r.citta) scontrino.indirizzo = [r.indirizzo, r.citta].filter(Boolean).join(', ');
  return { scontrino, controlli, avvisi, nonCapite };
}

function sommaArticoli(articoli) {
  return articoli.reduce((a, x) => a + x._importo + x.sconti.reduce((b, s) => b + s._importo, 0), 0);
}

function versoSalvato(a) {
  const netto = a._importo + a.sconti.reduce((b, s) => b + s._importo, 0);
  return {
    riga: a.riga, nome: a.nome, iva: a.iva, quantita: a.quantita, unita: a.unita,
    prezzo_unitario: euro(a._unitario ?? a._importo),
    importo: euro(a._importo),
    sconti: a.sconti.map((s) => ({ descrizione: s.descrizione, importo: euro(s._importo) })),
    netto: euro(netto),
  };
}

/** IVA compresa nei prezzi, per aliquota, come la calcola la cassa (arrotondata per aliquota). */
function calcolaIva(articoli) {
  const perAliquota = new Map();
  for (const a of articoli) {
    if (a.iva == null) return null;
    const netto = a._importo + a.sconti.reduce((b, s) => b + s._importo, 0);
    perAliquota.set(a.iva, (perAliquota.get(a.iva) || 0) + netto);
  }
  let iva = 0;
  for (const [aliquota, lordo] of perAliquota) iva += Math.round((lordo * aliquota) / (100 + aliquota));
  return iva;
}

function varianti(cents) {
  const neg = cents < 0;
  const s = String(Math.abs(cents)).padStart(3, '0');
  const out = [];
  for (let i = 0; i < s.length; i++) {
    for (const c of CONFUSIONI[s[i]] || '') {
      const v = Number(s.slice(0, i) + c + s.slice(i + 1));
      out.push(neg ? -v : v);
    }
  }
  return out;
}

/**
 * Corregge gli errori di lettura più probabili:
 *  1) un importo che non torna con "Cad x Pz." o "kg x €/kg" sulla sua riga;
 *  2) una sola cifra letta male, se è l'unico modo di far tornare il totale.
 *     Se i modi sono più d'uno, sceglie quello che riporta un prodotto
 *     a un prezzo già visto in altri scontrini (prezziNoti: nome -> [centesimi]).
 */
function correggi(articoli, r, avvisi, prezziNoti = null) {
  const fatte = [];
  // 1) prezzo unitario x quantità
  const vicino = (x, y) => Math.abs(x - y) <= 1;
  for (const a of articoli) {
    if (a._unitario == null) continue;
    const atteso = Math.round(a._unitario * a.quantita);
    if (vicino(atteso, a._importo)) continue;
    const prima = a._importo;
    const torna = r.totale != null && sommaArticoli(articoli) - prima + atteso === r.totale;
    const unitarioGiusto = varianti(a._unitario).find((v) => vicino(Math.round(v * a.quantita), a._importo));
    const pezziGiusti = a.unita === 'pz' && a._unitario
      ? varianti(a.quantita).find((q) => q > 0 && vicino(a._unitario * q, a._importo)) : undefined;
    const alternativa = (a._alternative || []).find((v) => vicino(v, atteso));
    if (alternativa !== undefined) {
      a._importo = alternativa;
      fatte.push({ riga: a.riga, nome: a.nome, da: prima, a: alternativa, perche: 'prezzo per quantità' });
    } else if (torna || varianti(prima).includes(atteso)) {
      a._importo = atteso;
      fatte.push({ riga: a.riga, nome: a.nome, da: prima, a: atteso, perche: 'prezzo per quantità' });
    } else if (unitarioGiusto !== undefined) {
      a._unitario = unitarioGiusto; // l'importo della riga era giusto, il prezzo unitario letto male
    } else if (pezziGiusti !== undefined) {
      a.quantita = pezziGiusti;
    } else {
      avvisi.push({ tipo: 'dubbio', riga: a.riga - 1, testo: `${a.nome}: ${a.quantita} x ${(a._unitario / 100).toFixed(2)} non fa ${(a._importo / 100).toFixed(2)}` });
    }
  }
  const possibili = (x) => [...new Set([...(x._alternative || []), ...varianti(x._importo)])];

  // 1b) uno sconto non può portare un articolo sotto zero: lì c'è una cifra letta male
  for (const a of articoli) {
    const netto = a._importo + a.sconti.reduce((b, s) => b + s._importo, 0);
    if (netto >= 0) continue;
    const opzioni = [];
    for (const s of a.sconti) {
      for (const v of possibili(s)) {
        if (v < 0 && netto - s._importo + v >= 0) opzioni.push({ s, v });
      }
    }
    // a parità, quella che fa tornare il totale
    const tornano = r.totale == null ? [] : opzioni.filter((o) => sommaArticoli(articoli) - o.s._importo + o.v === r.totale);
    const scelta = tornano.length === 1 ? tornano[0] : opzioni.length === 1 ? opzioni[0] : null;
    if (scelta) {
      fatte.push({ riga: a.riga, nome: `${a.nome} (${scelta.s.descrizione})`, da: scelta.s._importo, a: scelta.v, perche: 'sconto più grande del prezzo' });
      scelta.s._importo = scelta.v;
    } else {
      avvisi.push({ tipo: 'dubbio', riga: a.riga - 1, testo: `${a.nome}: gli sconti superano il prezzo` });
    }
  }
  if (r.totale == null) return fatte;

  // 2) una cifra sola
  let diff = sommaArticoli(articoli) - r.totale;
  if (diff === 0) return fatte;
  const candidati = [];
  for (const a of articoli) {
    for (const v of possibili(a)) if (v - a._importo === -diff) candidati.push({ dove: a, articolo: a, campo: '_importo', da: a._importo, a: v, nome: a.nome, alternativa: (a._alternative || []).includes(v) });
    for (const s of a.sconti) for (const v of possibili(s)) if (v - s._importo === -diff) candidati.push({ dove: s, campo: '_importo', da: s._importo, a: v, nome: `${a.nome} (${s.descrizione})`, alternativa: (s._alternative || []).includes(v) });
  }
  for (const v of varianti(r.totale)) if (v === r.totale + diff) candidati.push({ dove: r, campo: 'totale', da: r.totale, a: v, nome: 'totale' });
  // a parità, preferisco le cifre lette con una lettera al posto di un numero,
  // poi le correzioni che riportano un prodotto a un prezzo già visto
  const prezzoNoto = (c) => {
    const prezzi = c.articolo && prezziNoti?.[c.articolo.nome];
    if (!prezzi?.length) return false;
    const q = c.articolo.unita === 'pz' ? c.articolo.quantita || 1 : null;
    if (!q) return false;
    return prezzi.includes(Math.round(c.a / q)) && !prezzi.includes(Math.round(c.da / q));
  };
  const alternative = candidati.filter((c) => c.alternativa);
  const dubbi = candidati.filter((c) => c.dove._dubbio);
  const noti = candidati.filter(prezzoNoto);
  const scelti = alternative.length === 1 ? alternative : dubbi.length === 1 ? dubbi : noti.length === 1 ? noti : candidati;
  if (scelti.length === 1) {
    const c = scelti[0];
    c.dove[c.campo] = c.a;
    fatte.push({ nome: c.nome, da: c.da, a: c.a, perche: 'totale' });
    diff = sommaArticoli(articoli) - r.totale;
  } else if (scelti.length > 1) {
    avvisi.push({ tipo: 'dubbio', testo: `Il totale non torna di ${(diff / 100).toFixed(2)} €: controlla ${scelti.slice(0, 4).map((c) => c.nome).join(', ')}` });
  }
  return fatte;
}
