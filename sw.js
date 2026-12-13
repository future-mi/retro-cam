// 레트로 캠 서비스 워커: 앱 파일만 기기에 저장해 오프라인에서도 실행되게 합니다.
// 사진·동영상은 절대 여기를 거치지 않으며, 같은 주소(자기 사이트) 외의 요청은 다루지 않습니다.
const VERSION = 'retrocam-v1';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    // 저장된 파일을 먼저 쓰고, 인터넷이 되면 뒤에서 조용히 최신 버전으로 갱신합니다.
    const refresh = fetch(req).then((res) => {
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        cache.put(req, copy);
      }
      return res;
    }).catch(() => null);

    if (hit) {
      event.waitUntil(refresh);
      return hit;
    }
    const net = await refresh;
    if (net) return net;
    if (req.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    return new Response('오프라인 상태입니다.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  })());
});
