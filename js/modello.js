// I conti: di chi è ogni riga, chi ha pagato, spesa tipica, saldo.
// Tutto in centesimi; il "diviso" si divide a metà (possono restare mezzi centesimi,
// che si arrotondano solo quando si mostrano).

import { cent, normalizza, distanza, PERSONE } from './util.js';

// ---------- metodi di pagamento ----------

const NOMI_METODO = {
  edenred: 'Buoni pasto Edenred', buoni_pasto: 'Buoni pasto', pagobancomat: 'Pagobancomat',
  mastercard: 'Mastercard', visa: 'Visa', maestro: 'Maestro', vpay: 'V Pay', amex: 'American Express',
  contanti: 'Contanti', carta: 'Carta',
};

/** Chiave del metodo di pagamento. Stessa regola di sync/prepara_dati.py. */
export function chiaveMetodo(p) {
  const tipo = p.tipo;
  const det = p.dettagli || '';
  if (tipo === 'buoni_pasto') {
    const m = det.match(/edenred\D*(\d{4})\b/i);
    return m ? `edenred:${m[1]}` : 'buoni_pasto';
  }
  if (tipo === 'pagobancomat' || tipo === 'contanti') return tipo;
  const m = det.match(/^\s*(\d{4})\b/);
  return m ? `${tipo}:${m[1]}` : tipo;
}

export function nomeMetodo(chiave, metodi = {}) {
  if (metodi[chiave]?.nome) return metodi[chiave].nome;
  const [tipo, quattro] = chiave.split(':');
  const base = NOMI_METODO[tipo] || tipo.charAt(0).toUpperCase() + tipo.slice(1);
  return quattro ? `${base} •••• ${quattro}` : base;
}

// ---------- di chi è ----------

/** Di chi è una riga: la correzione sulla riga, se c'è, altrimenti la regola del prodotto. */
export function chiRiga(riga, regole) {
  return riga.chi || regole[riga.nome] || null;
}

/**
 * Chi ha pagato. Conta solo il progetto finanze: il pagamento è di lui se risulta nei suoi conti, altrimenti di lei.
 * Nei dati: quello che dice finanze sul singolo pagamento (p.chi) o, per i conti che finanze vede, il padrone
 * registrato (metodi). Tutto il resto, contanti compresi, è di lei: non si chiede niente a nessuno.
 * Sul sito le carte non si vedono: si vede solo chi ha pagato.
 */
export function chiPagamento(p, metodi) {
  return p.chi || metodi[p.metodo]?.chi || 'lei';
}

/** Divisione di un solo scontrino. */
export function analizzaScontrino(s, regole, metodi) {
  const r = {
    totale: cent(s.totale),
    proprio: { lui: 0, lei: 0 }, diviso: 0, nessuno: 0,
    parte: { lui: 0, lei: 0 },
    pagato: { lui: 0, lei: 0, nessuno: 0 },
    righe: [],
  };
  for (const a of s.articoli) {
    const chi = chiRiga(a, regole);
    const c = cent(a.netto);
    r.righe.push({ riga: a, chi, cents: c });
    if (chi === 'diviso') r.diviso += c;
    else if (chi === 'lui' || chi === 'lei') r.proprio[chi] += c;
    else r.nessuno += c;
  }
  for (const p of PERSONE) r.parte[p] = r.proprio[p] + r.diviso / 2;
  for (const p of s.pagamenti) {
    const chi = chiPagamento(p, metodi);
    const c = cent(p.importo);
    if (chi === 'lui' || chi === 'lei') r.pagato[chi] += c;
    else r.pagato.nessuno += c;
  }
  return r;
}

// ---------- periodo ----------

export function nelPeriodo(dataIso, filtro = {}) {
  if (filtro.mese) return dataIso.startsWith(filtro.mese);
  const giorno = dataIso.slice(0, 10);
  if (filtro.da && giorno < filtro.da) return false;
  if (filtro.a && giorno > filtro.a) return false;
  return true;
}

export function mesiPresenti(scontrini) {
  return [...new Set(scontrini.map((s) => s.data.slice(0, 7)))].sort().reverse();
}

// ---------- conti di un periodo ----------

function nuovoProdotto(nome, catalogo) {
  const info = catalogo[nome] || {};
  return {
    nome, leggibile: info.nome || nomeLeggibile(nome), categoria: info.categoria || null,
    volte: 0, cents: 0, quantita: 0, unita: 'pz', ultima: '',
    perChi: {},
  };
}

/**
 * Tutti i conti per il periodo scelto.
 * dati = { scontrini, regole, catalogo (prodotti), metodi, categorie }
 */
