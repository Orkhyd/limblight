// "Qui est là" (docs/features/live-presence.md): who else is on the same
// page of the site right now, their cursors, and a check when two meet.
// The server only relays: rooms are pages (the hash route), a socket is in
// at most one. Pure parts here; the sockets are in ApiServer.

export type LiveIn =
    | { readonly t: "page"; readonly route: string | null }
    | { readonly t: "cursor"; readonly x: number; readonly y: number }
    | { readonly t: "cursor-gone" }
    | {
          readonly t: "check";
          readonly with: string;
          readonly x: number;
          readonly y: number;
      };

export interface LivePeer {
    readonly id: string;
    readonly name: string;
    readonly avatarUrl: string | null;
    readonly color: string;
}

export type LiveOut =
    | { readonly t: "peers"; readonly peers: ReadonlyArray<LivePeer> }
    // Everyone connected and the page they're on: shown on the lists
    // (who's on which séance right now).
    | {
          readonly t: "where";
          readonly where: ReadonlyArray<{
              readonly peer: LivePeer;
              readonly route: string;
          }>;
      }
    | {
          readonly t: "cursor";
          readonly id: string;
          readonly x: number;
          readonly y: number;
      }
    | { readonly t: "cursor-gone"; readonly id: string }
    // someone pinged you about a page (src/web/pings.ts)
    | {
          readonly t: "ping";
          readonly id: string;
          readonly from: LivePeer;
          readonly route: string;
          readonly label: string;
          readonly note: string | null;
      }
    | {
          readonly t: "check";
          readonly from: string;
          readonly x: number;
          readonly y: number;
      };

export const PLEX_LIVE_ROUTE = "#/plex";

const DISCORD_ID = /^\d{5,25}$/;
const PLEX_GUEST_ID = /^plex:[1-9]\d{0,15}$/;

export const isLiveUserId = (id: string): boolean =>
    DISCORD_ID.test(id) || PLEX_GUEST_ID.test(id);

// Plex guests may only be in the /plex hub's room (or hidden/null);
// never in any archive page's room.
export const canJoinLiveRoute = (
    route: string | null,
    guest: boolean,
): boolean => !guest || route === null || route === PLEX_LIVE_ROUTE;

const ROUTE_MAX = 200;
// x is a fraction of the page's width (layouts differ by screen), y page
// pixels from the top.
const finite = (v: unknown, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

// What a client sent, checked; null for anything else.
export const parseLiveIn = (raw: string): LiveIn | null => {
    if (raw.length > 500) return null;
    let o: Record<string, unknown>;
    try {
        o = JSON.parse(raw);
    } catch {
        return null;
    }
    if (typeof o !== "object" || o === null) return null;
    switch (o.t) {
        case "page":
            return o.route === null
                ? { t: "page", route: null }
                : typeof o.route === "string" &&
                    o.route.length <= ROUTE_MAX &&
                    o.route.startsWith("#")
                  ? { t: "page", route: o.route }
                  : null;
        case "cursor":
            return finite(o.x, 0, 1) && finite(o.y, 0, 200_000)
                ? { t: "cursor", x: o.x as number, y: o.y as number }
                : null;
        case "cursor-gone":
            return { t: "cursor-gone" };
        case "check":
            return typeof o.with === "string" &&
                isLiveUserId(o.with) &&
                finite(o.x, 0, 1) &&
                finite(o.y, 0, 200_000)
                ? {
                      t: "check",
                      with: o.with,
                      x: o.x as number,
                      y: o.y as number,
                  }
                : null;
        default:
            return null;
    }
};

// One colour per member, the same everywhere.
const COLORS = [
    "#ff4d79",
    "#4dd2ff",
    "#ffb84d",
    "#9d7bff",
    "#4dff9e",
    "#ff7b4d",
    "#ff4df0",
    "#d4ff4d",
];
export const colorOf = (userId: string) => {
    let h = 0;
    for (const c of userId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return COLORS[h % COLORS.length] as string;
};

// Two cursors this close (screen pixels) meet; they must part this far
// before they can meet again.
export const MEET_PX = 28;
export const PART_PX = 90;

// Of a pair, the one who announces the check (both see the cursors meet;
// only one says so, or each would get two).
export const announcesCheck = (me: string, other: string) => me < other;
