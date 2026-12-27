// The demo site (README, "Demo site"): the real web/ built with
// `--mode demo`, no bot behind it. Every /api call is answered from the
// anonymised JSON in /demo-api (web/demo-api), one file per GET, named
// after its path and query. Profile, session reviews and hotte edits
// stay in the visitor's browser.

import type {
    ApiArchive,
    ApiEventFilm,
    ApiEventHotte,
    ApiEventHotteAddResult,
    ApiEventHotteBoxResult,
    ApiPerson,
    ApiProfile,
    ApiProfileCurrentShow,
    ApiProfileFilm,
    ApiReaction,
    ApiShowCard,
    ApiTmdbPerson,
} from "../../src/web/apiTypes";
import {
    fallbackColorForKey,
    isHotteBoxIndex,
    matchBoxForColor,
} from "../../src/web/hotteBox";
import barCss from "./demoBar.css?inline";
import barMarkup from "./demoBar.html?raw";
import {
    applyPatch,
    type DemoCatalog,
    type ProfileOverlay,
    type ProfilePatch,
    searchCatalog,
    withOverlay,
} from "./demoProfile";

const BASE = "/demo-api";
const OVERLAY_KEY = "limblight.demo.profile";

// /api/profile?id=1 -> profile_id=1.json
export const demoFile = (path: string): string => {
    const url = new URL(path, "http://demo.invalid");
    url.searchParams.sort();
    return `${`${url.pathname.replace(/^\/api\//, "")}${url.search}`.replace(/[^a-zA-Z0-9=_-]+/g, "_")}.json`;
};

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8" },
    });

// Set by installDemo: nothing here runs in the real build, so it drops
// the whole module.
let realFetch: typeof fetch = (...args) => fetch(...args);
const files = new Map<string, Promise<unknown>>();
// Parsed once; a caller gets its own copy, so nothing it does leaks into
// the next answer.
const load = async <A>(file: string): Promise<A | undefined> => {
    let found = files.get(file);
    if (!found) {
        found = realFetch(`${BASE}/${file}`)
            .then((r) => (r.ok ? r.json() : undefined))
            .catch(() => undefined);
        files.set(file, found);
    }
    const value = await found;
    return value === undefined ? undefined : (structuredClone(value) as A);
};

// ---- The visitor's profile -------------------------------------------------

const readOverlay = (): ProfileOverlay => {
    try {
        const raw = localStorage.getItem(OVERLAY_KEY);
        return raw ? (JSON.parse(raw) as ProfileOverlay) : {};
    } catch {
        return {};
    }
};
let overlay: ProfileOverlay = {};
const keepOverlay = () => {
    try {
        localStorage.setItem(OVERLAY_KEY, JSON.stringify(overlay));
    } catch {
        // a private window: the edits last until the tab closes
    }
};

type Progress = NonNullable<ApiProfileCurrentShow["progress"]>;

const me = async () =>
    (await load<{ user: ApiPerson | null }>("auth_me.json"))?.user ?? null;

const profileFile = (id: string) => demoFile(`/api/profile?id=${id}`);

const allProfiles = async () => {
    const members =
        (await load<ReadonlyArray<ApiPerson>>("members.json")) ?? [];
    const profiles = await Promise.all(
        members.map((m) => load<ApiProfile | null>(profileFile(m.id))),
    );
    return profiles.filter((p): p is ApiProfile => p != null);
};

