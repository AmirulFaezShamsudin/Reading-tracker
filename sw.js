// Keeps the app working without internet. Everything the app is made of is saved on the
// phone the first time it opens. When you change any app file, change the number in CACHE
// so phones pick up the new version.
const CACHE = 'reading-tracker-v3';

const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'src/app.js',
  'src/backup.js',
  'src/books.js',
  'src/cloud.js',
  'src/openlibrary.js',
  'src/stats.js',
  'src/store.js',
  'src/sync.js',
  'src/suggestions.js',
  'src/timer.js',
  'src/ui/add-book.js',
  'src/ui/cloud-section.js',
  'src/ui/charts.js',
  'src/ui/discover.js',
  'src/ui/dom.js',
  'src/ui/format.js',
  'src/ui/library.js',
  'src/ui/messages.js',
  'src/ui/reading.js',
  'src/ui/settings.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Open Library searches and book covers always go straight to the internet.
  if (url.origin !== self.location.origin) return;
  event.respondWith(caches.match(request, { ignoreSearch: true }).then((saved) => saved || fetch(request)));
});
