/* Service worker: the whole catalogue is static, so cache it all once and
   serve from the cache. New files land in the background on the next visit. */

var CACHE = 'hagarefa-v2';

var ASSETS = [
    './',
    './index.html',
    './app.css',
    './app.js',
    './data.js',
    './fonts.css',
    './manifest.json',
    './icon.svg'
];

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(CACHE).then(function (cache) {
            return cache.addAll(ASSETS);
        }).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (key) {
                if (key !== CACHE) return caches.delete(key);
                return null;
            }));
        }).then(function () {
            return self.clients.claim();
        })
    );
});

self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'GET') return;

    var url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    var indexUrl = new URL('./index.html', self.registration.scope).href;
    var cacheKey = request.mode === 'navigate' ? indexUrl : request.url;

    var network = fetch(request).then(function (response) {
        if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE).then(function (cache) {
                cache.put(cacheKey, copy);
            });
        }
        return response;
    });

    event.waitUntil(network.catch(function () {}));

    event.respondWith((function () {
        return caches.open(CACHE).then(function (cache) {
            return cache.match(cacheKey, { ignoreSearch: true }).then(function (cached) {
                if (cached) return cached;
                return network.catch(function () {
                    return cache.match(indexUrl).then(function (shell) {
                        return shell || new Response('', { status: 504, statusText: 'offline' });
                    });
                });
            });
        });
    })());
});
