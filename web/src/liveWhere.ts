import { useSyncExternalStore } from "react";
import type { LivePeer } from "../../src/web/live";

// Who's on which page right now, as the live socket last said
// (components/LiveLayer.tsx keeps it up to date): the lists show it.
// Others only -- one's own tabs aren't news.

type Where = ReadonlyMap<string, ReadonlyArray<LivePeer>>;
let current: Where = new Map();
const listeners = new Set<() => void>();

export const setLiveWhere = (
    where: ReadonlyArray<{ peer: LivePeer; route: string }>,
    meId: string,
) => {
    const byRoute = new Map<string, LivePeer[]>();
    for (const { peer, route } of where) {
        if (peer.id === meId) continue;
        byRoute.set(route, [...(byRoute.get(route) ?? []), peer]);
    }
    current = byRoute;
    for (const l of listeners) l();
};

export const useLiveWhere = (): Where =>
    useSyncExternalStore(
        (l) => {
            listeners.add(l);
            return () => listeners.delete(l);
        },
        () => current,
    );
