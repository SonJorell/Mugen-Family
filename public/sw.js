// Service worker of Fighter Family (MOB-06). No dependencies.
// - Install: downloads the shell listed in precache.json (written by the build): the page, the
//   bundles, the PWA icons and everything the menu and the selection need.
// - Fighters' sprites and super files are cached the first time they are used (stale-while-
//   revalidate), so a fighter played once online can fight the CPU offline.
// - Pages: network first, the cached page when offline.
// Every URL is relative to this file, so it works at the site root and under BASE_PATH.
const SHELL = 'fighter-shell-';
const RUNTIME = 'fighter-runtime';

/**
 * Cache key of a URL: no query, no repeated slashes (the game asks for «base//assets/…») and the
 * path decoded, so «Chivo[wght].ttf» and «Chivo%5Bwght%5D.ttf» are the same file.
 */
function cacheKey(input) {
  const url = new URL(input, self.registration.scope);
  let path = url.pathname.replace(/\/{2,}/g, '/');
  try { path = decodeURI(path); } catch { /* keep it as it is */ }
  return url.origin + path;
}
const lookup = request => caches.match(cacheKey(request.url), { ignoreVary: true });

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(new URL('precache.json', self.registration.scope), { cache: 'no-store' });
    const { version, files } = await response.json();
    const cache = await caches.open(SHELL + version);
    // Fresh copies (not the HTTP cache): public assets keep their names between builds.
    await Promise.all(files.map(async file => {
      const response = await fetch(new Request(new URL(file, self.registration.scope), { cache: 'reload' }));
      if (!response.ok) throw new Error(`precache ${file}: ${response.status}`);
      await cache.put(cacheKey(file), response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const response = await fetch(new URL('precache.json', self.registration.scope), { cache: 'no-store' }).catch(() => null);
    const current = response ? SHELL + (await response.json()).version : null;
    if (current) {
      let replaced = false;
      for (const key of await caches.keys()) {
        if (key.startsWith(SHELL) && key !== current) { await caches.delete(key); replaced = true; }
      }
      if (replaced) await caches.delete(RUNTIME);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/precache.json')
    || url.pathname === '/lan' || url.pathname.startsWith('/lan/')) return;
  // Range requests (video) go straight to the network.
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(request); } catch {
        return (await lookup(request)) ?? (await caches.match(cacheKey('index.html'), { ignoreVary: true })) ?? Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await lookup(request);
    const update = fetch(request).then(async response => {
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(RUNTIME);
        await cache.put(cacheKey(request.url), response.clone());
      }
      return response;
    });
    if (cached) { event.waitUntil(update.catch(() => undefined)); return cached; }
    return update;
  })());
});
