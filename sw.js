// نبرد شاهان — سرویس‌ورکرِ خودترمیم (v116)
// قرارداد: ثابتِ CACHE باید دقیقاً با NBARD_VERSION در src/game/version.ts یکی باشد
// (با پیشوندِ «nbard-shahan-»). بامپِ نسخه = پاک‌سازیِ خودکارِ کش‌های کهنه در activate.
const CACHE = 'nbard-shahan-v123-sanjesh-o-rahnama';

const SHELL = ['/', '/manifest.json', '/icon.png'];

self.addEventListener('install', (e) => {
  // پیش‌بارگذاریِ پوسته — حتی اگر نخستینِ لودِ کنترل‌شده شکست بخورد، همیشه
  // یک HTMLِ قابل‌سرو از کش هست (ریشه‌ی «ریلود → صفحه‌ی خطای پروکسی» بسته می‌شود).
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'no-cache' })).catch(() => { /* ignore */ }))))
      .catch(() => { /* نصب هرگز شکست نخورد کند */ })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // مسیرهای dev/HMR — هرگز دستکاری نشوند: مستقیم از شبکه؛ آفلاین سریع و تمیز
  // شکست بخورند تا بوتِ صفحه رویشان قفل نشود (HMR/hot-update/RSC-probe).
  const p = url.pathname;
  if (
    p.includes('webpack-hmr') ||
    p.includes('hot-update') ||
    p.includes('__turbopack') ||
    p.includes('__nextjs') ||
    p.startsWith('/.well-known/')
  ) {
    return;
  }

  // v95 — چانک‌هایِ /_next/static نامِ هش‌دار دارند و محتوایشان هرگز عوض
  // نمی‌شود → cache-first: رفرشِ سرد به‌جایِ دانلودِ دوبارهٔ کلِ کد از کش
  // می‌آید (ریشه‌ی «رفرش ۶۳–۷۷ ثانیه روی میزبانِ کند»). HTML با network-first
  // همیشه به هش‌هایِ نسخه‌ی نو اشاره می‌کند — ناسازگاریِ نسخه ممکن نیست و
  // در activate هم کشِ نسخه‌ی کهنه کلاً پاک می‌شود.
  const isStaticChunk = p.startsWith('/_next/static/');
  if (isStaticChunk) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  const isDoc = req.mode === 'navigate' || req.destination === 'document';
  // اسکریپت/استایل همیشه network-first باشد تا HTML و chunkها همیشه هم‌نسخه باشند
  const isCode =
    req.destination === 'script' ||
    req.destination === 'style' ||
    req.destination === 'worker' ||
    req.destination === 'manifest' ||
    p.endsWith('/sw.js') ||
    p.includes('/_next/');
  // تصاویر/فونت/مدل/صدا: مستقل و امن — stale-while-revalidate
  const isAsset =
    req.destination === 'image' ||
    req.destination === 'font' ||
    req.destination === 'audio' ||
    p.includes('/sfx/') ||
    p.includes('/models/') ||
    p.includes('/arenas/');

  if (isDoc || isCode) {
    // network-first؛ پاسخِ «خطا»ی شبکه (پروکسی ۵xx/۴xx) هرگز بازنمایی نمی‌شود —
    // به‌جایش کش (نسخه‌ی سالمِ همین نسخه) سرو می‌شود تا کاربر هرگز صفحه‌ی خطای
    // خامِ پروکسی را به‌جای بازی نبیند. no-cache تا هر استقرارِ نو بلافاصله
    // خودش را نشان دهد (نه HTML/چانکِ کهنه‌ی HTTP-cache).
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(async (res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }
          const hit = await caches.match(req);
          return hit || res;
        })
        .catch(async () => {
          const hit = await caches.match(req);
          return (
            hit ||
            new Response('آفلاین', {
              status: 503,
              statusText: 'offline',
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  if (isAsset) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) {
          // به‌روزرسانیِ بی‌صدا در پس‌زمینه
          fetch(req)
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
            })
            .catch(() => { /* آفلاین — همان کش */ });
          return hit;
        }
        return fetch(req).then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        });
      })
    );
    return;
  }

  // بقیه: مستقیم از شبکه
});
