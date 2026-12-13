// Public-site worker: caches static public pages only. Never touches /app/ or API calls.
const V = 'f2w-public-v43';
const FILES = [
  './',
  'index.html',
  'about.html',
  'mission.html',
  'how-it-works.html',
  'food-assistance.html',
  'employment.html',
  'workers.html',
  'employers.html',
  'ngos.html',
  'donors.html',
  'volunteers.html',
  'contact.html',
  'privacy.html',
  'terms.html',
  'assets/css/site.css',
  'assets/js/site.js',
  'assets/favicon.svg'
];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/app/')) return;
  e.respondWith(
    fetch(r).then(x => {
      if (x.ok) { const c = x.clone(); caches.open(V).then(k => k.put(r, c)); }
      return x;
    }).catch(() => caches.match(r).then(m => m || caches.match('index.html')))
  );
});