// Everything the pickers can offer: the archive's films, every profile's
// favourites, shows and idols.
let catalog: Promise<DemoCatalog> | null = null;
const catalogOf = () => {
    catalog ??= (async () => {
        const [archive, shows, profiles, user] = await Promise.all([
            load<ApiArchive>("archive.json"),
            load<{
                shows: Record<string, ApiShowCard>;
                follows: ReadonlyArray<{
                    personId: string;
                    tmdbId: number;
                    status: string;
                    watched: number;
                    next: Progress["next"];
                    lastWatchedAt: string | null;
                }>;
            }>("shows.json"),
            allProfiles(),
            me(),
        ]);
        const films = new Map<number, ApiProfileFilm>();
        for (const film of Object.values(archive?.films ?? {}))
            films.set(film.tmdbId, {
                tmdbId: film.tmdbId,
                title: film.title,
                year: film.year,
                posterUrl: film.posterUrl,
            });
        const showMap = new Map<number, ApiShowCard>(
            Object.values(shows?.shows ?? {}).map((s) => [s.tmdbId, s]),
        );
        const people = new Map<number, ApiTmdbPerson>();
        for (const p of profiles) {
            for (const f of p.favorites)
                if (!films.has(f.tmdbId))
                    films.set(f.tmdbId, { ...f, chosenPoster: false });
            for (const s of p.favoriteShows)
                if (!showMap.has(s.tmdbId))
                    showMap.set(s.tmdbId, {
                        ...s,
                        airing: null,
                        nextAir: null,
                        totalEpisodes: 0,
                        seasons: 0,
                    });
            if (p.idol) people.set(p.idol.id, p.idol);
        }
        const mine = (archive?.sessions ?? []).filter(
            (s) => user !== null && s.viewerIds.includes(user.id),
        );
        return {
            films,
            shows: showMap,
            people,
            sessionOf: (tmdbId) =>
                mine.find((s) => s.tmdbId === tmdbId)?.id ?? null,
            onSite: (tmdbId) => String(tmdbId) in (archive?.films ?? {}),
            progressOf: (tmdbId) => {
                const follow = shows?.follows.find(
                    (f) => f.personId === user?.id && f.tmdbId === tmdbId,
                );
                return follow
                    ? {
                          status: follow.status as Progress["status"],
                          watched: follow.watched,
                          next: follow.next,
                          lastWatchedAt: follow.lastWatchedAt,
                      }
                    : null;
            },
        } satisfies DemoCatalog;
    })();
    return catalog;
};

const saveProfile = async (body: string) => {
    const user = await me();
    if (!user) return json({ error: "demo" }, 403);
    const base = await load<ApiProfile>(profileFile(user.id));
    if (!base) return json({ error: "demo" }, 403);
    let patch: ProfilePatch;
    try {
        patch = JSON.parse(body) as ProfilePatch;
    } catch {
        return json({ error: "bad_request" }, 400);
    }
    overlay = applyPatch(
        withOverlay(base, overlay),
        overlay,
        patch,
        await catalogOf(),
        base.person,
    );
    keepOverlay();
    return json({ ok: true });
};

// The visitor's name, wherever a person is shown.
const renamed = <A>(file: string, data: A, user: ApiPerson | null): A => {
    const name = overlay.name;
    if (!user || name === undefined) return data;
    const rename = (p: ApiPerson) => (p.id === user.id ? { ...p, name } : p);
    if (file === "auth_me.json") {
        const me = data as { user: ApiPerson | null };
        return { ...me, user: me.user && rename(me.user) } as A;
    }
    if (file === "members.json")
        return (data as ReadonlyArray<ApiPerson>).map(rename) as A;
    if (file === "archive.json") {
        const archive = data as ApiArchive;
        const person = archive.people[user.id];
        return (
            person
                ? {
                      ...archive,
                      people: { ...archive.people, [user.id]: rename(person) },
                  }
                : archive
        ) as A;
    }
    if (file === profileFile(user.id))
        return withOverlay(data as ApiProfile, overlay) as A;
    return data;
};

// ---- The seasonal event's sack --------------------------------------------
// The real thing stores it (event_hotte_films); here it lives for as long
// as the tab, so the whole flow -- picking a flim, justifying one that
// isn't a Christmas flim, its Post-it inside the DVD case, taking it back
// out -- can be tried on the demo site. The server asks TMDB's keywords;
// the demo only has titles to go on.
const DEMO_CHRISTMAS =
    /\b(no[eë]l|christmas|xmas|santa|grinch|scrooge|krampus)\b/i;
