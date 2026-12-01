// Service worker: l'app si apre anche senza rete (carattere compreso); il lettore di testo resta sul telefono dopo il primo uso.
// Le chiamate a GitHub non passano mai da qui (niente cache dei dati).

const VERSIONE = 'spesa-2.0.0'; // da cambiare a ogni pubblicazione (insieme a js/versione.js)
const LETTORE = 'spesa-lettore-tesseract-7.0.0';

const GUSCIO = [
  './',
  './index.html',
  './style.css',
  './font/InterSpesa.woff2',
  './manifest.webmanifest',
  './icone/icona-192.png',
  './icone/icona-512.png',
  './icone/apple-touch-icon.png',
  './js/app.js',
  './js/archivio.js',
  './js/cifra.js',
  './js/viste/password.js',
  './js/dom.js',
  './js/grafici.js',
  './js/lettura.js',
  './js/modello.js',
  './js/modifiche.js',
  './js/ocr.js',
  './js/offerte.js',
  './js/util.js',
  './js/versione.js',
  './js/viste/aggiungi.js',
  './js/viste/benvenuto.js',
  './js/viste/comuni.js',
  './js/viste/impostazioni.js',
  './js/viste/prodotti.js',
  './js/viste/riepilogo.js',
  './js/viste/scontrini.js',
  './js/viste/tipica.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSIONE).then((c) => c.addAll(GUSCIO)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((chiavi) => Promise.all(chiavi.filter((k) => k !== VERSIONE && k !== LETTORE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'aggiorna') self.skipWaiting();
});

async function primaLaCache(nomeCache, richiesta) {
  const cache = await caches.open(nomeCache);
  const salvata = await cache.match(richiesta);
  if (salvata) return salvata;
  const risposta = await fetch(richiesta);
  if (risposta.ok) cache.put(richiesta, risposta.clone());
  return risposta;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/vendor/tesseract/')) {
    e.respondWith(primaLaCache(LETTORE, e.request));
    return;
  }
  e.respondWith((async () => {
    const salvata = await caches.match(e.request, { ignoreSearch: true });
    if (salvata) return salvata;
    try {
      return await fetch(e.request);
    } catch (errore) {
      if (e.request.mode === 'navigate') return (await caches.match('./index.html')) || Response.error();
      throw errore;
    }
  })());
});
