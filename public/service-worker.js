/* Service Worker: supports offline caching and background sync.
   Register this at /service-worker.js and ensure it's served with proper headers.
*/

const CACHE_NAME = 'driver-tracker-v1';
const ASSETS = [
    '/', '/index.html', '/app.js', '/manifest.json'
];

// on install: cache the app shell
self.addEventListener('install', evt => {
    evt.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', evt => {
    evt.waitUntil(self.clients.claim());
});

// fetch handler: serve from cache first for app shell
self.addEventListener('fetch', evt => {
    const req = evt.request;
    if (req.method !== 'GET') return;
    evt.respondWith(
        caches.match(req).then(stored => stored || fetch(req).then(res => {
            // optionally cache new GETs (careful with dynamic APIs)
            return res;
        }))
    );
});

// Background Sync event: flush queued locations stored via IndexedDB (from page or SW)
self.addEventListener('sync', event => {
    if (event.tag === 'sync-locations') {
        event.waitUntil(flushLocationsFromIDB());
    }
});

/* helper: open IDB and flush items
   This code uses idb-like minimal helper for the service worker's own context.
*/
async function openDB() {
    return new Promise((resolve, reject) => {
        const r = indexedDB.open('trackingDB', 1);
        r.onupgradeneeded = e => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('locations')) db.createObjectStore('locations', { keyPath: 'id', autoIncrement: true });
            resolve(db);
        };
        r.onsuccess = e => resolve(e.target.result);
        r.onerror = e => reject(e.target.error);
    });
}

async function flushLocationsFromIDB() {
    try {
        const db = await openDB();
        const tx = db.transaction('locations', 'readwrite');
        const store = tx.objectStore('locations');
        const getAllReq = store.getAll();
        await new Promise((res, rej) => { getAllReq.onsuccess = res; getAllReq.onerror = rej; });
        const items = getAllReq.result || [];
        if (items.length === 0) return true;

        // Group by driverId if needed to send batch per driver endpoint
        // For simple case, POST to /drivers/:id/location/batch if driverId included
        const byDriver = items.reduce((acc, it) => {
            (acc[it.driverId] = acc[it.driverId] || []).push(it);
            return acc;
        }, {});

        for (const driverId of Object.keys(byDriver)) {
            const batch = byDriver[driverId];
            // remove internal id props before sending
            const payload = { locations: batch.map(({id, ...rest})=>rest) };
            const token = (batch[0] && batch[0].sessionToken) || '';
            const url = `/drivers/${driverId}/location/batch`;
            await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify(payload)
            });
        }

        // Clear store on success
        store.clear();
        return true;
    } catch (err) {
        console.error('SW flush failed', err);
        return false;
    }
}
