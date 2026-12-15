// Numberblocks offline cache. Змінюй версію при оновленні файлів гри.
const VERSION = 'nb-v3';
const CORE = [
  './', './index.html', './manifest.json', './icon-192.png', './icon-512.png',
  './splash_screen.jpg', './welcome_poster.jpg',
  './welcome.mp3', './correct.mp3', './wrong.mp3', './milestone.mp3',
  './mode_add.mp3', './mode_sub.mp3', './mode_mul.mp3', './mode_split.mp3',
  './mode_hide.mp3', './mode_taller.mp3',
  ...Array.from({ length: 100 }, (_, i) => `./${i + 1}.png`)
];
// Великі файли качаємо у фоні (не блокують встановлення)
const BIG = [
  './dance_newyear.mp3', './welcome.mp4',
  ...Array.from({ length: 19 }, (_, i) => `./song_${i + 1}.mp3`)
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(CORE.map((u) => cache.add(u)));
    self.skipWaiting();
    // фонове кешування великих файлів
    event.waitUntil(Promise.allSettled(BIG.map((u) => cache.add(u))));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Safari/iOS просить аудіо та відео частинами (Range) — віддаємо їх із кешу
async function rangeResponse(request, cached) {
  const buf = await cached.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') || '');
  const size = buf.byteLength;
  let start = m && m[1] ? parseInt(m[1], 10) : 0;
  let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
  if (end >= size) end = size - 1;
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const isPage = req.mode === 'navigate' || req.url.endsWith('index.html');

    // Сторінка гри: спочатку мережа (щоб оновлення приходили), без мережі — кеш
    if (isPage) {
      try {
        const fresh = await fetch(req);
        if (fresh.ok) cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (e) {
        return (await cache.match('./index.html', { ignoreSearch: true })) || Response.error();
      }
    }

    // Решта: спочатку кеш (ігноруємо ?v=...), інакше мережа + запис у кеш
    const cached = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
    if (cached) {
      return req.headers.has('range') ? rangeResponse(req, cached) : cached;
    }
    try {
      const fresh = await fetch(req);
      if (fresh.ok && fresh.status === 200) cache.put(req, fresh.clone());
      return fresh;
    } catch (e) {
      return Response.error();
    }
  })());
});
