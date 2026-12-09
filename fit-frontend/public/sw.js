const CACHE_SHELL = 'fnt-shell-v3';
const CACHE_STATIC = 'fnt-static-v3';
const ALLOWED_CACHES = new Set([CACHE_SHELL, CACHE_STATIC]);

// Strictly public, non-authenticated shell resources only.
const PRECACHE_URLS = [
  '/offline',
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/icons/brand-logo.jpg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_SHELL).then((cache) =>
      Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url))),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => !ALLOWED_CACHES.has(key)).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (type === 'CLEAR_CACHES') {
    const replyPort = event.ports?.[0];
    event.waitUntil(
      (async () => {
        try {
          const keys = await caches.keys();
          // Purge runtime/non-shell caches while preserving strictly public offline shell assets.
          await Promise.all(
            keys.filter((key) => key !== CACHE_SHELL).map((key) => caches.delete(key)),
          );
        } finally {
          replyPort?.postMessage({ ok: true });
        }
      })(),
    );
  }
});

function isShellAsset(pathname) {
  return (
    pathname.startsWith('/icons/') ||
    pathname === '/apple-touch-icon.png' ||
    pathname === '/manifest.webmanifest'
  );
}

function isDevOrTunnelHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.trycloudflare.com') ||
    hostname.endsWith('.ngrok-free.app') ||
    hostname.endsWith('.ngrok.io')
  );
}

function isSafeStaticAsset(pathname, hostname) {
  // Never cache unhashed Turbopack/dev chunks on local or tunnel hosts.
  if (pathname.startsWith('/_next/static/')) {
    return !isDevOrTunnelHost(hostname);
  }
  return isShellAsset(pathname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache authentication endpoints, BFF proxy calls, or private API responses.
  if (url.pathname.startsWith('/api/')) return;

  // Never cache authenticated RSC payloads.
  if (url.searchParams.has('_rsc') || req.headers.get('RSC') === '1') return;

  // Static immutable build chunks and public icons only.
  if (isSafeStaticAsset(url.pathname, url.hostname)) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        const cc = (res.headers.get('cache-control') || '').toLowerCase();
        const isNextChunk = url.pathname.startsWith('/_next/static/');
        const canCacheChunk = !isNextChunk || cc.includes('immutable');
        if (res.ok && res.type === 'basic' && canCacheChunk && !cc.includes('no-store') && !cc.includes('private')) {
          const targetCache = isShellAsset(url.pathname) ? CACHE_SHELL : CACHE_STATIC;
          const cache = await caches.open(targetCache);
          cache.put(req, res.clone()).catch(() => undefined);
        }
        return res;
      })(),
    );
    return;
  }

  // Document navigations always hit the network so server auth/proxy checks are never bypassed.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const fallback = await caches.match('/offline');
        if (fallback) return fallback;
        return new Response(
          '<!doctype html><html><body style="font-family:sans-serif;padding:2rem;background:#f7f5f0;color:#111214"><h1>You are offline</h1><p>Reconnect to open Fit N Track.</p></body></html>',
          { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } },
        );
      }),
    );
  }
});
