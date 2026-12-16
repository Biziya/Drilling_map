// Only the public shell. Identity, actions and business responses never enter Cache Storage.
const files = /* manifest */ [];
const prefix = 'drilling-map-shell:';
const version = prefix + files.find(path => path.endsWith('.js'));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(files)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key))
  )));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (request.method !== 'GET' || url.origin !== self.location.origin || !files.includes(path)) return;
  event.respondWith(fetch(request).catch(async error => {
    const cached = await (await caches.open(version)).match(path);
    if (!cached) throw error;
    return cached;
  }));
});
