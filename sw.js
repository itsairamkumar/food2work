/**
 * Food2Work Service Worker
 * Security Policy:
 *  - Cache ONLY safe, static public HTML/CSS/JS/image assets.
 *  - NEVER cache API responses (/exec or script.google.com), auth tokens,
 *    or private user dashboard data.
 */

const CACHE_NAME = 'food2work-public-v1';

const PUBLIC_SHELL_ASSETS = [
  './',
  './index.html',
  './404.html',
  './manifest.webmanifest',
  './assets/css/styles.css',
  './assets/js/main.js',
  './assets/images/logo.svg',
  './assets/images/icon-192.png',
  './assets/images/icon-512.png',
  './docs/index.html',
  './docs/about.html',
  './docs/mission.html',
  './docs/how-it-works.html',
  './docs/food-assistance.html',
  './docs/employment.html',
  './docs/workers.html',
  './docs/employers.html',
  './docs/ngos.html',
  './docs/donors.html',
  './docs/volunteers.html',
  './docs/contact.html',
  './docs/privacy.html',
  './docs/terms.html',
  './docs/documentation.html',
  './app/index.html',
  './app/assets/css/app.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        PUBLIC_SHELL_ASSETS.map((url) => cache.add(url))
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Strict security guard: never intercept or cache Apps Script API / external origins
  if (
    url.origin !== self.location.origin ||
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com') ||
    url.pathname.includes('/exec')
  ) {
    return;
  }

  // Network-first for HTML navigations (ensures fresh app shell, falls back offline)
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !url.pathname.includes('/app/')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // Stale-while-revalidate for safe static CSS/JS/images
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
