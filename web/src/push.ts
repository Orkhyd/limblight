// The site's notifications on this browser (src/webPush.ts sends them,
// public/sw.js shows them): whether they can work here, whether they're
// on, and turning them on or off. docs/features/website.md.

import { useCallback, useEffect, useState } from "react";
import { resilientFetch } from "./resilient";

export type PushState =
    // no service worker or Push API here (or `vite dev`, which has no worker)
    | "unsupported"
    // iPhone/iPad Safari: only an app added to the home screen gets them
    | "ios-install"
    | "loading"
    | "on"
    // nobody's asked yet, or the subscription was lost: offer it
    | "off"
    // said no in the browser's own prompt; it won't ask again by itself
    | "denied";

const isIos = () =>
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    // iPadOS says it's a Mac
    (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

const isStandalone = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;

const supported = () =>
    import.meta.env.MODE !== "demo" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

// The worker only exists in a production build (main.tsx): without one,
// serviceWorker.ready would never settle.
const registration = async () =>
    "serviceWorker" in navigator
        ? ((await navigator.serviceWorker.getRegistration()) ?? null)
        : null;

const keyBytes = (base64url: string) => {
    const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

const post = async (path: string, body: unknown) => {
    const res = await resilientFetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Échec (${res.status}), réessaie.`);
};

const fetchKey = async () => {
    const res = await resilientFetch("/api/push");
    if (!res.ok) throw new Error(`Échec (${res.status}), réessaie.`);
    return ((await res.json()) as { publicKey: string }).publicKey;
};

const subscribe = async (reg: ServiceWorkerRegistration) => {
    const publicKey = await fetchKey();
    let sub = await reg.pushManager.getSubscription();
    // Subscribed with another key (the server's was remade): start over.
    const current = sub?.options.applicationServerKey;
    if (sub && current) {
        const same =
            new Uint8Array(current).join() === keyBytes(publicKey).join();
        if (!same) {
            await sub.unsubscribe();
            sub = null;
        }
    }
    sub ??= await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
    });
    await post("/api/push/subscribe", sub.toJSON());
};

export const usePush = () => {
    const [state, setState] = useState<PushState>("loading");
    const [error, setError] = useState<string | null>(null);
    // the browser's prompt is up, or the server is being told
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let alive = true;
        (async (): Promise<PushState> => {
            if (!supported()) {
                return isIos() && !isStandalone()
                    ? "ios-install"
                    : "unsupported";
            }
            const reg = await registration();
            if (reg === null) return "unsupported";
            if (Notification.permission === "denied") return "denied";
            const sub = await reg.pushManager.getSubscription();
            if (Notification.permission !== "granted" || sub === null) {
                return "off";
            }
            // Tell the server again on every visit: it may have dropped
            // this one, or someone else may be signed in on this browser.
            await subscribe(reg).catch(() => {});
            return "on";
        })()
            .catch((): PushState => "unsupported")
            .then((s) => alive && setState(s));
        return () => {
            alive = false;
        };
    }, []);

    // Called straight from the click: Safari only shows its prompt when
    // asked inside the gesture, so nothing is awaited before it.
    const enable = useCallback(() => {
        setError(null);
        const asked = Notification.requestPermission();
        setBusy(true);
        (async () => {
            const permission = await asked;
            if (permission === "denied") return setState("denied");
            if (permission !== "granted") return setState("off");
            const reg = await registration();
            if (reg === null) return setState("unsupported");
            await subscribe(reg);
            setState("on");
        })()
            .catch((e: Error) => {
                setError(e.message);
                setState("off");
            })
            .finally(() => setBusy(false));
    }, []);

    const disable = useCallback(() => {
        setError(null);
        setBusy(true);
        (async () => {
            const sub = await (await registration())?.pushManager
                .getSubscription()
                .catch(() => null);
            if (sub) {
                await post("/api/push/unsubscribe", {
                    endpoint: sub.endpoint,
                });
                await sub.unsubscribe();
            }
            setState("off");
        })()
            .catch((e: Error) => {
                setError(e.message);
                setState("on");
            })
            .finally(() => setBusy(false));
    }, []);

    return { state, error, busy, enable, disable };
};

// "Plus tard" on the offer: remembered on this browser (not just the tab),
// so the big offer doesn't come back every visit -- the small bell does.
const DISMISSED_KEY = "limblight:push.dismissed";

export const useDismissed = () => {
    const [dismissed, setDismissed] = useState(() => {
        try {
            return localStorage.getItem(DISMISSED_KEY) === "1";
        } catch {
            return false;
        }
    });
    const set = useCallback((value: boolean) => {
        setDismissed(value);
        try {
            if (value) localStorage.setItem(DISMISSED_KEY, "1");
            else localStorage.removeItem(DISMISSED_KEY);
        } catch {
            // this visit only
        }
    }, []);
    return [dismissed, set] as const;
};
