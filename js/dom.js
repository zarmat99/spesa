// Mattoncini dell'interfaccia (Spesa 3). Tutto il testo entra come testo, mai come HTML.
// h, s, riconcilia, icona, pallino, disco, bottone, apriFoglio, chiudiFoglio, conferma, messaggio, copia;
// sceltaChi (i tre dischi), segmenti, gettoniScelta, gettone.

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

/**
 * Mette in el esattamente i figli dati (nodi), in quell'ordine, toccando il meno possibile: i nodi già al loro posto
 * restano dove sono (il browser non rifà stile e impaginazione, e le altezze ricordate da content-visibility restano),
 * quelli nuovi entrano, quelli che non servono più escono.
 */
export function riconcilia(el, figli) {
  const voluti = new Set(figli);
  let c = el.firstChild;
  for (const f of figli) {
    while (c && !voluti.has(c)) { const dopo = c.nextSibling; c.remove(); c = dopo; }
    if (c === f) c = c.nextSibling;
    else el.insertBefore(f, c);
  }
  while (c) { const dopo = c.nextSibling; c.remove(); c = dopo; }
}

// ---------- icone (griglia 24 × 24, tratto 2, estremi arrotondati; prendono il colore del testo) ----------

const ICONE = {
  // le quattro sezioni
  conti: 'M4 8h15m0 0-4-4m4 4-4 4M20 16H5m0 0 4-4m-4 4 4 4',
  lista: 'M10.5 7h9.5M10.5 12h9.5M10.5 17h9.5M4 7l1.6 1.6L8.2 6M4 12l1.6 1.6 2.6-2.6M4 17l1.6 1.6 2.6-2.6',
  prodotti: 'M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l8 8a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0l-8-8ZM8 8h.01',
  statistiche: 'M4 20h16M6.5 20v-6M12 20V5M17.5 20v-9',
  // azioni e segni
  scontrinoPiu: 'M17 11V3H5v18l2-1.4 2 1.4 2-1.4 1 .7M8.5 8h5m-5 4h3M18 14v7m-3.5-3.5h7',
  scontrino: 'M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21V3Zm3 5h6m-6 4h6m-6 4h4',
  piu: 'M12 5v14M5 12h14',
  impostazioni: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.3 7.3 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.3 7.3 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.3 7.3 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.3 7.3 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  indietro: 'M15 5l-7 7 7 7',
  avanti: 'M9 5l7 7-7 7',
  giu: 'M6 9l6 6 6-6',
  chiudi: 'M6 6l12 12M18 6 6 18',
  freccia: 'M5 12h14m-5-5 5 5-5 5',
  uguale: 'M6 9.5h12M6 14.5h12',
  forbici: 'M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm0 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8.6 7.6 20 19M8.6 16.4 20 5',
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
  esterno: 'M14 4h6v6M20 4l-8.5 8.5M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10',
  cerca: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.7-1.8L20 20',
  pareggiata: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Zm-3.8-8.3 2.6 2.6 5-5',
  invalidata: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM6 6l12 12',
  info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Zm0-9.5v5.5m0-8.5v.01',
  percento: 'M6 18 18 6M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm9 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  scarica: 'M12 4.5v10m-4.5-4.5 4.5 4.5 4.5-4.5M5 19.5h14',
  lucchetto: 'M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5M5.5 10.5h13v9.5h-13z',
  borsa: 'M5 8h14l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Zm4 0V6.5a3 3 0 0 1 6 0V8',
  persona: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  // la lista della spesa
  carrello: 'M2.5 4h2.2l2.5 10.6a1.5 1.5 0 0 0 1.5 1.1h8a1.5 1.5 0 0 0 1.4-1.1L20.5 8H6M9.5 20.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  meno: 'M5 12h14',
  orologio: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.5V12l3 2',
  ripeti: 'M16.5 3 20 6.5 16.5 10M4 12v-.5a5 5 0 0 1 5-5h11M7.5 21 4 17.5 7.5 14M20 12v.5a5 5 0 0 1-5 5H4',
  calendario: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4.5M15.5 4v4.5',
  schermo: 'M9.5 18.5h5M10.5 21h3M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2v.5h5V16c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z',
};