export function calcola(dati, filtro = {}) {
  const { regole, metodi } = dati;
  const catalogo = dati.catalogo || {};
  const lista = dati.scontrini
    .filter((s) => nelPeriodo(s.data, filtro))
    .sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id));

  const tot = {
    totale: 0, proprio: { lui: 0, lei: 0 }, diviso: 0, nessuno: 0,
    parte: { lui: 0, lei: 0 }, pagato: { lui: 0, lei: 0, nessuno: 0 },
  };
  const perMese = new Map();
  const perCategoria = new Map();
  const prodotti = new Map();
  const perScontrino = new Map();

  for (const s of lista) {
    const a = analizzaScontrino(s, regole, metodi);
    perScontrino.set(s.id, a);
    tot.totale += a.totale;
    tot.diviso += a.diviso;
    tot.nessuno += a.nessuno;
    for (const p of PERSONE) {
      tot.proprio[p] += a.proprio[p];
      tot.parte[p] += a.parte[p];
      tot.pagato[p] += a.pagato[p];
    }
    tot.pagato.nessuno += a.pagato.nessuno;

    const mese = s.data.slice(0, 7);
    if (!perMese.has(mese)) perMese.set(mese, { mese, totale: 0, spese: 0, proprio: { lui: 0, lei: 0 }, diviso: 0, nessuno: 0, parte: { lui: 0, lei: 0 } });
    const m = perMese.get(mese);
    m.totale += a.totale;
    m.spese += 1;
    m.diviso += a.diviso;
    m.nessuno += a.nessuno;
    for (const p of PERSONE) { m.proprio[p] += a.proprio[p]; m.parte[p] += a.parte[p]; }

    const visti = new Set();
    for (const { riga, chi, cents } of a.righe) {
      const cat = (catalogo[riga.nome] || {}).categoria || indovinaCategoria(riga.nome, catalogo);
      if (!perCategoria.has(cat)) perCategoria.set(cat, { categoria: cat, lui: 0, lei: 0, diviso: 0, nessuno: 0, totale: 0 });
      const c = perCategoria.get(cat);
      c[chi || 'nessuno'] += cents;
      c.totale += cents;

      if (!prodotti.has(riga.nome)) prodotti.set(riga.nome, nuovoProdotto(riga.nome, catalogo));
      const pr = prodotti.get(riga.nome);
      if (!pr.categoria) pr.categoria = cat;
      const k = chi || 'nessuno';
      pr.perChi[k] ||= { volte: 0, cents: 0, quantita: 0 };
      if (!visti.has(`${riga.nome}|${k}`)) { pr.perChi[k].volte += 1; visti.add(`${riga.nome}|${k}`); }
      if (!visti.has(riga.nome)) { pr.volte += 1; visti.add(riga.nome); }
      pr.perChi[k].cents += cents;
      pr.perChi[k].quantita += riga.quantita;
      pr.cents += cents;
      pr.quantita += riga.quantita;
      pr.unita = riga.unita;
      if (s.data > pr.ultima) pr.ultima = s.data;
    }
  }

  const credito = {
    lui: tot.pagato.lui - tot.parte.lui,
    lei: tot.pagato.lei - tot.parte.lei,
  };
  const saldo = {
    pagato: tot.pagato, parte: tot.parte, credito,
    // > 0: Lei deve a Lui; < 0: Lui deve a Lei
    leiDeveALui: credito.lui,
    completo: tot.nessuno === 0,
    prodottiSenzaRegola: tot.nessuno,
  };

  return {
    filtro, scontrini: lista, spese: lista.length, tot, saldo, perScontrino,
    perMese: [...perMese.values()].sort((a, b) => a.mese.localeCompare(b.mese)),
    perCategoria: [...perCategoria.values()].sort((a, b) => b.totale - a.totale),
    prodotti: [...prodotti.values()],
  };
}

// ---------- pareggi e saldo ----------

const versoPareggio = (r) => (r.da === 'lei' && r.a === 'lui' ? 1 : r.da === 'lui' && r.a === 'lei' ? -1 : 0);

/** I pareggi in ordine: per data e, nello stesso giorno, nell'ordine in cui sono stati segnati. */
export function pareggiInOrdine(rimborsi = []) {
  return rimborsi.map((r, i) => [r, i]).sort((a, b) => a[0].data.localeCompare(b[0].data) || a[1] - b[1]).map(([r]) => r);
}

