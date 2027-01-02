// A network-only replacement at the original scope. Do not touch any study
// records here. The page verifies identity and control before retiring caches.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (event.data === 'edition' && event.ports[0]) event.ports[0].postMessage('quiz-2');
});
