const CACHE_VERSION = 'v17.6-pro'; // ★ 强制清退旧缓存，解决一直不更新的问题
const CACHE_NAME = `pl-cache-${CACHE_VERSION}`;

// 离线应用壳：移除了已删除的 fpl.json
const APP_SHELL = [
    './', './index.html', './data.json', './about.html'
];

const DATA_FILES = new Set(['/data.json']);

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => Promise.allSettled(
                APP_SHELL.map(url => cache.add(url).catch(() => null))
            ))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys.filter(k => k.startsWith('pl-cache-') && k !== CACHE_NAME)
                    .map(k => caches.delete(k))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

function offlineFallback(pathname) {
    if (DATA_FILES.has(pathname)) {
        return new Response(
            JSON.stringify({ error: 'offline', message: '离线且无缓存' }),
            { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
        );
    }
    const indexUrl = new URL('./index.html', self.registration.scope).href;
    return caches.match(indexUrl).then(c => c || new Response('Offline', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    }));
}

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    if (url.hostname.includes('fantasy.premierleague.com') ||
        url.hostname.includes('premierleague.com') ||
        url.hostname.includes('api.groq.com')) {
        return;
    }

    if (url.hostname.includes('fonts.googleapis.com') ||
        url.hostname.includes('fonts.gstatic.com')) {
        return;
    }

    if (url.origin === self.location.origin) {
        const cacheKey = new Request(url.origin + url.pathname);

        event.respondWith((async () => {
            try {
                const res = await fetch(req, { cache: 'no-store' });
                if (res && res.status === 200) {
                    const clone = res.clone();
                    await caches.open(CACHE_NAME)
                        .then(cache => cache.put(cacheKey, clone))
                        .catch(() => {});
                }
                return res;
            } catch (e) {
                const cached = await caches.match(cacheKey);
                return cached || offlineFallback(url.pathname);
            }
        })());
        return;
    }
});