export function icona(nome, classe = 'icona') {
  return s('svg', { class: classe, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    s('path', { d: ICONE[nome] || '' }));
}

// ---------- persone ----------

/** Pallino del colore di una persona (l'identità non sta mai nel colore del testo). */
export function pallino(chi) {
  return h('span', { class: `pallino ${chi || 'nessuno'}`, 'aria-hidden': 'true' });
}

/** Disco con l'iniziale (o ½): chi ha pagato, di chi è. Decorativo: il nome è sempre scritto accanto, o nell'aria-label. */
export function disco(chi, testo, classe = '') {
  return h('span', { class: `disco ${chi || 'nessuno'}${classe ? ` ${classe}` : ''}`, 'aria-hidden': 'true' }, testo);
}

/**
 * I tre dischi di «di chi è» (iniziale, ½, iniziale; radiogroup). opzioni: [{ valore, testo (iniziale), aria (nome intero), classe }].
 * La scelta si vede subito, al tocco (il fotogramma dopo): il ridisegno che segue (dopo il salvataggio sul telefono) la conferma dai dati.
 * Con 600 righe ogni nodo conta: tre pulsanti con il testo dentro, niente span.
 */
export function sceltaChi({ opzioni, valore, onCambia, etichetta, daScegliere = false, disabilitata = false }) {
  const gruppo = h('div', { class: `chi3${daScegliere && !valore ? ' da-scegliere' : ''}`, role: 'radiogroup', 'aria-label': etichetta });
  const bottoni = opzioni.map((o) => {
    const attivo = o.valore === valore;
    return h('button', {
      type: 'button', role: 'radio', 'aria-checked': attivo ? 'true' : 'false', 'aria-label': o.aria || null,
      class: `${o.classe || ''}${attivo ? ' attivo' : ''}`, disabled: disabilitata,
      tabindex: attivo || (valore == null && o === opzioni[0]) ? '0' : '-1',
    }, o.testo);
  });
  gruppo.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !gruppo.contains(b)) return;
    e.stopPropagation();
    if (b.getAttribute('aria-checked') === 'true') return; // già scelta (anche con un doppio tocco)
    for (const x of bottoni) {
      const si = x === b;
      x.classList.toggle('attivo', si);
      x.setAttribute('aria-checked', si ? 'true' : 'false');
      x.tabIndex = si ? 0 : -1;
    }
    gruppo.classList.remove('da-scegliere');
    // prima si vede la scelta (al prossimo fotogramma), poi il resto: salvataggio sul telefono e ridisegno.
    // Così il tocco è immediato anche con 600 righe e un telefono lento; l'ordine dei tocchi resta quello.
    const v = opzioni[bottoni.indexOf(b)].valore;
    requestAnimationFrame(() => setTimeout(() => onCambia(v), 0));
  });
  frecceRadio(gruppo, bottoni);
  gruppo.append(...bottoni);
  return gruppo;
}

/**
 * Scelta larga (persone nei fogli, Statistiche, Questo telefono; periodo). opzioni: [{ valore, testo, aria?, classe?, pallino? }].
 * persone: il segmento scelto prende il colore della persona.
 */
export function segmenti({ opzioni, valore, onCambia, etichetta, persone = false }) {
  const gruppo = h('div', { class: `segmenti${persone ? ' persone' : ''}`, role: 'radiogroup', 'aria-label': etichetta });
  const bottoni = opzioni.map((o) => {
    const attivo = o.valore === valore;
    return h('button', {
      type: 'button', role: 'radio', 'aria-checked': attivo ? 'true' : 'false', 'aria-label': o.aria || null,
      class: `${o.classe || ''}${attivo ? ' attivo' : ''}`,
      tabindex: attivo || (valore == null && o === opzioni[0]) ? '0' : '-1',
      onClick: (e) => {
        const b = e.currentTarget;
        if (b.getAttribute('aria-checked') === 'true' && !o.ripetibile) return;
        for (const x of bottoni) {
          const si = x === b;
          x.classList.toggle('attivo', si);
          x.setAttribute('aria-checked', si ? 'true' : 'false');
          x.tabIndex = si ? 0 : -1;
        }
        onCambia(o.valore);
      },
    }, o.pallino ? pallino(o.pallino) : null, h('span', {}, o.testo));
  });
  frecceRadio(gruppo, bottoni);
  gruppo.append(...bottoni);
  return gruppo;
}

/** Gettoni a scelta singola (il periodo): una riga che scorre di lato, uno solo acceso. */
export function gettoniScelta({ opzioni, valore, onCambia, etichetta, classe = 'periodo' }) {
  const gruppo = h('div', { class: classe, role: 'radiogroup', 'aria-label': etichetta });
  const bottoni = opzioni.map((o) => {
    const attivo = o.valore === valore;
    return h('button', {
      type: 'button', role: 'radio', class: 'gettone', 'aria-checked': attivo ? 'true' : 'false', 'aria-label': o.aria || null,
      tabindex: attivo ? '0' : '-1',
      onClick: (e) => {
        const b = e.currentTarget;
        if (b.getAttribute('aria-checked') === 'true') return;
        for (const x of bottoni) { const si = x === b; x.setAttribute('aria-checked', si ? 'true' : 'false'); x.tabIndex = si ? 0 : -1; }
        onCambia(o.valore);
      },
    }, o.testo);
  });
  frecceRadio(gruppo, bottoni);
  gruppo.append(...bottoni);
  return gruppo;
}

function frecceRadio(gruppo, bottoni) {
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
}