let hotte: ReadonlyArray<ApiEventFilm> = [];

const hotteAnswer = () =>
    json({
        source: hotte.length > 0 ? "hotte" : "fallback",
        playlistTitle: null,
        films: hotte,
    } satisfies ApiEventHotte);

const parsed = (body: string): Record<string, unknown> => {
    try {
        return (JSON.parse(body) ?? {}) as Record<string, unknown>;
    } catch {
        return {};
    }
};

const addHotteFilm = async (body: string) => {
    const user = await me();
    if (!user) return json({ error: "demo" }, 403);
    const fields = parsed(body);
    const tmdbId = typeof fields.tmdbId === "number" ? fields.tmdbId : 0;
    const film = (await catalogOf()).films.get(tmdbId);
    if (tmdbId === 0 || !film) return json({ error: "unknown_film" }, 404);
    if (hotte.some((f) => f.tmdbId === tmdbId))
        return json({ error: "already_in_hotte" }, 409);
    const justification =
        typeof fields.justification === "string"
            ? fields.justification.trim().slice(0, 240)
            : "";
    const isChristmas = DEMO_CHRISTMAS.test(film.title);
    if (!isChristmas && justification === "") {
        return json({
            needsJustification: true,
            film: {
                tmdbId,
                title: film.title,
                year: film.year,
                posterUrl: film.posterUrl,
            },
        } satisfies ApiEventHotteAddResult);
    }
    const known = (await load<ApiArchive>("archive.json"))?.films[
        String(tmdbId)
    ];
    // The real server samples the poster and locks the box in SurrealDB;
    // the demo has no ffmpeg, so it takes the deterministic colour for the
    // key -- the same one the server falls back to for a flim with no
    // usable poster -- and matches it the same way.
    const filmKey = `hotte-${tmdbId}`;
    const usedBoxes = new Set(
        hotte.flatMap((f) =>
            typeof f.boxIndex === "number" ? [f.boxIndex] : [],
        ),
    );
    const boxColor = fallbackColorForKey(filmKey);
    const defaultBoxIndex = matchBoxForColor(boxColor, filmKey, usedBoxes);
    const added: ApiEventFilm = {
        key: filmKey,
        tmdbId,
        title: film.title,
        year: film.year,
        posterUrl: film.posterUrl,
        overview: known?.overview ?? null,
        runtimeMinutes: known?.runtimeMinutes ?? null,
        director: known?.director ?? null,
        genres: known?.genres ?? [],
        rating: known?.tmdbRating ?? null,
        addedBy: user.id,
        justification: isChristmas ? null : justification,
        boxIndex: defaultBoxIndex,
        defaultBoxIndex,
        boxColorHex: boxColor.hex,
    };
    hotte = [...hotte, added];
    return json({
        needsJustification: false,
        film: added,
    } satisfies ApiEventHotteAddResult);
};

const removeHotteFilm = async (body: string) => {
    const user = await me();
    if (!user) return json({ error: "demo" }, 403);
    const tmdbId = parsed(body).tmdbId;
    const film = hotte.find((f) => f.tmdbId === tmdbId);
    if (!film) return json({ error: "not_in_hotte" }, 404);
    if (film.addedBy !== user.id) return json({ error: "not_yours" }, 403);
    hotte = hotte.filter((f) => f.tmdbId !== tmdbId);
    return json({ ok: true });
};

