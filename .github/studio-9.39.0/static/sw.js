// 9.39.0: network-only worker retires stale Music Vault application caches.
// No cached shell, API data or audio stream can shadow a server update.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for (const key of await caches.keys()) if (/music.?vault|^mv[-_]/i.test(key)) await caches.delete(key);
  await self.clients.claim();
})()));
