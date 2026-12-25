// Офлайн ажиллагаа. V-г гараар бүү өөрчил: «Бүтээл/Зургийн метр/huvilbar.mjs» файлуудын агуулгаас тооцож бичнэ.
// Нэг хувилбарын бүх файл хамт татагдаж, хамт солигдоно (шинэ, хуучин файл холилдохгүй).
const V = 'metr-82bbcf32', CORE = ['./', 'index.html', 'app.js', 'core.js', 'detect.js', 'draw.js', 'text.js', 'photo.js', 'find.js', 'worker.js', 'auto.js', 'pdf.js', 'manifest.webmanifest', 'img/demo.webp', 'img/icon-192.png', 'img/icon-180.png', 'img/jishee.jpg', 'hemjih-huudas.pdf'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('metr-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => { if (r.status === 200) c.put(e.request, r.clone()); return r; }))));   // бусад файл (3D скан, хэвлэх хуудас, жишээ зураг) анх нээхэд хадгалагдана
});