// A member dressing a case in another box: stored for the tab's lifetime,
// as the real one stores it in `event_hotte_boxes`. A null box puts the
// matched default back.
const setHotteFilmBox = async (body: string) => {
    const user = await me();
    if (!user) return json({ error: "demo" }, 403);
    const fields = parsed(body);
    const key = typeof fields.key === "string" ? fields.key : "";
    const chosen = fields.boxIndex;
    if (chosen !== null && !isHotteBoxIndex(chosen)) {
        return json({ error: "bad_box" }, 400);
    }
    const film = hotte.find((f) => f.key === key);
    if (!film || film.defaultBoxIndex == null) {
        return json({ error: "unknown_film" }, 404);
    }
    const boxIndex = chosen === null ? film.defaultBoxIndex : chosen;
    hotte = hotte.map((f) => (f.key === key ? { ...f, boxIndex } : f));
    return json({
        ok: true,
        key,
        boxIndex,
        defaultBoxIndex: film.defaultBoxIndex,
        boxColorHex: film.boxColorHex ?? fallbackColorForKey(key).hex,
    } satisfies ApiEventHotteBoxResult);
};

// ---- Answers -------------------------------------------------------------

const FILELESS = new Set([
    "/api/shows/names",
    "/api/films/detail",
    "/api/films/collection",
    "/api/tmdb/search",
    "/api/tmdb/people",
    "/api/tmdb/posters",
    "/api/tmdb/credits",
    "/api/tmdb/logos",
    "/api/tmdb/stills",
    "/api/tmdb/art",
    "/api/event/hotte",
    "/api/encodes",
]);

// A GET with no file of its own.
const fallback = async (url: URL) => {
    const q = url.searchParams;
    switch (url.pathname) {
        case "/api/shows/names": {
            const names =
                (await load<Record<string, string>>("shows_names.json")) ?? {};
            const asked = (q.get("seasons") ?? "").split(",");
            return json(
                Object.fromEntries(
                    asked.filter((k) => k in names).map((k) => [k, names[k]]),
                ),
            );
        }
        case "/api/films/detail": {
            const archive = await load<ApiArchive>("archive.json");
            return json(archive?.films[q.get("tmdbId") ?? ""] ?? null);
        }
        case "/api/tmdb/search": {
            const year = Number(q.get("year")) || null;
            const films = (await catalogOf()).films.values();
            return json(
                searchCatalog(
                    films,
                    (f) => f.title,
                    q.get("q") ?? "",
                    year,
                ).map((f) => ({ ...f, originalTitle: f.title })),
            );
        }
        case "/api/shows/search":
            return json(
                searchCatalog(
                    (await catalogOf()).shows.values(),
                    (s) => s.title,
                    q.get("q") ?? "",
                ).map(({ tmdbId, title, year, posterUrl }) => ({
                    tmdbId,
                    title,
                    year,
                    posterUrl,
                })),
            );
        case "/api/tmdb/people":
            return json(
                searchCatalog(
                    (await catalogOf()).people.values(),
                    (p) => p.name,
                    q.get("q") ?? "",
                ),
            );
        case "/api/tmdb/posters": {
            const id = Number(q.get("tmdbId"));
            const c = await catalogOf();
            const item = q.get("tv") ? c.shows.get(id) : c.films.get(id);
            return json(item?.posterUrl ? [item.posterUrl] : []);
        }
        case "/api/profile":
        case "/api/shows/detail":
        case "/api/films/collection":
        case "/api/films/resolve":
            return json(null);
        case "/api/tmdb/credits":
            return json({ cast: [], crew: [] });
        case "/api/tmdb/logos": {
            const all =
                await load<
                    Record<string, { logoUrl: string | null } | undefined>
                >("tmdb_art.json");
            const logo = all?.[`movie:${q.get("tmdbId")}`]?.logoUrl;
            return json(logo ? [logo] : []);
        }
        case "/api/tmdb/stills": {
            const all =
                await load<
                    Record<string, { backdropUrl: string | null } | undefined>
                >("tmdb_art.json");
            const url =
                all?.[`${q.get("tv") ? "tv" : "movie"}:${q.get("tmdbId")}`]
                    ?.backdropUrl;
            return json(url ? [url.replace(/^.*\/w1280/, "")] : []);
        }
        case "/api/tmdb/art": {
            const all = await load<Record<string, unknown>>("tmdb_art.json");
            const key = `${q.get("kind") === "tv" ? "tv" : "movie"}:${q.get("tmdbId")}`;
            return json(all?.[key] ?? { backdropUrl: null, logoUrl: null });
        }
        case "/api/event/hotte":
            return hotteAnswer();
        case "/api/plex/frames":
            return json({ frames: [] });
        case "/api/requests/seasons":
            return json({ seasons: [] });
        case "/api/duels/edit":
            return json({ error: "demo" }, 403);
        default:
            return json([]);
    }
};

