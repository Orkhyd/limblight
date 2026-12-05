import { useEffect, useState } from "react";

// Hash routing: the build stays a folder of static files that any server
// (or none, opened from disk) can host without rewrite rules.
export type Route =
    | { readonly page: "encodes" }
    | { readonly page: "edit"; readonly tmdbId: number }
    | { readonly page: "tracks"; readonly tmdbId: number }
    | { readonly page: "sessions" }
    | { readonly page: "session"; readonly id: string }
    | { readonly page: "film"; readonly tmdbId: number }
    | { readonly page: "stats" }
    | { readonly page: "tags"; readonly tag: string | null }
    | { readonly page: "sagas"; readonly saga: string | null }
    | { readonly page: "feed" }
    | { readonly page: "duels" }
    | { readonly page: "inbox" }
    | { readonly page: "requests" }
    | { readonly page: "shows" }
    | { readonly page: "profile"; readonly id: string }
    | { readonly page: "show"; readonly tmdbId: number }
    | { readonly page: "salle" }
    | { readonly page: "diary" }
    | { readonly page: "settings" }
    | { readonly page: "event" };

export const parseRoute = (hash: string): Route => {
    const [, page, arg, sub] = hash.replace(/^#/, "").split("/");
    const decoded = arg ? decodeURIComponent(arg) : null;
    switch (page) {
        case "encodages":
            return arg === "montage" && Number(sub) > 0
                ? { page: "edit", tmdbId: Number(sub) }
                : arg === "pistes" && Number(sub) > 0
                  ? { page: "tracks", tmdbId: Number(sub) }
                  : { page: "encodes" };
        case "s":
            return decoded
                ? { page: "session", id: decoded }
                : { page: "sessions" };
        case "f":
            return Number(decoded) > 0
                ? { page: "film", tmdbId: Number(decoded) }
                : { page: "sessions" };
        case "stats":
            return { page: "stats" };
        case "tags":
            return { page: "tags", tag: decoded };
        case "sagas":
            return { page: "sagas", saga: decoded };
        case "fil":
            return { page: "feed" };
        case "duels":
            return { page: "duels" };
        case "inbox":
            return { page: "inbox" };
        case "demandes":
            return { page: "requests" };
        case "series":
            return { page: "shows" };
        case "u":
            return decoded && /^\d{5,25}$/.test(decoded)
                ? { page: "profile", id: decoded }
                : { page: "sessions" };
        case "serie":
            return Number(decoded) > 0
                ? { page: "show", tmdbId: Number(decoded) }
                : { page: "shows" };
        case "salle":
            return { page: "salle" };
        case "diary":
            return { page: "diary" };
        case "reglages":
            return { page: "settings" };
        case "evenement":
            return { page: "event" };
        default:
            return { page: "sessions" };
    }
};

export const href = {
    encodes: "#/encodages",
    edit: (tmdbId: number) => `#/encodages/montage/${tmdbId}`,
    tracks: (tmdbId: number) => `#/encodages/pistes/${tmdbId}`,
    sessions: "#/",
    session: (id: string) => `#/s/${encodeURIComponent(id)}`,
    film: (tmdbId: number) => `#/f/${tmdbId}`,
    stats: "#/stats",
    tags: (tag?: string) =>
        tag ? `#/tags/${encodeURIComponent(tag)}` : "#/tags",
    sagas: (id?: string) =>
        id ? `#/sagas/${encodeURIComponent(id)}` : "#/sagas",
    feed: "#/fil",
    duels: "#/duels",
    inbox: "#/inbox",
    requests: "#/demandes",
    shows: "#/series",
    profile: (id: string) => `#/u/${encodeURIComponent(id)}`,
    show: (tmdbId: number) => `#/serie/${tmdbId}`,
    salle: "#/salle",
    diary: "#/diary",
    settings: "#/reglages",
    event: "#/evenement",
};

// Back/forward should land where the page was left; following a link
// should start at the top. popstate can't tell them apart (it also fires
// for a plain #link click), so every history entry gets a number in
// history.state the first time it's visited: an entry that already has
// one is being returned to.
const scrollByEntry = new Map<number, number>();
let entryCounter = 0;
let currentEntry = 0;

const entryOf = () => {
    const known = (history.state as { limblightEntry?: number } | null)
        ?.limblightEntry;
    if (known !== undefined) return { entry: known, returning: true };
    entryCounter += 1;
    history.replaceState({ limblightEntry: entryCounter }, "");
    return { entry: entryCounter, returning: false };
};

// Twice, because the new page renders in the frame after the route
// change; "instant" overrides the smooth scrolling set on html.
const scrollAfterRender = (top: number) =>
    requestAnimationFrame(() =>
        requestAnimationFrame(() =>
            window.scrollTo({ top, behavior: "instant" }),
        ),
    );

// Once the list has rendered, bring a film's row (or wall tile) to the
// middle of the screen and flash it. False when it isn't on the list
// (filtered out by the tab or the search), so the caller can fall back.
const FOCUS_CLASS = "is-focused";
const focusFilm = (sessionId: string): boolean => {
    const el = document.querySelector<HTMLElement>(
        `.page a[href="${href.session(sessionId)}"]`,
    );
    if (!el) return false;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    el.classList.add(FOCUS_CLASS);
    setTimeout(() => el.classList.remove(FOCUS_CLASS), 1600);
    return true;
};

// The film Escape was pressed on, to land the list on it.
let pendingFocus: string | null = null;

// The history entry of the last list page visited, so Escape on a film
// goes *back* to it rather than pushing a fresh list; the list then
// scrolls to the film you were on (even after ←/→ moved you to another
// one), or failing that to where you'd left it. Falls back to a plain
// link when the film was opened directly.
let lastListEntry: number | null = null;
// Entry numbers count up forever, but the browser's history doesn't:
// going back then following a link discards the entries ahead. So the
// distance to go back is taken from this mirror of the actual history
// order (trimmed the same way), never from the numbers themselves --
// subtracting those sent history.go() out of range after any back-then-
// link, which the browser silently ignores (Escape did nothing).
let stack: number[] = [];
let stackIndex = -1;
const visit = (entry: number, returning: boolean) => {
    // Re-visiting the entry we're on is a no-op -- React's StrictMode
    // mounts useRoute twice in dev, which would record the first page
    // twice and send Escape one entry too far back.
    if (stack[stackIndex] === entry) return;
    const at = returning ? stack.indexOf(entry) : -1;
    if (at >= 0) {
        stackIndex = at;
        return;
    }
    stack = [...stack.slice(0, stackIndex + 1), entry];
    stackIndex = stack.length - 1;
};

export const backToList = (focusSessionId?: string) => {
    pendingFocus = focusSessionId ?? null;
    const listIndex =
        lastListEntry === null ? -1 : stack.indexOf(lastListEntry);
    if (listIndex >= 0 && listIndex < stackIndex) {
        history.go(listIndex - stackIndex);
    } else {
        location.hash = href.sessions;
    }
};

// Walking from one séance to its neighbour (swipe, ←/→, the pager)
// swaps the page in place rather than stacking a history entry: back
// (the phone's button or gesture, which has no Escape) then leaves the
// walk for the list, centred on the séance you ended on, instead of
// stepping back through every one. Same entry number, so the history
// mirror above stays true; replaceState fires no hashchange, so one is
// sent by hand, and `walking` tells it this is a new page (top of the
// page), not a return to the entry's saved scroll.
let walking = false;
export const walkTo = (hash: string) => {
    walking = true;
    history.replaceState(history.state, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
};

export const useRoute = (): Route => {
    const [route, setRoute] = useState(() => parseRoute(location.hash));
    useEffect(() => {
        history.scrollRestoration = "manual";
        const first = entryOf();
        currentEntry = first.entry;
        visit(first.entry, false);
        if (parseRoute(location.hash).page === "sessions")
            lastListEntry = first.entry;
        entryCounter = Math.max(entryCounter, first.entry);

        let shown = parseRoute(location.hash);
        const onChange = () => {
            const walked = walking;
            walking = false;
            const left = shown;
            const next = parseRoute(location.hash);
            shown = next;
            if (walked) {
                // Same entry, another séance: nothing to record.
                setRoute(next);
                scrollAfterRender(0);
                return;
            }
            scrollByEntry.set(currentEntry, window.scrollY);
            const { entry, returning } = entryOf();
            currentEntry = entry;
            visit(entry, returning);
            if (next.page === "sessions") lastListEntry = entry;
            setRoute(next);
            const top = returning ? (scrollByEntry.get(entry) ?? 0) : 0;
            // Back from a séance (Escape says which one itself): the list
            // lands on the one you were on, which after a walk isn't the
            // one you'd opened.
            const backFrom =
                returning && left.page === "session" ? left.id : null;
            const focus =
                next.page === "sessions" ? (pendingFocus ?? backFrom) : null;
            pendingFocus = null;
            if (focus === null) {
                scrollAfterRender(top);
            } else {
                requestAnimationFrame(() =>
                    requestAnimationFrame(() => {
                        if (!focusFilm(focus))
                            window.scrollTo({ top, behavior: "instant" });
                    }),
                );
            }
        };
        window.addEventListener("hashchange", onChange);
        return () => window.removeEventListener("hashchange", onChange);
    }, []);
    return route;
};
