// Grafici semplici in HTML: barre divise per persona, barre orizzontali, suggerimenti al passaggio.
// Colori per persona: Lui = serie 1 (blu), Lei = serie 2 (arancione), Diviso = serie 3 (verde acqua).
// Il testo resta sempre nei colori del testo; il colore lo portano solo i segni.

import { h } from './dom.js';
import { formatEuro } from './util.js';

const ORDINE = ['lui', 'diviso', 'lei', 'nessuno'];

// ---------- suggerimento (tooltip) unico per tutta l'app ----------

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
  let left = Math.min(window.innerWidth - r.width - margine, Math.max(margine, x - r.width / 2));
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

// ---------- barra divisa in parti (un intero diviso tra le persone) ----------

/**
 * parti: [{ chi, cents, nome }] in qualsiasi ordine (si dispongono Lui, Diviso, Lei).
 * alta: barra da 28px con le percentuali dentro, solo dove ci stanno (quota ≥ 13 %) e mai nel "da assegnare",
 * che è un tratteggio; altrimenti sottile da 8px senza testo. Sotto c'è sempre la legenda con i numeri.
 */
export function barraParti(parti, { alta = false, descrizione = '' } = {}) {
  const valide = parti.filter((p) => p.cents > 0).sort((a, b) => ORDINE.indexOf(a.chi) - ORDINE.indexOf(b.chi));
  const totale = valide.reduce((t, p) => t + p.cents, 0);
  const aria = valide.map((p) => `${p.nome} ${Math.round((100 * p.cents) / totale)}%`).join(', ');
  const barra = h('div', { class: `barra-parti${alta ? ' alta' : ''}`, role: 'img', 'aria-label': `${descrizione ? `${descrizione}: ` : ''}${aria}` });
  if (!totale) {
    barra.classList.add('vuota');
    return barra;
  }
  for (const p of valide) {
    const quota = p.cents / totale;
    const pct = Math.round(quota * 100);
    barra.append(h('div', {
      class: `parte ${p.chi}`,
      style: { flexGrow: String(p.cents) },
      dataset: { tip: `${p.nome}\n${formatEuro(p.cents)} · ${pct}%` },
    }, alta && quota >= 0.13 && p.chi !== 'nessuno' ? h('span', {}, `${pct}%`) : null));
  }
  return barra;
}

/** Legenda in ordine di barra, con il pallino accanto al nome. */
export function legenda(voci, { inRiga = false } = {}) {
  return h('ul', { class: `legenda${inRiga ? ' in-riga' : ''}` }, voci.map((v) => h('li', {},
    h('span', { class: `pallino ${v.chi}`, 'aria-hidden': 'true' }),
    h('span', { class: 'legenda-nome' }, v.nome),
    v.valore != null ? h('span', { class: 'legenda-valore' }, v.valore) : null,
    v.nota ? h('span', { class: 'legenda-nota' }, v.nota) : null)));
}

// ---------- barre orizzontali (categorie, mesi, prodotti) ----------

/**
 * righe: [{ etichetta, parti: [{ chi, cents, nome }], totale, nota? }]
 * Le barre partono tutte da sinistra e si confrontano con la più lunga.
 * Con più parti, toccando una riga si aprono gli importi di ognuna (la "tabella"). Con una parte sola
 * (Spesa tipica: una persona) il dettaglio ripeterebbe il totale: la riga non si tocca.
 */
export function barreOrizzontali(righe, { descrizione = '' } = {}) {
  const massimo = Math.max(1, ...righe.map((r) => r.totale));
  const valide = (r) => r.parti.filter((p) => p.cents > 0).sort((a, b) => ORDINE.indexOf(a.chi) - ORDINE.indexOf(b.chi));
  const semplici = righe.every((r) => valide(r).length <= 1);
  return h('ul', { class: 'barre', 'aria-label': descrizione }, righe.map((r) => {
    const parti = valide(r);
    const testa = [
      h('span', { class: 'barre-etichetta' }, r.etichetta),
      h('span', { class: 'barre-totale' }, formatEuro(r.totale)),
      h('span', { class: 'barre-binario', 'aria-hidden': 'true' },
        h('span', { class: 'barre-pieno', style: { width: `${(100 * r.totale) / massimo}%` } },
          parti.map((p) => h('span', { class: `parte ${p.chi}`, style: { flexGrow: String(p.cents) }, dataset: { tip: `${r.etichetta} · ${p.nome}\n${formatEuro(p.cents)}` } })))),
      r.nota ? h('span', { class: 'barre-nota' }, r.nota) : null,
    ];
    if (semplici) return h('li', { class: 'barre-riga' }, h('div', { class: 'barre-testa' }, testa));
    const dettaglio = h('div', { class: 'barre-dettaglio', hidden: true },
      parti.map((p) => h('span', {}, h('span', { class: `pallino ${p.chi}`, 'aria-hidden': 'true' }), `${p.nome} ${formatEuro(p.cents)}`)));
    return h('li', { class: 'barre-riga' },
      h('button', {
        type: 'button', class: 'barre-testa', 'aria-expanded': 'false',
        onClick: (e) => {
          const aperta = e.currentTarget.getAttribute('aria-expanded') === 'true';
          e.currentTarget.setAttribute('aria-expanded', aperta ? 'false' : 'true');
          dettaglio.hidden = aperta;
        },
      }, testa),
      dettaglio);
  }));
}
