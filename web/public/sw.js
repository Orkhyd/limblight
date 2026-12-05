// Limblight's service worker: makes the site installable and opens it
// offline (the shell; the archive itself needs the API).
//
// Only same-origin GETs outside /api/ are handled. The API stays
// network-only -- it's behind login and must never be served stale --
// and cross-origin images (TMDB, Discord) are left to the browser: a
// fetch from here would go through connect-src 'self' and be refused.
const SHELL = "limblight-shell-v1";
const ASSETS = "limblight-assets-v1";

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(SHELL)
            .then((cache) => cache.add("/"))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((k) => k !== SHELL && k !== ASSETS)
                        .map((k) => caches.delete(k)),
                ),
            )
            .then(() => self.clients.claim()),
    );
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    const url = new URL(req.url);
    if (req.method !== "GET" || url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/events/"))
        return;

    if (req.mode === "navigate") {
        // Network first: a deploy must show up on the next open. The
        // cached copy is only the offline fallback.
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res.ok) {
                        const copy = res.clone();
                        caches.open(SHELL).then((c) => c.put("/", copy));
                    }
                    return res;
                })
                .catch(() => caches.match("/")),
        );
        return;
    }

    // Vite fingerprints assets/ (index-<hash>.js): a cached one is never
    // stale. The rest (icons, emoji) are served from cache and refreshed
    // behind it.
    const fingerprinted = url.pathname.startsWith("/assets/");
    event.respondWith(
        caches.open(ASSETS).then(async (cache) => {
            const cached = await cache.match(req);
            if (cached && fingerprinted) return cached;
            const fresh = fetch(req).then((res) => {
                if (res.ok) cache.put(req, res.clone());
                return res;
            });
            if (cached) {
                fresh.catch(() => {});
                return cached;
            }
            return fresh;
        }),
    );
});

// Notifications (src/webPush.ts): a demande that's ready. The payload is
// { title, body, url, image?, tag? }; a click opens (or brings forward)
// the site at that url.
self.addEventListener("push", (event) => {
    let message = {};
    try {
        message = event.data ? event.data.json() : {};
    } catch {
        message = { title: event.data ? event.data.text() : "" };
    }
    const title = message.title || "Limblight";
    event.waitUntil(
        self.registration.showNotification(title, {
            body: message.body || "",
            icon: message.image || "/icon-192.png",
            // white on transparent: Android draws only its shape
            badge: "/badge-96.png",
            tag: message.tag,
            data: { url: message.url || "/" },
        }),
    );
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const target = new URL(
        event.notification.data?.url || "/",
        self.location.origin,
    ).href;
    event.waitUntil(
        self.clients
            .matchAll({ type: "window", includeUncontrolled: true })
            .then(async (windows) => {
                const open = windows.find(
                    (w) => new URL(w.url).origin === self.location.origin,
                );
                if (open) {
                    await open.focus();
                    return open.navigate(target).catch(() => {});
                }
                return self.clients.openWindow(target);
            }),
    );
});
