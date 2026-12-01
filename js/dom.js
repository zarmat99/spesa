// Mattoncini dell'interfaccia. Tutto il testo entra come testo, mai come HTML.

const SVG = 'http://www.w3.org/2000/svg';

/** h('div', { class: 'x', onClick: f }, figli...) */
export function h(tag, attributi = {}, ...figli) {
  const el = document.createElement(tag);
  imposta(el, attributi);
  aggiungi(el, figli);
  return el;
}

/** Come h() ma per l'SVG. */
export function s(tag, attributi = {}, ...figli) {
  const el = document.createElementNS(SVG, tag);
  imposta(el, attributi);
  aggiungi(el, figli);
  return el;
}

function imposta(el, attributi) {
  for (const [k, v] of Object.entries(attributi || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

function aggiungi(el, figli) {
  for (const f of figli.flat(Infinity)) {
    if (f == null || f === false || f === '') continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
}

// ---------- icone (griglia 24 × 24, tratto 1,8, estremi arrotondati; ereditano il colore del testo) ----------

const ICONE = {
  casa: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5',
  tipica: 'M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Zm4 0V5.5a3 3 0 0 1 6 0V7',
  scontrini: 'M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21V3Zm3 5h6m-6 4h6m-6 4h4',
  prodotti: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z', // la griglia del catalogo (tre righe sembravano il menu)
  piu: 'M12 5v14M5 12h14',
  impostazioni: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.3 7.3 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.3 7.3 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.3 7.3 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.3 7.3 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  indietro: 'M15 5l-7 7 7 7',
  avanti: 'M9 5l7 7-7 7',
  chiudi: 'M6 6l12 12M18 6 6 18',
  foto: 'M4 7.5A2.5 2.5 0 0 1 6.5 5h1.8l1.2-1.5h5l1.2 1.5h1.8A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9ZM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  testo: 'M5 6h14M5 10h14M5 14h9M5 18h6',
  avviso: 'M12 4 2.5 20h19L12 4Zm0 6v4.5m0 3v.01',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  nuvola: 'M7 18h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 18Z',
  nuvolaOk: 'M7 18h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 18Zm2.8-4.4 1.9 1.9 3.6-3.6',
  offline: 'M3 3l18 18M7 18h10.5c.5 0 1-.1 1.4-.3M20.8 15A4 4 0 0 0 18 10a6 6 0 0 0-8.6-4.7M6.2 8.3A6 6 0 0 0 6.4 11.5 3.3 3.3 0 0 0 7 18',
  aggiorna: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  cestino: 'M5 7h14M10 7V5h4v2m-7 0 1 12h8l1-12',
  matita: 'M4 20h4L19 9l-4-4L4 16v4Z',
  occhio: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  copia: 'M9 9h10v11H9zM5 15V4h10',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  euro: 'M17 6.5A6.5 6.5 0 0 0 7.5 12a6.5 6.5 0 0 0 9.5 5.5M5 10.5h8M5 13.5h8',
  etichetta: 'M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l8 8a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0l-8-8ZM8 8h.01',
  esterno: 'M14 4h6v6M20 4l-8.5 8.5M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10',
  cerca: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.7-1.8L20 20',
  pareggiata: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Zm-3.8-8.3 2.6 2.6 5-5',
  invalidata: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM6 6l12 12',
  info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Zm0-9.5v5.5m0-8.5v.01',
  percento: 'M6 18 18 6M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm9 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  scarica: 'M12 4.5v10m-4.5-4.5 4.5 4.5 4.5-4.5M5 19.5h14',
  lucchetto: 'M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5M5.5 10.5h13v9.5h-13z',
};

export function icona(nome, classe = 'icona') {
  return s('svg', { class: classe, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    s('path', { d: ICONE[nome] || '' }));
}

// ---------- pezzi ricorrenti ----------

/** Pallino del colore di una persona (l'identità non sta mai nel colore del testo). */
export function pallino(chi) {
  return h('span', { class: `pallino ${chi || 'nessuno'}`, 'aria-hidden': 'true' });
}

/**
 * Controllo a scelta singola (radiogroup).
 * opzioni: [{ valore, testo, aria?, classe?, pallino? }]; testo può essere anche un nodo (per esempio un numero in .conta).
 * piccola: la scelta breve delle righe (iniziali e ½), con il testo direttamente nel pulsante: con 600 righe
 * sono tre nodi in meno per riga.
 */
export function scelta({ opzioni, valore, onCambia, etichetta, piccola = false, disabilitata = false }) {
  const gruppo = h('div', { class: `scelta${piccola ? ' piccola' : ''}`, role: 'radiogroup', 'aria-label': etichetta });
  const bottoni = opzioni.map((o) => {
    const attivo = o.valore === valore;
    return h('button', {
      type: 'button', role: 'radio', 'aria-checked': attivo ? 'true' : 'false', 'aria-label': o.aria || null,
      class: `${o.classe || ''}${attivo ? ' attivo' : ''}`, disabled: disabilitata, tabindex: attivo || (valore == null && o === opzioni[0]) ? '0' : '-1',
      onClick: (e) => {
        e.stopPropagation();
        const b = e.currentTarget;
        if (b.getAttribute('aria-checked') === 'true' && !o.ripetibile) return; // già scelta (anche con un doppio tocco)
        // la scelta si vede subito, al tocco: il ridisegno che segue (dopo il salvataggio sul telefono) la conferma dai dati
        for (const x of bottoni) {
          const si = x === b;
          x.classList.toggle('attivo', si);
          x.setAttribute('aria-checked', si ? 'true' : 'false');
          x.tabIndex = si ? 0 : -1;
        }
        onCambia(o.valore);
      },
    }, piccola ? o.testo : [o.pallino ? pallino(o.pallino) : null, h('span', {}, o.testo)]);
  });
  gruppo.addEventListener('keydown', (e) => {
    const i = bottoni.indexOf(document.activeElement);
    if (i < 0) return;
    const passo = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const j = (i + passo + bottoni.length) % bottoni.length;
    bottoni[j].focus();
    bottoni[j].click();
  });
  gruppo.append(...bottoni);
  return gruppo;
}

/** Pulsante. tipo: 'primario' | 'secondario' | 'testo' | 'pericolo' */
export function bottone(testo, onClick, { tipo = 'secondario', icona: ic = null, aria = null, disabilitato = false, classe = '' } = {}) {
  return h('button', { type: 'button', class: `bottone ${tipo} ${classe}`, onClick, 'aria-label': aria, disabled: disabilitato },
    ic ? icona(ic) : null, testo ? h('span', {}, testo) : null);
}

// ---------- fogli dal basso, conferme, messaggi ----------

let foglioAperto = null;

/** Foglio che sale dal basso. Restituisce una funzione per chiuderlo. */
export function apriFoglio({ titolo, contenuto, alChiudere, classe = '', senzaTestata = false }) {
  chiudiFoglio();
  const precedente = document.activeElement;
  const chiudi = () => {
    if (foglioAperto !== involucro) return;
    foglioAperto = null;
    involucro.classList.add('chiusura');
    document.removeEventListener('keydown', tasti);
    setTimeout(() => involucro.remove(), 180);
    document.body.classList.remove('con-foglio');
    if (precedente && precedente.isConnected) precedente.focus({ preventScroll: true });
    alChiudere?.();
  };
  const tasti = (e) => { if (e.key === 'Escape') chiudi(); };
  const pannello = h('div', { class: `foglio ${classe}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': titolo },
    senzaTestata ? null : h('div', { class: 'foglio-testa' },
      h('h2', {}, titolo),
      h('button', { type: 'button', class: 'bottone-icona', 'aria-label': 'Chiudi', onClick: chiudi }, icona('chiudi'))),
    h('div', { class: 'foglio-corpo' }, typeof contenuto === 'function' ? contenuto(chiudi) : contenuto));
  const involucro = h('div', { class: 'foglio-sfondo', onClick: (e) => { if (e.target === involucro) chiudi(); } }, pannello);
  document.body.append(involucro);
  document.body.classList.add('con-foglio');
  document.addEventListener('keydown', tasti);
  foglioAperto = involucro;
  requestAnimationFrame(() => {
    const primo = pannello.querySelector('[autofocus], .foglio-corpo input:not([hidden]), .foglio-corpo button, .foglio-corpo select');
    (primo || pannello.querySelector('.bottone-icona, .chiudi'))?.focus({ preventScroll: true });
  });
  involucro.chiudi = chiudi;
  return chiudi;
}

export function chiudiFoglio() {
  foglioAperto?.chiudi?.();
}

/** Conferma con due pulsanti: Promise<boolean>. */
export function conferma({ titolo, testo, si = 'Sì', no = 'Annulla', pericolo = false }) {
  return new Promise((ok) => {
    let risposta = false;
    apriFoglio({
      titolo,
      alChiudere: () => ok(risposta),
      contenuto: (chiudi) => h('div', { class: 'conferma' },
        testo ? h('p', {}, testo) : null,
        h('div', { class: 'azioni' },
          bottone(no, () => chiudi(), { tipo: 'secondario' }),
          bottone(si, () => { risposta = true; chiudi(); }, { tipo: pericolo ? 'pericolo' : 'primario' }))),
    });
  });
}

let zonaMessaggi = null;
/** Messaggio breve in basso. tipo: 'info' | 'ok' | 'errore' */
export function messaggio(testo, tipo = 'info', durata = 3200) {
  if (!zonaMessaggi) {
    zonaMessaggi = h('div', { class: 'messaggi', role: 'status', 'aria-live': 'polite' });
    document.body.append(zonaMessaggi);
  }
  const m = h('div', { class: `messaggio ${tipo}` }, icona(tipo === 'errore' ? 'avviso' : tipo === 'ok' ? 'ok' : 'nuvola'), h('span', {}, testo));
  zonaMessaggi.append(m);
  setTimeout(() => { m.classList.add('via'); setTimeout(() => m.remove(), 250); }, durata);
}

/** Sezione con titolo. */
export function sezione(titolo, ...contenuto) {
  return h('section', { class: 'sezione' }, titolo ? h('h2', { class: 'titolo-sezione' }, titolo) : null, ...contenuto);
}

export function scheda(...contenuto) {
  return h('div', { class: 'scheda' }, ...contenuto);
}

/** Copia negli appunti con ripiego per i browser più vecchi. */
export async function copia(testo) {
  try {
    await navigator.clipboard.writeText(testo);
    return true;
  } catch {
    const t = h('textarea', { style: { position: 'fixed', opacity: '0' } }, testo);
    document.body.append(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    t.remove();
    return ok;
  }
}
