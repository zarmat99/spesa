// Grafici semplici in HTML (Spesa 3): barra divisa, legenda, barre orizzontali divise per persona, colonne per mese.
// Regole della guida ai grafici: i colori sono solo delle persone (Lui, Diviso, Lei, sempre in quest'ordine);
// il testo resta nei colori del testo; 2 px di carta tra i pezzi; barre ≤ 24 px con l'estremo arrotondato;
// sempre la legenda o i numeri scritti accanto (il suggerimento al passaggio aggiunge, non sostituisce).

import { h } from './dom.js';
import { formatEuro } from './util.js';

const ORDINE = ['lui', 'diviso', 'lei', 'nessuno'];

// ---------- suggerimento unico per tutta l'app (mouse; al tocco su un pezzo si apre e si chiude) ----------

let tip = null;
let tipFonte = null;

function mostraTip(el, x, y) {
  if (!tip) {
    tip = h('div', { class: 'tooltip', role: 'tooltip' });
    document.body.append(tip);
  }
  tip.replaceChildren(...String(el.dataset.tip).split('\n').map((riga, i) => h('div', { class: i ? '' : 'forte' }, riga)));
  tip.classList.add('visibile');
  const r = tip.getBoundingClientRect();
  const margine = 8;
  const left = Math.min(window.innerWidth - r.width - margine, Math.max(margine, x - r.width / 2));
  let top = y - r.height - 12;
  if (top < margine) top = y + 16;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
  tipFonte = el;
}

export function nascondiTip() {
  tip?.classList.remove('visibile');
  tipFonte = null;
}

let tipPronto = false;
export function preparaTooltip() {
  if (tipPronto) return;
  tipPronto = true;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target.closest?.('[data-tip]');
    if (el) mostraTip(el, e.clientX, e.clientY);
    else if (tipFonte) nascondiTip();
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && e.pointerType !== 'mouse') {
      const r = el.getBoundingClientRect();
      if (tipFonte === el) nascondiTip(); else mostraTip(el, e.clientX || r.left + r.width / 2, r.top);
    } else if (!el) nascondiTip();
  });
  window.addEventListener('scroll', nascondiTip, { passive: true });
}

const ordina = (parti) => parti.filter((p) => p.cents > 0).sort((a, b) => ORDINE.indexOf(a.chi) - ORDINE.indexOf(b.chi));

// ---------- barra divisa in parti (un intero diviso tra le persone) ----------

/**
 * parti: [{ chi, cents, nome }]. alta: 28 px con la quota dentro solo dove ci sta (≥ 14 %), mai nel «da assegnare»
 * (tratteggio); sottile: 8 px senza testo. Sotto c'è sempre la legenda o una riga con i numeri.
 */
export function barraParti(parti, { alta = false, descrizione = '' } = {}) {
  const valide = ordina(parti);
  const totale = valide.reduce((t, p) => t + p.cents, 0);
  const aria = valide.map((p) => `${p.nome} ${formatEuro(p.cents)}, ${Math.round((100 * p.cents) / totale)}%`).join('; ');
  const barra = h('div', { class: `barra-parti${alta ? ' alta' : ''}`, role: 'img', 'aria-label': `${descrizione ? `${descrizione}: ` : ''}${aria}` });
  if (!totale) {
    barra.classList.add('vuota');
    return barra;
  }
  for (const p of valide) {
    const quota = p.cents / totale;
    const pct = Math.round(quota * 100);
    barra.append(h('div', {
      class: p.chi,
      style: { flexGrow: String(p.cents) },
      dataset: { tip: `${p.nome}\n${formatEuro(p.cents)} · ${pct}%` },
    }, alta && quota >= 0.14 && p.chi !== 'nessuno' ? `${pct}%` : null));
  }
  return barra;
}

/** Legenda nell'ordine della barra: quadretto, nome, valore a destra, nota sotto. */
export function legenda(voci) {
  return h('ul', { class: 'legenda' }, voci.map((v) => h('li', {},
    h('span', { class: `quadretto ${v.chi}`, 'aria-hidden': 'true' }),
    h('span', {}, v.nome),
    v.valore != null ? h('span', { class: 'legenda-valore' }, v.valore) : h('span'),
    v.nota ? h('span', { class: 'legenda-nota' }, v.nota) : null)));
}

// ---------- barre orizzontali divise per persona (reparti, prodotti) ----------

/**
 * righe: [{ etichetta, parti: [{ chi, cents, nome }], totale, nota?, onClick? }]
 * Tutte partono da sinistra e si confrontano con la più lunga. Il totale è scritto a destra (è la «tabella»).
 */
export function barreOrizzontali(righe, { descrizione = '' } = {}) {
  const massimo = Math.max(1, ...righe.map((r) => r.totale));
  return h('ul', { class: 'barre', 'aria-label': descrizione }, righe.map((r) => {
    const parti = ordina(r.parti);
    const aria = parti.length > 1 ? parti.map((p) => `${p.nome} ${formatEuro(p.cents)}`).join(', ') : null;
    return h('li', {},
      h('span', { class: 'barre-etichetta' }, r.etichetta),
      h('span', { class: 'barre-totale' }, formatEuro(r.totale)),
      h('span', { class: 'barre-binario', role: aria ? 'img' : null, 'aria-label': aria, 'aria-hidden': aria ? null : 'true' },
        h('span', { class: 'barre-pieno', style: { width: `${(100 * r.totale) / massimo}%` } },
          parti.map((p) => h('span', { class: p.chi, style: { flexGrow: String(p.cents) }, dataset: { tip: `${r.etichetta} · ${p.nome}\n${formatEuro(p.cents)}` } })))),
      r.nota ? h('span', { class: 'barre-nota' }, r.nota) : null);
  }));
}

// ---------- colonne per mese ----------

/**
 * mesi: [{ etichetta (breve), aria (lunga), parti: [{ chi, cents, nome }], totale }], dal più vecchio.
 * Una colonna per mese (≤ 24 px), i pezzi delle persone impilati con 2 px di carta, il totale sopra.
 */
export function colonneMesi(mesi, { descrizione = '' } = {}) {
  const massimo = Math.max(1, ...mesi.map((m) => m.totale));
  const ALTEZZA = 140;
  return h('figure', { class: 'grafico-mesi', 'aria-label': descrizione },
    h('div', { class: 'colonne' }, mesi.map((m) => {
      const parti = ordina(m.parti);
      const alta = Math.max(4, Math.round((ALTEZZA * m.totale) / massimo));
      return h('div', { class: 'colonna', role: 'img', 'aria-label': `${m.aria}: ${formatEuro(m.totale)}; ${parti.map((p) => `${p.nome} ${formatEuro(p.cents)}`).join(', ')}` },
        h('span', { class: 'colonna-totale' }, formatEuro(m.totale).replace(/,\d\d/, '')),
        h('span', { class: 'colonna-pila', style: { height: `${alta}px` } },
          parti.map((p) => h('span', { class: p.chi, style: { flexGrow: String(p.cents) }, dataset: { tip: `${m.aria} · ${p.nome}\n${formatEuro(p.cents)}` } }))));
    })),
    h('div', { class: 'colonne-mesi', 'aria-hidden': 'true' }, mesi.map((m) => h('span', {}, m.etichetta))));
}