/** Le spese chiuse da un pareggio: Map(id dello scontrino -> pareggio). */
export function scontriniPareggiati(rimborsi = []) {
  const m = new Map();
  for (const r of pareggiInOrdine(rimborsi)) for (const id of r.chiude || []) m.set(id, r);
  return m;
}

/**
 * Saldo di adesso. Un pareggio chiude i conti: le spese aperte quando lo si segna (chiude: [id]) non contano più,
 * e resta solo quello che allora non è stato pareggiato (resto, in euro: > 0 lei deve a lui, < 0 il contrario).
 * Così un pareggio vale "in ogni caso": se dopo cambia di chi è un prodotto o chi ha pagato una spesa già pareggiata,
 * il saldo non si muove. Le spese invalidate (invalidato: giorno) non contano mai.
 * I pareggi segnati prima delle chiusure (senza "chiude") tolgono solo il loro importo.
 * leiDeveALui > 0: lei deve a lui; < 0: lui deve a lei (centesimi).
 */
export function saldoComplessivo(dati) {
  let riportato = 0;
  let ultimoPareggio = null;
  for (const r of pareggiInOrdine(dati.rimborsi || [])) {
    if (Array.isArray(r.chiude)) riportato = Math.round(Number(r.resto || 0) * 100);
    else riportato -= versoPareggio(r) * cent(r.importo);
    ultimoPareggio = r;
  }
  const chiuse = scontriniPareggiati(dati.rimborsi || []);
  const aperti = dati.scontrini.filter((s) => !s.invalidato && !chiuse.has(s.id));
  const s = calcola({ ...dati, scontrini: aperti }, {}).saldo;
  return {
    ...s,
    riportato,
    leiDeveALui: s.leiDeveALui + riportato,
    aperti: aperti.map((x) => x.id),
    ultimoPareggio,
  };
}

/**
 * Spesa tipica di una persona (o del diviso): i prodotti che prende più spesso.
 * chi = 'lui' | 'lei' | 'diviso'
 */
export function spesaTipica(conti, chi) {
  const n = Math.max(conti.spese, 1);
  const righe = [];
  for (const p of conti.prodotti) {
    const x = p.perChi[chi];
    if (!x) continue;
    righe.push({
      nome: p.nome, leggibile: p.leggibile, categoria: p.categoria, unita: p.unita,
      volte: x.volte, frequenza: x.volte / n, cents: x.cents, quantita: x.quantita,
      mediaVolta: x.cents / x.volte,
    });
  }
  righe.sort((a, b) => b.volte - a.volte || b.cents - a.cents || a.leggibile.localeCompare(b.leggibile));
  const totale = righe.reduce((s, r) => s + r.cents, 0);
  const categorie = new Map();
  for (const r of righe) categorie.set(r.categoria, (categorie.get(r.categoria) || 0) + r.cents);
  return {
    chi, righe, totale,
    abituali: righe.filter((r) => conti.spese >= 2 && r.frequenza >= 0.5),
    perCategoria: [...categorie.entries()].map(([categoria, cents]) => ({ categoria, cents })).sort((a, b) => b.cents - a.cents),
  };
}

// ---------- cose da sistemare ----------

/** Prodotti senza padrone, su tutti gli scontrini. Chi ha pagato non si chiede mai: lo dice finanze. */
export function daFare(dati) {
  const { regole } = dati;
  const prodotti = new Map();
  for (const s of dati.scontrini) {
    for (const a of s.articoli) {
      if (chiRiga(a, regole)) continue;
      if (!prodotti.has(a.nome)) prodotti.set(a.nome, { nome: a.nome, volte: 0, cents: 0, ultima: '' });
      const p = prodotti.get(a.nome);
      p.volte += 1;
      p.cents += cent(a.netto);
      if (s.data > p.ultima) p.ultima = s.data;
    }
  }
  return {
    prodotti: [...prodotti.values()].sort((a, b) => b.ultima.localeCompare(a.ultima) || a.nome.localeCompare(b.nome)),
    get quanti() { return this.prodotti.length; },
  };
}

// ---------- nomi e categorie ----------

const SIGLE = new Set(['DOP', 'IGP', 'IGT', 'DOC', 'DOCG', 'BIO', 'UHT', 'MSC', 'EVO', 'IG', 'XL', 'XXL', 'KG', 'PZ']);

