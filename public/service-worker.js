const SHELL_CACHE = "departmental-dashboard-shell-v1";

async function cacheAppShell(cache, htmlResponse) {
  const html = await htmlResponse.clone().text();
  await cache.put("/", htmlResponse.clone());
  await cache.put("/index.html", htmlResponse.clone());

  const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
    .map((match) => new URL(match[1], self.location.origin))
    .filter((url) => url.origin === self.location.origin)
    .map((url) => url.href);

  for (const assetUrl of assets) {
    if (await cache.match(assetUrl)) continue;
    const response = await fetch(assetUrl);
    if (!response.ok) {
      throw new Error(`Failed to cache app asset: ${assetUrl}`);
    }
    await cache.put(assetUrl, response);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const response = await fetch("/");
    if (!response.ok) {
      throw new Error("Could not load the dashboard to prepare offline access.");
    }

    const cache = await caches.open(SHELL_CACHE);
    await cacheAppShell(cache, response);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith("departmental-dashboard-shell-") && name !== SHELL_CACHE)
        .map((name) => caches.delete(name))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const requestUrl = new URL(request.url);
  if (request.method !== "GET" || requestUrl.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      let response;
      try {
        response = await fetch(request);
      } catch {
        const cachedPage = await caches.match("/index.html");
        if (cachedPage) return cachedPage;
        throw new Error("The dashboard has not been cached for offline use yet.");
      }

      if (response.ok) {
        try {
          const cache = await caches.open(SHELL_CACHE);
          await cacheAppShell(cache, response);
        } catch (cacheError) {
          console.error("Could not refresh the offline dashboard cache:", cacheError);
        }
      }

      return response;
    })());
    return;
  }

  if (request.destination === "script" || request.destination === "style") {
    event.respondWith((async () => {
      const cachedAsset = await caches.match(request);
      if (cachedAsset) return cachedAsset;

      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(SHELL_CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