// Merge the visitor's edits on each archive read, leaving the export intact.
const REVIEW_KEY = "limblight.demo.reviews";
const reviews = new Map<string, ApiReaction>();
const readReviews = () => {
    try {
        for (const review of JSON.parse(
            localStorage.getItem(REVIEW_KEY) ?? "[]",
        ))
            reviews.set(review.sessionId, review);
    } catch {
        reviews.clear();
    }
};

const withReviews = (archive: ApiArchive) => ({
    ...archive,
    reactions: [
        ...archive.reactions.filter(
            (r) => reviews.get(r.sessionId)?.personId !== r.personId,
        ),
        ...reviews.values(),
    ],
});

const saveReview = async (body: string) => {
    const input: Parameters<typeof import("./api").setReaction>[1] & {
        id: string;
    } = JSON.parse(body);
    const user = await me();
    const archive = await load<ApiArchive>("archive.json");
    const session = archive?.sessions.find((s) => s.id === input.id);
    if (!user || !session?.tmdbId || !session.viewerIds.includes(user.id))
        return json({ error: "demo" }, 403);
    const previous =
        reviews.get(input.id) ??
        archive?.reactions.find(
            (r) => r.sessionId === input.id && r.personId === user.id,
        );
    let characterPick = previous?.characterPick ?? null;
    const pick = input.characterPick;
    if (pick !== undefined)
        characterPick = pick && {
            kind: "person",
            personId: pick.personId,
            name: pick.name,
            role: pick.role,
            photoUrl: pick.photoPath
                ? `https://image.tmdb.org/t/p/w185${pick.photoPath}`
                : null,
        };
    if (input.characterImage)
        characterPick = {
            kind: "image",
            personId: null,
            name: null,
            role: null,
            photoUrl: input.characterImage,
        };
    reviews.set(input.id, {
        sessionId: input.id,
        personId: user.id,
        tmdbId: session.tmdbId,
        rating: input.rating,
        comment: input.comment,
        favoriteCharacter: input.favoriteCharacter,
        characterPick,
        public: input.public ?? previous?.public ?? false,
        fromSolo: !session.shared,
        reactedAt: new Date().toISOString(),
    });
    try {
        localStorage.setItem(REVIEW_KEY, JSON.stringify([...reviews.values()]));
    } catch {
        // Storage blocked or full: keep the review for this tab.
    }
    return json({ ok: true });
};

const answer = async (
    url: URL,
    method: string,
    body: () => Promise<string>,
) => {
    if (method !== "GET") {
        if (url.pathname === "/api/me/inbox/read") return json({ ok: true });
        if (url.pathname === "/api/sessions/reaction")
            return saveReview(await body());
        if (url.pathname === "/api/me/profile")
            return saveProfile(await body());
        if (url.pathname === "/api/event/hotte/films")
            return addHotteFilm(await body());
        if (url.pathname === "/api/event/hotte/films/remove")
            return removeHotteFilm(await body());
        if (url.pathname === "/api/event/hotte/box")
            return setHotteFilmBox(await body());
        return json({ error: "demo" }, 403);
    }
    const file = demoFile(url.pathname + url.search);
    const data = FILELESS.has(url.pathname)
        ? undefined
        : await load<unknown>(file);
    if (data === undefined) return fallback(url);
    const result = renamed(file, data, await me());
    return json(
        file === "archive.json" ? withReviews(result as ApiArchive) : result,
    );
};

