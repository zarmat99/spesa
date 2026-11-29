// Ingresso. La logica è quella dell'app Casa (l'aspetto resta quello di Spesa):
//  - c'è chiave.json -> "La spesa è privata": la password, e il telefono se la ricorda;
//    "Hai dimenticato la password?" porta a configurare di nuovo con la chiave;
//  - non c'è -> "Configura la spesa": una volta sola, dal PC, chiave di GitHub + password.
// Si resta qui finché uno dei due non riesce.

import { h, bottone } from '../dom.js';
import { statoChiaveCifrata } from '../cifra.js';
import { foglioConfigura, foglioPrivata } from './password.js';

export function vistaBenvenuto({ collega }) {
  const scheda = h('section', { class: 'scheda' });

  const configura = () => scheda.replaceChildren(foglioConfigura({ alFinire: collega }));
  const privata = (blob) => scheda.replaceChildren(foglioPrivata({ blob, alFinire: collega, dimenticata: configura }));

  const inizia = async () => {
    scheda.replaceChildren(h('div', { class: 'attesa-piccola' }, h('div', { class: 'girella', 'aria-hidden': 'true' })));
    const stato = await statoChiaveCifrata();
    if (stato.errore) {
      scheda.replaceChildren(
        h('h2', { class: 'titolo-scheda' }, 'Sei offline'),
        h('p', {}, 'Sei offline: riprova quando c\'è rete.'),
        bottone('Riprova', () => inizia(), { tipo: 'primario', icona: 'aggiorna' }));
      return;
    }
    if (stato.blob) privata(stato.blob); else configura();
  };
  inizia();

  return h('div', { class: 'benvenuto' },
    h('div', { class: 'marchio' }, h('img', { src: 'icone/icona-192.png', alt: '', width: '72', height: '72' }), h('h1', {}, 'Spesa')),
    h('p', { class: 'sotto' }, 'Chi ha preso cosa, quanto spende ciascuno, chi deve a chi: dagli scontrini Lidl Plus.'),
    scheda,
    h('p', { class: 'nota centro' }, 'La chiave resta salvata solo cifrata. Le immagini degli scontrini non vengono caricate da nessuna parte.'));
}
