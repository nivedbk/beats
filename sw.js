const CACHE_NAME = 'beats-v11';
const ASSETS = ['./', './index.html', './manifest.json', './icon.svg'];

function openShareDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('BeatsShareDB', 1);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('sharedFiles')) {
        db.createObjectStore('sharedFiles', { autoIncrement: true });
      }
    };
    req.onsuccess = (event) => resolve(event.target.result);
    req.onerror = () => reject(req.error);
  });
}

async function queueSharedFiles(files) {
  if (!files || files.length === 0) return;
  const db = await openShareDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sharedFiles', 'readwrite');
    const store = tx.objectStore('sharedFiles');
    for (const file of files) {
      store.add({ file, addedAt: Date.now() });
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(
      (async () => {
        try {
          const formData = await req.formData();
          const files = [];
          for (const value of formData.values()) {
            if (value && typeof value === 'object' && typeof value.arrayBuffer === 'function') {
              files.push(value);
            }
          }
          await queueSharedFiles(files);
        } catch (err) {}
        return Response.redirect('./index.html?shared=1', 303);
      })()
    );
    return;
  }

  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req))
  );
});