/** Pulsante. tipo: 'primario' | 'secondario' | 'contorno' | 'testo' | 'pericolo' | 'chiaro' */
export function bottone(testo, onClick, { tipo = 'secondario', icona: ic = null, aria = null, disabilitato = false, classe = '', id = null } = {}) {
  return h('button', { type: 'button', id, class: `bottone ${tipo}${classe ? ` ${classe}` : ''}`, onClick, 'aria-label': aria, disabled: disabilitato },
    ic ? icona(ic) : null, testo ? h('span', {}, testo) : null);
}

/** Interruttore a gettone (In offerta): aria-pressed. */
export function gettone(testo, conta, acceso, onClick, { icona: ic = null, classe = '' } = {}) {
  return h('button', { type: 'button', class: `gettone${classe ? ` ${classe}` : ''}`, 'aria-pressed': acceso ? 'true' : 'false', onClick },
    ic ? icona(ic) : null, h('span', {}, testo), conta != null ? h('span', { class: 'conta' }, String(conta)) : null);
}

// ---------- fogli dal basso, conferme, messaggi ----------

let foglioAperto = null;

/**
 * Foglio che sale dal basso. contenuto: nodo o funzione(chiudi). piede: nodo o funzione(chiudi), resta in basso.
 * Restituisce la funzione che lo chiude. Esc e tocco sul velo chiudono; il fuoco torna dov'era.
 */
export function apriFoglio({ titolo, contenuto, piede = null, alChiudere, classe = '', etichetta = null }) {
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
  const corpo = h('div', { class: 'foglio-corpo' }, typeof contenuto === 'function' ? contenuto(chiudi) : contenuto);
  const pannello = h('div', { class: `foglio${classe ? ` ${classe}` : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': etichetta || titolo },
    h('div', { class: 'foglio-testa' },
      h('h2', {}, titolo),
      h('button', { type: 'button', class: 'icona-bottone', 'aria-label': 'Chiudi', onClick: chiudi }, icona('chiudi'))),
    corpo,
    piede ? h('div', { class: 'foglio-piede' }, typeof piede === 'function' ? piede(chiudi) : piede) : null);
  const involucro = h('div', { class: 'foglio-sfondo', onClick: (e) => { if (e.target === involucro) chiudi(); } }, pannello);
  document.body.append(involucro);
  document.body.classList.add('con-foglio');
  document.addEventListener('keydown', tasti);
  foglioAperto = involucro;
  requestAnimationFrame(() => {
    // il fuoco va al primo campo, ma non a quelli facoltativi (data-fuoco="no"): la tastiera non si apre da sola per una nota
    const primo = pannello.querySelector('[autofocus], .foglio-corpo input:not([type=hidden]):not([hidden]):not([data-fuoco="no"]), .foglio-corpo textarea:not([data-fuoco="no"])');
    (primo || pannello.querySelector('.foglio-testa .icona-bottone'))?.focus({ preventScroll: true });
  });
  involucro.chiudi = chiudi;
  return chiudi;
}

export function chiudiFoglio() {
  foglioAperto?.chiudi?.();
}

/** Conferma con due pulsanti, nel foglio (il browser delle pagine pubblicate non mostra confirm()): Promise<boolean>. */
export function conferma({ titolo, testo, si = 'Sì', no = 'Annulla', pericolo = false }) {
  return new Promise((ok) => {
    let risposta = false;
    apriFoglio({
      titolo,
      classe: 'foglio-conferma',
      alChiudere: () => ok(risposta),
      contenuto: testo ? h('p', { class: 'nota' }, testo) : null,
      piede: (chiudi) => [
        bottone(no, () => chiudi(), { tipo: 'secondario' }),
        bottone(si, () => { risposta = true; chiudi(); }, { tipo: pericolo ? 'pericolo-pieno' : 'primario' }),
      ],
    });
  });
}

let zonaMessaggi = null;
/** Messaggio breve. tipo: 'info' | 'ok' | 'errore'. azione: { testo, fai } (per esempio «Annulla»). */
export function messaggio(testo, tipo = 'info', durata = 3200, azione = null) {
  if (!zonaMessaggi || !zonaMessaggi.isConnected) {
    zonaMessaggi = h('div', { class: 'messaggi', role: 'status', 'aria-live': 'polite' });
    document.body.append(zonaMessaggi);
  }
  // un messaggio alla volta: il nuovo prende il posto del vecchio (niente pile che coprono la pagina)
  zonaMessaggi.replaceChildren();
  const m = h('div', { class: `messaggio ${tipo}` },
    icona(tipo === 'errore' ? 'avviso' : tipo === 'ok' ? 'ok' : 'info'), h('span', {}, testo),
    azione ? h('button', { type: 'button', onClick: () => { azione.fai(); m.remove(); } }, azione.testo) : null);
  zonaMessaggi.append(m);
  setTimeout(() => { m.classList.add('via'); setTimeout(() => m.remove(), 250); }, durata);
}

/** Copia negli appunti, con ripiego. */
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
