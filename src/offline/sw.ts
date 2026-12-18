/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

// App shell: HTML, JS, CSS, fonts and icons. Scene media is never precached.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
clientsClaim();

// Single-page app: every navigation gets the cached shell.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/media\//, /^\/render\.html/] }));

// Thumbnails are cached as you browse, so galleries you've seen work offline.
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/thumbs/'),
  new StaleWhileRevalidate({ cacheName: 'we-thumbs-v1', plugins: [new ExpirationPlugin({ maxEntries: 200 })] }),
);

// /media/ is deliberately not intercepted. Downloads are written to Cache
// Storage by the app after checksum verification (src/offline/downloads.ts)
// and played back from there, so nothing is cached implicitly.

self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
