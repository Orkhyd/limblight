import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    announcesCheck,
    type LiveOut,
    type LivePeer,
    MEET_PX,
    PART_PX,
} from "../../../src/web/live";
import { setLiveWhere } from "../liveWhere";
import { CheckBurst } from "./CheckBurst";
import { Avatar } from "./ui";

// "Qui est là" (docs/features/live-presence.md): who else is on this page
// right now (avatars in a corner), their cursors as they move, and a check
// -- a high five -- when two cursors meet. One socket per tab; the page is
// the hash route; a hidden tab leaves its page.

interface Cursor {
    readonly x: number; // fraction of the page's width
    readonly y: number; // page pixels
    readonly at: number;
}
interface Check {
    readonly id: number;
    readonly x: number; // page pixels
    readonly y: number;
    readonly peer: string;
}

const SEND_EVERY_MS = 40;
// A cursor not moved for this long fades (a phone's finger lifted).
const STALE_MS = 6000;

const pageWidth = () => document.documentElement.clientWidth;

export const LiveLayer = ({
    meId,
    onPing,
    route,
}: {
    meId: string;
    onPing?: (ping: Extract<LiveOut, { t: "ping" }>) => void;
    // Fixed room instead of the hash route (used by /plex, where the
    // hash isn't a route and would otherwise collide with #/).
    route?: string;
}) => {
    const onPingRef = useRef(onPing);
    onPingRef.current = onPing;
    const routeRef = useRef(route);
    routeRef.current = route;
    const [peers, setPeers] = useState<ReadonlyArray<LivePeer>>([]);
    const [cursors, setCursors] = useState<ReadonlyMap<string, Cursor>>(
        new Map(),
    );
    const [checks, setChecks] = useState<ReadonlyArray<Check>>([]);
    const [, tick] = useState(0);
    const socket = useRef<WebSocket | null>(null);
    const mine = useRef<{ x: number; y: number } | null>(null);
    // peers whose cursor is touching mine (until they part)
    const touching = useRef(new Set<string>());
    const cursorsRef = useRef(cursors);
    cursorsRef.current = cursors;

    const send = (msg: object) => {
        const ws = socket.current;
        if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    };

    const showCheck = (x: number, y: number, other: string) => {
        const check: Check = {
            id: Date.now() + Math.random(),
            x,
            y,
            peer: other,
        };
        setChecks((c) => [check, ...c]);
        setTimeout(
            () => setChecks((c) => c.filter((k) => k.id !== check.id)),
            1000,
        );
    };

    // Did my cursor just meet someone's? (screen distance, page coords)
    const meet = () => {
        const me = mine.current;
        if (!me) return;
        const w = pageWidth();
        for (const [id, c] of cursorsRef.current) {
            const d = Math.hypot(c.x * w - me.x, c.y - me.y);
            if (d < MEET_PX && !touching.current.has(id)) {
                touching.current.add(id);
                const x = (c.x * w + me.x) / 2;
                const y = (c.y + me.y) / 2;
                if (announcesCheck(meId, id)) {
                    send({ t: "check", with: id, x: x / w, y });
                    showCheck(x, y, id);
                }
            } else if (d > PART_PX) touching.current.delete(id);
        }
    };
    const meetRef = useRef(meet);
    meetRef.current = meet;

    // The socket, reconnecting with backoff.
    // biome-ignore lint/correctness/useExhaustiveDependencies: set up once; send and showCheck only read refs and setters
    useEffect(() => {
        let closed = false;
        let retry = 1000;
        let timer = 0;
        const connect = () => {
            const ws = new WebSocket(
                `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/live`,
            );
            socket.current = ws;
            ws.onopen = () => {
                retry = 1000;
                if (document.visibilityState === "visible")
                    ws.send(
                        JSON.stringify({
                            t: "page",
                            route: routeRef.current ?? (location.hash || "#/"),
                        }),
                    );
            };
            ws.onmessage = (e) => {
                const msg = JSON.parse(String(e.data)) as LiveOut;
                if (msg.t === "peers") {
                    setPeers(msg.peers);
                    const here = new Set(msg.peers.map((p) => p.id));
                    setCursors(
                        (c) => new Map([...c].filter(([id]) => here.has(id))),
                    );
                } else if (msg.t === "cursor") {
                    setCursors((c) =>
                        new Map(c).set(msg.id, {
                            x: msg.x,
                            y: msg.y,
                            at: Date.now(),
                        }),
                    );
                    requestAnimationFrame(() => meetRef.current());
                } else if (msg.t === "cursor-gone") {
                    setCursors((c) => {
                        const next = new Map(c);
                        next.delete(msg.id);
                        return next;
                    });
                } else if (msg.t === "where") {
                    setLiveWhere(msg.where, meId);
                } else if (msg.t === "ping") {
                    onPingRef.current?.(msg);
                } else if (msg.t === "check") {
                    touching.current.add(msg.from);
                    showCheck(msg.x * pageWidth(), msg.y, msg.from);
                }
            };
            ws.onclose = () => {
                socket.current = null;
                setLiveWhere([], meId);
                setPeers([]);
                setCursors(new Map());
                if (closed) return;
                timer = window.setTimeout(connect, retry);
                retry = Math.min(retry * 2, 30_000);
            };
        };
        connect();
        return () => {
            closed = true;
            clearTimeout(timer);
            socket.current?.close();
        };
    }, []);

    // The page I'm on: the fixed route or the hash; none while the tab is hidden.
    // biome-ignore lint/correctness/useExhaustiveDependencies: send only reads socket ref
    useEffect(() => {
        const page = () =>
            send({
                t: "page",
                route:
                    document.visibilityState === "visible"
                        ? (route ?? (location.hash || "#/"))
                        : null,
            });
        if (route === undefined) window.addEventListener("hashchange", page);
        document.addEventListener("visibilitychange", page);
        return () => {
            if (route === undefined)
                window.removeEventListener("hashchange", page);
            document.removeEventListener("visibilitychange", page);
        };
    }, [route]);

    // My cursor (or finger), sent at most every SEND_EVERY_MS.
    // biome-ignore lint/correctness/useExhaustiveDependencies: set up once; send and showCheck only read refs and setters
    useEffect(() => {
        let last = 0;
        let pending = 0;
        const flush = () => {
            pending = 0;
            last = Date.now();
            const me = mine.current;
            if (me) send({ t: "cursor", x: me.x / pageWidth(), y: me.y });
        };
        const move = (x: number, y: number) => {
            mine.current = { x, y };
            meetRef.current();
            if (pending) return;
            const wait = SEND_EVERY_MS - (Date.now() - last);
            pending = window.setTimeout(flush, Math.max(0, wait));
        };
        const onMouse = (e: MouseEvent) => move(e.pageX, e.pageY);
        const onTouch = (e: TouchEvent) => {
            const t = e.touches[0];
            if (t) move(t.pageX, t.pageY);
        };
        const gone = () => {
            mine.current = null;
            send({ t: "cursor-gone" });
        };
        window.addEventListener("mousemove", onMouse, { passive: true });
        window.addEventListener("touchstart", onTouch, { passive: true });
        window.addEventListener("touchmove", onTouch, { passive: true });
        document.documentElement.addEventListener("mouseleave", gone);
        return () => {
            clearTimeout(pending);
            window.removeEventListener("mousemove", onMouse);
            window.removeEventListener("touchstart", onTouch);
            window.removeEventListener("touchmove", onTouch);
            document.documentElement.removeEventListener("mouseleave", gone);
        };
    }, []);

    // Stale cursors fade: re-render now and then.
    useEffect(() => {
        if (cursors.size === 0) return;
        const t = setInterval(() => tick((n) => n + 1), 2000);
        return () => clearInterval(t);
    }, [cursors.size]);

    if (peers.length === 0 && checks.length === 0) return null;
    const w = pageWidth();
    const now = Date.now();
    return createPortal(
        <>
            <div className="live-layer" aria-hidden>
                {peers.map((p) => {
                    const c = cursors.get(p.id);
                    if (!c) return null;
                    return (
                        <div
                            key={p.id}
                            className={
                                now - c.at > STALE_MS
                                    ? "live-cursor is-stale"
                                    : "live-cursor"
                            }
                            style={{
                                transform: `translate3d(${c.x * w}px, ${c.y}px, 0)`,
                                color: p.color,
                            }}
                        >
                            <svg
                                viewBox="0 0 16 20"
                                width="16"
                                height="20"
                                aria-hidden="true"
                            >
                                <path
                                    d="M1 1 L1 16 L5 12 L8 19 L11 18 L8 11 L14 11 Z"
                                    fill="currentColor"
                                    stroke="#000"
                                    strokeWidth="1.2"
                                    strokeLinejoin="round"
                                />
                            </svg>
                            <span
                                className="live-cursor__name"
                                style={{ background: p.color }}
                            >
                                {p.name}
                            </span>
                        </div>
                    );
                })}
                {peers.map((peer) => {
                    const cursor = cursors.get(peer.id);
                    const hit = checks.find((k) => k.peer === peer.id);
                    const target =
                        cursor && now - cursor.at <= STALE_MS
                            ? { x: cursor.x * w, y: cursor.y }
                            : undefined;
                    return (
                        (target || hit) && (
                            <CheckBurst
                                key={peer.id}
                                target={target}
                                hit={hit}
                            />
                        )
                    );
                })}
            </div>
            {peers.length > 0 && (
                <div className="live-here" role="status">
                    <span className="mono">Ici aussi</span>
                    {peers.map((p) => (
                        <span
                            key={p.id}
                            className="live-here__who"
                            style={{ boxShadow: `0 0 0 2px ${p.color}` }}
                            title={p.name}
                        >
                            <Avatar
                                person={{
                                    id: p.id,
                                    name: p.name,
                                    avatarUrl: p.avatarUrl,
                                }}
                            />
                        </span>
                    ))}
                </div>
            )}
        </>,
        document.body,
    );
};
