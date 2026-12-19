// Service Worker for Archie Chatbot PWA
//
// No caching: the old cache-first worker (archie-v1) kept serving a stale
// index.html after each deploy, whose hashed bundle no longer existed, so
// returning visitors got a blank page. This worker clears every old cache,
// takes over open tabs and reloads them once so they pick up the live page.
// Without a fetch handler every request goes straight to the network.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const hadCache = names.length > 0;
    await Promise.all(names.map(name => caches.delete(name)));
    await self.clients.claim();
    if (hadCache) {
      const windows = await self.clients.matchAll({ type: 'window' });
      windows.forEach(client => client.navigate(client.url));
    }
  })());
});