/** "BEVANDA MAND.SEN ZUC" -> "Bevanda mand.sen zuc" (le sigle restano maiuscole). */
export function nomeLeggibile(nome) {
  const parole = String(nome).toLowerCase().split(/(\s+)/);
  const out = parole.map((w) => (SIGLE.has(w.toUpperCase().replace(/[^A-Z]/g, '')) && w.length <= 5 ? w.toUpperCase() : w)).join('');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const PAROLE_CATEGORIA = {
  'Frutta e verdura': 'MELE MELA PERE BANANE BANANA ARANCE LIMONI KIWI UVA FRAGOLE POMODORI POMODORO POMODORINI CILIEGINI CILIEGINO DATTERINI CHERRY TOMATEN ZUCCHINE ZUCCA CAROTE PATATE INSALATA LATTUGA RUCOLA SPINACI CIPOLLE CIPOLLA AGLIO PEPERONI FUNGHI CHAMPIGNON FINOCCHI BROCCOLI CAVOLFIORE CAVOLO MELANZANE CETRIOLI CACHI FRUTTA VERDURA ERBETTE FRIARIELLI AVOCADO ANANAS MANGO CLEMENTINE MANDARINI PESCHE ALBICOCCHE SEDANO RADICCHIO BIETE SOFFRITTO MINESTRONE',
  'Carne, pesce e proteine': 'POLLO TACCHINO MANZO SCOTTONA VITELLO MAIALE SUINO SALSICCIA SALSICCE WURSTEL WUERSTEL PROSCIUTTO SALAME SPECK BRESAOLA MORTADELLA GUANCIALE PANCETTA HAMBURGER BURGER TONNO SALMONE MERLUZZO GAMBERI GAMBERETTI COZZE VONGOLE PESCE SEITAN TOFU TARTARE AFFETTATO FILETTO PETTO COSCE BISTECCA MACINATO STRACCETTI',
  'Latticini e uova': 'LATTE YOGURT MOZZARELLA FORMAGGIO GRANA PARMIGIANO PECORINO RICOTTA BURRO PANNA UOVA UOVO ALBUME STRACCHINO SKYR KEFIR MASCARPONE PROVOLA SCAMORZA FETA EMMENTAL TZATZIKI TZAZIKI',
  'Pasta, riso e piatti pronti': 'PASTA SPAGHETTI PENNE RIGATONI FUSILLI LINGUINE TAGLIATELLE LASAGNE RISO GNOCCHI PIZZA PAELLA TORTELLINI RAVIOLI PIADINA PIADINE TORTILLAS VELLUTATA ZUPPA CREMOSE PURE RUSTICI PATATINE',
  'Dispensa e condimenti': 'OLIO ACETO SALE PEPE SPEZIE PEPERONCINO PASSATA PELATI POLPA SUGO PESTO MAIONESE KETCHUP SENAPE CECI FAGIOLI LENTICCHIE OLIVE CAPPERI FARINA ZUCCHERO STEVIA PATE DADO BRODO CETRIOLINI LEGUMI MAIS',
  'Colazione e dolci': 'BISCOTTI CEREALI MUESLI FIOCCHI CORNETTI MERENDINE CIOCCOLATO CONFETTURA MARMELLATA MIELE CREMA DONUT TORTA GELATO CAFFE TISANA FETTE WAFER BARRETTA',
  'Pane e forno': 'PANE PANINI PANCARRE GRISSINI CRACKERS FOCACCIA BAGUETTE CIABATTA TARALLI SEGALE',
  Bevande: 'ACQUA COLA ARANCIATA LIMONATA SODA SUCCO BEVANDA ENERGY TONICA SPREMUTA DRINK BULL',
  'Vino e birra': 'VINO BIRRA LAGER LAGERBIER PROSECCO SPUMANTE MONTEPULCIANO PRIMITIVO BARBERA CHIANTI PINOT GRIGIO LAMBRUSCO SANGIOVESE NEGROAMARO HEINEKEN BECK PERONI MORETTI',
  'Casa e igiene': 'CARTA DETERSIVO AMMORBIDENTE SAPONE SHAMPOO DENTIFRICIO FAZZOLETTI SACCHETTI SPUGNE PIATTI BICCHIERI ALLUMINIO PELLICOLA BASTONCINI COTONE CANDEGGINA ANTICALCARE LAVATRICE LAVASTOVIGLIE PANNOLINI ASSORBENTI SALVIETTE DEODORANTE RASOI ROTOLI',
  Abbigliamento: 'BODY CALZE CALZINI MAGLIA MAGLIETTA PIGIAMA MUTANDE SLIP BOXER LEGGINGS GIACCA SCARPE CIABATTE FELPA',
};

// Parole che dicono poco sulla categoria (marchi di qualità, preposizioni, formati).
const PAROLE_VUOTE = new Set('DOP IGP IGT DOC DOCG BIO CON PER DEL DELLA DELLE DEI ALLA ALLE ALL SURG LIGHT ZERO SEN SENZA MIX PACK CLASSICO CLASSICA FRESCO FRESCA FRESCHE FRESCHI ITALIANO ITALIANA SUPER EXTRA PURO PURA LATTINA BOTTIGLIA GUSTO PRON'.split(' '));

const INDICE_PAROLE = (() => {
  const m = new Map();
  for (const [cat, elenco] of Object.entries(PAROLE_CATEGORIA)) for (const w of elenco.split(' ')) if (!m.has(w)) m.set(w, cat);
  return m;
})();
const CHIAVI_LUNGHE = [...INDICE_PAROLE.keys()].filter((k) => k.length >= 5);

function parole(nome) {
  return normalizza(nome).split(' ').filter((w) => w.length >= 3 && !/^\d+[A-Z]?$/.test(w) && !PAROLE_VUOTE.has(w));
}

/** Categorie suggerite da una parola: esatta, oppure abbreviata come sugli scontrini ("VONG" -> VONGOLE). */
function categorieDaParola(w) {
  const esatta = INDICE_PAROLE.get(w);
  if (esatta) return [esatta];
  if (w.length < 4) return [];
  return [...new Set(CHIAVI_LUNGHE.filter((k) => k.startsWith(w) || (w.length >= 6 && w.startsWith(k))).map((k) => INDICE_PAROLE.get(k)))];
}

/**
 * Categoria probabile di un prodotto nuovo. Conta due cose:
 * le parole chiave di ogni categoria (anche abbreviate) e i prodotti già noti con parole in comune.
 */
export function indovinaCategoria(nome, catalogo = {}) {
  const voti = new Map();
  const vota = (cat, peso) => voti.set(cat, (voti.get(cat) || 0) + peso);
  const mie = parole(nome);
  for (const w of mie) {
    const cats = categorieDaParola(w);
    for (const cat of cats) vota(cat, 2 / cats.length);
  }
  if (mie.length) {
    const perParola = new Map();
    for (const [altro, info] of Object.entries(catalogo)) {
      if (!info?.categoria || altro === nome) continue;
      for (const w of new Set(parole(altro))) {
        if (!perParola.has(w)) perParola.set(w, new Map());
        const c = perParola.get(w);
        c.set(info.categoria, (c.get(info.categoria) || 0) + 1);
      }
    }
    for (const w of mie) {
      const c = perParola.get(w);
      if (!c) continue;
      const somma = [...c.values()].reduce((a, b) => a + b, 0);
      for (const [cat, n] of c) vota(cat, n / somma);
    }
  }
  if (!voti.size) return 'Altro';
  return [...voti.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Riporta ai nomi già noti quelli letti con qualche errore ("MONTEPUL . ABRUZZO" -> "MONTEPUL.ABRUZZO").
 * Cambia lo scontrino e restituisce l'elenco dei cambi, da mostrare a chi controlla.
 */
export function allineaNomi(scontrino, noti, scontiNoti = []) {
  const elenco = [...new Set(noti)];
  const insieme = new Set(elenco);
  const descrizioni = [...new Set(scontiNoti)];
  const cambi = [];
  for (const a of scontrino.articoli) {
    if (!insieme.has(a.nome)) {
      const r = riconosciNome(a.nome, elenco);
      if (r) {
        cambi.push({ riga: a.riga, letto: a.nome, nome: r.nome });
        a.nome = r.nome;
      }
    }
    for (const s of a.sconti) {
      if (descrizioni.includes(s.descrizione)) continue;
      const r = riconosciNome(s.descrizione, descrizioni);
      if (r) s.descrizione = r.nome;
    }
  }
  return cambi;
}

/**
 * Riconosce un nome letto male confrontandolo con quelli già visti.
 * Restituisce il nome noto più vicino, se è abbastanza vicino e senza pareggi.
 */
export function riconosciNome(nome, noti) {
  const n = normalizza(nome);
  if (!n) return null;
  let migliore = null, dMin = Infinity, pari = false;
  const tetto = Math.max(1, Math.floor(n.length / 7));
  for (const noto of noti) {
    const m = normalizza(noto);
    if (m === n) return { nome: noto, distanza: 0 };
    const d = distanza(n, m, tetto);
    if (d < dMin) { dMin = d; migliore = noto; pari = false; } else if (d === dMin) pari = true;
  }
  if (migliore && dMin <= tetto && !pari) return { nome: migliore, distanza: dMin };
  return null;
}
