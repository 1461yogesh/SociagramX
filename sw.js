/* SociagramX Phase 18–22: public static assets ONLY. No authenticated HTML/API/media. */
'use strict';
const CACHE = 'sgx-public-static-v3-0-4-2026-12-15';
const ROOT = new URL('./', self.location.href);
const STATIC = [
  'offline.html', 'js/studio.js', 'css/studio.css', 'css/style.css', 'css/polish.css', 'js/pwa.js',
  'assets/avatars/default.svg', 'assets/icons/sociagramx-192.png',
  'assets/icons/sociagramx-512.png'
];
const scopedURL = path => new URL(path, ROOT).href;
const isStaticAsset = url => {
  if (url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname) || url.search) return false;
  const path = url.pathname.slice(ROOT.pathname.length);
  return /^css\/[a-zA-Z0-9_-]+\.css$/.test(path) ||
    /^assets\/(?:avatars|icons)\/[a-zA-Z0-9_./-]+\.(?:svg|png|webp)$/.test(path) ||
    /^js\/(?:api|app|utils|global-shell|pwa|phase1822|phase2832|live-refresh|experience|studio|v3)\.js$/.test(path) ||
    /^(?:[a-zA-Z0-9_-]+\/){1,2}(?:script|style|polish|relationship)\.(?:js|css)$/.test(path);
};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.allSettled(STATIC.map(path => cache.add(scopedURL(path))))));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('sgx-public-static-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Authenticated routes ALWAYS use the network. Offline fallback has no private data.
  if (request.mode === 'navigate') {
    if (url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
    event.respondWith(fetch(request).catch(async () => (await caches.match(scopedURL('offline.html'))) || Response.error()));
    return;
  }
  // Never intercept cross-origin requests (Supabase/Auth/Storage/Turnstile/CDNs),
  // js/config.js (deploy-specific), or requests outside this fixed public allowlist.
  if (!isStaticAsset(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Network-first prevents serving old application logic indefinitely after releases.
    // Offline fallback is limited to previously cached public static assets.
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic' && !/no-store/i.test(response.headers.get('cache-control') || '')) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request);
      if (cached) return cached;
      throw error;
    }
  })());
});