const bodyOf = (input: RequestInfo | URL, init?: RequestInit) => async () => {
    if (typeof init?.body === "string") return init.body;
    if (input instanceof Request) return input.clone().text();
    return "";
};

const deleteDatabase = (name: string) =>
    new Promise<void>((done) => {
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = req.onerror = req.onblocked = () => done();
    });

const wipeBrowserState = async () => {
    localStorage.clear();
    sessionStorage.clear();
    for (const db of (await indexedDB.databases?.()) ?? [])
        if (db.name !== undefined) await deleteDatabase(db.name);
    for (const key of await caches.keys()) await caches.delete(key);
    for (const r of await navigator.serviceWorker.getRegistrations())
        await r.unregister();
};

const resetDemo = () =>
    wipeBrowserState()
        .catch(() => undefined)
        .then(() => location.reload());

const banner = () => {
    const style = document.createElement("style");
    style.textContent = barCss;
    document.head.append(style);
    const bar = document.createElement("aside");
    bar.className = "demo-tour";
    bar.setAttribute("aria-label", "Démo Limblight");
    bar.innerHTML = barMarkup;
    const line = bar.querySelector<HTMLElement>(".tour-line");
    const pill = bar.querySelector<HTMLButtonElement>(".tour-pill");
    const hide = bar.querySelector<HTMLButtonElement>(".tour-hide");
    const reset = bar.querySelector<HTMLButtonElement>(".tour-reset");
    const tips = bar.querySelector<HTMLElement>("#tour-tips");
    if (!line || !pill || !hide || !reset || !tips) return bar;
    tips.querySelector("a")?.addEventListener("click", () =>
        tips.hidePopover(),
    );
    reset.onclick = () => {
        reset.disabled = true;
        resetDemo();
    };
    hide.onclick = () => {
        line.hidden = true;
        pill.hidden = false;
        pill.focus({ preventScroll: true });
    };
    pill.onclick = () => {
        pill.hidden = true;
        line.hidden = false;
        window.scrollTo({ top: 0, behavior: "instant" });
        hide.focus({ preventScroll: true });
    };
    return bar;
};

export const installDemo = () => {
    realFetch = window.fetch.bind(window);
    overlay = readOverlay();
    readReviews();
    window.fetch = (input, init) => {
        const url = new URL(
            input instanceof Request ? input.url : String(input),
            location.href,
        );
        if (
            url.origin === location.origin &&
            url.pathname.startsWith("/events/")
        )
            return Promise.resolve(new Response(null, { status: 404 }));
        if (url.origin !== location.origin || !url.pathname.startsWith("/api/"))
            return realFetch(input, init);
        const method = (
            init?.method ?? (input instanceof Request ? input.method : "GET")
        ).toUpperCase();
        return answer(url, method, bodyOf(input, init));
    };
    // The live layer's socket: never opens, never speaks.
    const RealSocket = window.WebSocket;
    class QuietSocket extends EventTarget {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSING = 2;
        static readonly CLOSED = 3;
        readyState = 0;
        onopen = null;
        onmessage = null;
        onclose = null;
        onerror = null;
        send() {}
        close() {}
    }
    window.WebSocket = function (
        this: unknown,
        url: string | URL,
        protocols?: string | string[],
    ) {
        return String(url).includes("/api/")
            ? new QuietSocket()
            : new RealSocket(url, protocols);
    } as unknown as typeof WebSocket;
    // Forms and links straight to the API (logging out, downloads).
    document.addEventListener(
        "submit",
        (e) => {
            const form = e.target as HTMLFormElement;
            if (
                new URL(form.action, location.href).pathname.startsWith("/api/")
            )
                e.preventDefault();
        },
        true,
    );
    document.addEventListener(
        "click",
        (e) => {
            if ((e.target as Element).closest?.("a[href^='/api/']"))
                e.preventDefault();
        },
        true,
    );
    document.body.prepend(banner());
};
