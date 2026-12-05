// The site riding out a deploy (README, "Updates without interruption"):
// while the bot restarts, the reverse proxy answers 502/504 and requests
// fail outright. A request is tried again for a little while instead,
// with a banner meanwhile ("Mise à jour…") -- the restart is a few
// seconds, so it usually just looks slow.
//
// Only what's safe to send twice is retried: any GET; a POST only when the
// proxy says the server wasn't reached (502, 504) -- never after a network
// error, which could come after the server already acted on it.

const GIVE_UP_MS = 30_000;
const UPSTREAM_DOWN = new Set([502, 503, 504]);

let updating = false;
const listeners = new Set<() => void>();
const setUpdating = (value: boolean) => {
    if (value === updating) return;
    updating = value;
    for (const l of listeners) l();
};

// For the banner (App.tsx's useSyncExternalStore). No React here: the
// tests run without the site's dependencies installed.
export const subscribeUpdating = (l: () => void) => {
    listeners.add(l);
    return () => {
        listeners.delete(l);
    };
};
export const isUpdating = () => updating;

export const resilientFetch = async (
    input: string,
    init?: RequestInit,
): Promise<Response> => {
    const safe = (init?.method ?? "GET").toUpperCase() === "GET";
    const started = Date.now();
    let pause = 500;
    for (;;) {
        let res: Response | null = null;
        let failure: unknown = null;
        try {
            res = await fetch(input, init);
        } catch (e) {
            failure = e;
        }
        const retry =
            Date.now() - started < GIVE_UP_MS &&
            (res === null
                ? safe
                : safe
                  ? UPSTREAM_DOWN.has(res.status)
                  : res.status === 502 || res.status === 504);
        if (!retry) {
            setUpdating(false);
            if (res) return res;
            throw failure;
        }
        setUpdating(true);
        await new Promise((r) => setTimeout(r, pause));
        pause = Math.min(pause * 1.6, 3000);
    }
};
