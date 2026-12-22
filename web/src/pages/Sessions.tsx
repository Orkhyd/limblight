import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { duelTag } from "../../../src/web/duels";
import type { LivePeer } from "../../../src/web/live";
import { type ApiArchive, type ApiSession, useEventHotte } from "../api";
import { AddSolo } from "../components/AddSolo";
import { CommentPull } from "../components/CommentPull";
import { Minuit } from "../components/Minuit";
import { PosterPreview } from "../components/PosterPreview";
import { Avatar, Avatars, Segmented } from "../components/ui";
import { WhatsNew } from "../components/WhatsNew";
import {
    filmOf,
    inScope,
    SCOPES,
    type Scope,
    sagaHue,
    sagasByFilm,
} from "../derive";
import { formatDayMonth, pad, plural } from "../format";
import { useLiveWhere } from "../liveWhere";
import { setNavYear } from "../navYear";
import { programme } from "../programme";
import { href } from "../router";
import { useStickyState } from "../sticky";
import { isHotteSession } from "./hotteSeen";

// A poster host can allow display but refuse pixel access.
const retryThumbnail = ({
    currentTarget,
}: React.SyntheticEvent<HTMLImageElement>) => {
    if (currentTarget.crossOrigin) currentTarget.removeAttribute("crossorigin");
};

type View = "index" | "mur";

interface Entry {
    readonly session: ApiSession;
    readonly at: string;
    // an earlier sitting's row, not the séance's own
    readonly sitting: boolean;
}

// The chip on a séance that isn't one evening: where it stopped, or how
// its sittings tie together.
const sittingChip = (e: Entry): string | null => {
    const s = e.session;
    if (programme) {
        if (!s.finished)
            return s.progress === null
                ? "En pause"
                : `En pause à ${Math.round(s.progress * 100)} %`;
        return s.sittings.length ? `Vu en ${s.sittings.length + 1} fois` : null;
    }
    if (e.sitting) {
        return s.finished
            ? `commencé · fini le ${formatDayMonth(s.watchedAt)}`
            : `commencé · repris le ${formatDayMonth(s.watchedAt)}`;
    }
    if (!s.finished)
        return s.progress === null
            ? "pas fini"
            : `pas fini · ${Math.round(s.progress * 100)} %`;
    const first = s.sittings[0];
    return first ? `fini · commencé le ${formatDayMonth(first)}` : null;
};

const VIEWS = [
    ["index", "Index"],
    ["mur", "Mur"],
] as const;

// The wall greys out what the viewer wasn't tagged on; "toutes" shows
// every poster in colour instead.
const WALL_COLOURS = [
    ["moi", programme ? "Mes films" : "Mes flims"],
    ["toutes", "Tout en couleur"],
] as const;
type WallColour = (typeof WALL_COLOURS)[number][0];

const norm = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();

// The poster that trails the pointer over the index view. Written
// straight to the DOM instead of React state so a mouse move doesn't
// re-render 200 rows.
//
// Which poster to show is a hit test at the last known pointer position
// (rows carry it as data-poster), redone on every pointer move *and*
// every scroll. Row mouseenter/mouseleave alone isn't enough: scrolling
// moves rows under a still cursor without firing either, which left the
// poster stuck on a row that had scrolled away.
const useGhost = () => {
    const ref = useRef<HTMLDivElement>(null);
    const img = useRef<HTMLImageElement>(null);

    useEffect(() => {
        if (programme) return;
        let x = -1;
        let y = -1;
        let tilt = 0;
        let frame = 0;

        const update = () => {
            frame = 0;
            const el = ref.current;
            if (!el || !img.current) return;
            const row =
                x < 0
                    ? null
                    : document
                          .elementFromPoint(x, y)
                          ?.closest<HTMLElement>("a.row[data-poster]");
            const url = row?.dataset.poster;
            if (!url) {
                el.dataset.on = "false";
                return;
            }
            if (img.current.getAttribute("src") !== url) img.current.src = url;
            el.style.setProperty(
                "--x",
                `${Math.min(x + 28, window.innerWidth - 240)}px`,
            );
            el.style.setProperty(
                "--y",
                `${Math.min(Math.max(y - 160, 70), window.innerHeight - 350)}px`,
            );
            el.style.setProperty("--r", `${tilt}deg`);
            el.dataset.on = "true";
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };
        const onMove = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return;
            x = e.clientX;
            y = e.clientY;
            tilt = Math.max(-8, Math.min(8, (e.movementX || 0) * 0.4));
            schedule();
        };
        // Pointer left the window: forget the position so a later scroll
        // can't resurrect the poster.
        const onLeave = () => {
            x = -1;
            schedule();
        };

        window.addEventListener("pointermove", onMove, { passive: true });
        window.addEventListener("scroll", schedule, { passive: true });
        document.documentElement.addEventListener("pointerleave", onLeave);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("scroll", schedule);
            document.documentElement.removeEventListener(
                "pointerleave",
                onLeave,
            );
        };
    }, []);

    // Portaled to <body> so it's positioned against the viewport no matter
    // what an ancestor does -- a transform, filter or backdrop-filter
    // anywhere above it silently makes position: fixed scroll with that
    // ancestor instead (which is exactly how this broke the first time).
    return createPortal(
        <div className="ghost" ref={ref} aria-hidden>
            {/* impeccable-disable-next-line broken-image -- src is written imperatively (per-frame hover swap); the ghost stays hidden until it has one */}
            <img ref={img} alt="" />
        </div>,
        document.body,
    );
};

// Someone on that séance's page right now: a pulsing dot and their faces,
// in their colours.
const LiveHere = ({ peers }: { peers: ReadonlyArray<LivePeer> | undefined }) =>
    peers && peers.length > 0 ? (
        <span
            className="row-live"
            title={`En ce moment : ${peers.map((p) => p.name).join(", ")}`}
        >
            <span className="row-live__dot" />
            {peers.map((p) => (
                <span
                    key={p.id}
                    className="row-live__who"
                    style={{ boxShadow: `0 0 0 2px ${p.color}` }}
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
        </span>
    ) : null;

export const Sessions = ({
    archive,
    viewerId,
    onChanged,
}: {
    archive: ApiArchive;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const [scope, setScope] = useStickyState<Scope>(
        "sessions.scope",
        "partagees",
    );
    const [view, setView] = useStickyState<View>("sessions.view", "index");
    const [query, setQuery] = useStickyState("sessions.query", "");
    const [wallColour, setWallColour] = useStickyState<WallColour>(
        "sessions.wallColour",
        "moi",
    );
    const ghost = useGhost();
    // who's on which séance right now (the live socket)
    const liveWhere = useLiveWhere();

    const scoped = useMemo(
        () => archive.sessions.filter((s) => inScope(s, scope)),
        [archive, scope],
    );
    const visible = useMemo(() => {
        const q = norm(query.trim());
        if (!q) return scoped;
        return scoped.filter((s) => {
            const film = filmOf(archive, s);
            return [
                s.title,
                film?.director ?? "",
                ...(film?.genres ?? []),
            ].some((t) => norm(t).includes(q));
        });
    }, [archive, scoped, query]);

    // Programme groups the sittings into a single entry at the latest date.
    // In the original index, a viewing spread over several days is listed on the day it was
    // finished (watchedAt), plus a hollow row on each day an earlier
    // sitting began -- both point at the same séance and light each
    // other up on hover.
    const byYear = useMemo(() => {
        const entries: Array<Entry> = visible.flatMap((s) => [
            { session: s, at: s.watchedAt, sitting: false },
            ...(programme ? [] : s.sittings).map((at) => ({
                session: s,
                at,
                sitting: true,
            })),
        ]);
        entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
        const groups = new Map<number, Array<Entry>>();
        for (const e of entries) {
            const y = new Date(e.at).getFullYear();
            groups.set(y, [...(groups.get(y) ?? []), e]);
        }
        return [...groups];
    }, [visible]);

    const listRef = useRef<HTMLDivElement>(null);
    useEffect(() => () => setNavYear(null), []);
    useEffect(() => {
        if (!programme) return;
        let frame = 0;
        const compute = (): number | null => {
            const root = listRef.current;
            if (!root) return null;
            const navBottom =
                document
                    .querySelector<HTMLElement>(".nav")
                    ?.getBoundingClientRect().bottom ?? 0;

            if (view === "index") {
                if (byYear.length === 0) return null;
                const groups = root.querySelectorAll<HTMLElement>(
                    "section.year-group[data-year]",
                );
                const firstGroup = groups[0];
                if (!firstGroup) return null;
                const firstLabel =
                    firstGroup.querySelector<HTMLElement>(
                        ".year-group__label",
                    ) ?? firstGroup;
                // On wider viewports the year column stays sticky beside the
                // rows, so showing it in the nav would duplicate it.
                if (getComputedStyle(firstLabel).position === "sticky")
                    return null;
                // Appear once the first inline year heading has scrolled behind
                // the fixed nav bar.
                if (firstLabel.getBoundingClientRect().bottom > navBottom + 6)
                    return null;
                let active = Number(firstGroup.dataset.year);
                for (let i = 1; i < groups.length; i++) {
                    const group = groups[i];
                    if (!group) continue;
                    if (group.getBoundingClientRect().top <= navBottom + 4) {
                        active = Number(group.dataset.year);
                    } else {
                        break;
                    }
                }
                return Number.isFinite(active) ? active : null;
            }

            if (visible.length === 0) return null;
            // Wall view has no inline year headings: show the year once the
            // poster grid scrolls up to the nav bar.
            if (root.getBoundingClientRect().top > navBottom + 8) return null;
            const tiles =
                root.querySelectorAll<HTMLElement>("a.tile[data-year]");
            if (tiles.length === 0) return null;
            let lo = 0;
            let hi = tiles.length - 1;
            let hit = tiles.length - 1;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                const tile = tiles[mid];
                if (
                    tile &&
                    tile.getBoundingClientRect().bottom > navBottom + 16
                ) {
                    hit = mid;
                    hi = mid - 1;
                } else {
                    lo = mid + 1;
                }
            }
            const y = Number(tiles[hit]?.dataset.year);
            return Number.isFinite(y) ? y : null;
        };
        const update = () => {
            frame = 0;
            setNavYear(compute());
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };
        update();
        window.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule, { passive: true });
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("scroll", schedule);
            window.removeEventListener("resize", schedule);
        };
    }, [view, byYear, visible]);

    // Hovering one row of a séance lights up its other ones (the day it
    // was started, the day it was finished). Straight on the DOM, like
    // the ghost poster: no re-render of every row for a hover.
    const linkRows = (id: string, on: boolean) => {
        for (const el of document.querySelectorAll<HTMLElement>(
            `a.row[data-session="${CSS.escape(id)}"]`,
        ))
            el.classList.toggle("row--linked", on);
    };

    // "DUEL 7.3": the duel (cycle 7, match 3) a séance came from, "DUEL 6.★"
    // a Spécial
    const duelOf = new Map(archive.duels.map((d) => [d.sessionId, duelTag(d)]));
    const sagasOf = useMemo(() => sagasByFilm(archive), [archive]);
    // The production archive does not carry the event's film IDs.
    const hotte = useEventHotte();
    const hotteIds = useMemo(
        () =>
            new Set(
                hotte.state === "ready"
                    ? hotte.data.films.flatMap((film) =>
                          film.tmdbId === null ? [] : [film.tmdbId],
                      )
                    : [],
            ),
        [hotte],
    );

    const shared = archive.sessions.filter((s) => s.shared);
    const first = shared.at(-1);

    return (
        <main className={programme ? "page programme" : "page"}>
            {programme ? (
                <Minuit archive={archive} />
            ) : (
                <>
                    <section className="hero">
                        <h1 className="hero__word">
                            Archive
                            <span className="hero__count">
                                [{shared.length}]
                            </span>
                        </h1>
                        <div className="hero__sub">
                            <p className="hero__lede">
                                Chaque flim vu ensemble, du premier soir à{" "}
                                <em>la veille.</em>
                            </p>
                            <p className="mono muted">
                                Depuis
                                <br />
                                <span style={{ color: "var(--ink)" }}>
                                    {first
                                        ? new Date(
                                              first.watchedAt,
                                          ).toLocaleDateString("fr-FR", {
                                              month: "long",
                                              year: "numeric",
                                          })
                                        : "—"}
                                </span>
                            </p>
                            <p className="mono muted">
                                Dernière séance
                                <br />
                                <span style={{ color: "var(--ink)" }}>
                                    {shared[0]?.title ?? "—"}
                                </span>
                            </p>
                        </div>
                        <CommentPull archive={archive} />
                    </section>

                    <WhatsNew signedIn={viewerId !== null} />
                </>
            )}

            <div className="controls mono">
                {!programme && viewerId !== null && (
                    <AddSolo onChanged={onChanged} />
                )}
                {programme && (
                    <span className="programme-total">
                        {plural(visible.length, "séance", "séances")}
                    </span>
                )}
                <Segmented
                    label="Séances"
                    options={SCOPES}
                    value={scope}
                    onChange={setScope}
                />
                <Segmented
                    label="Affichage"
                    options={VIEWS}
                    value={view}
                    onChange={setView}
                />
                {view === "mur" && (
                    <Segmented
                        label="Couleur"
                        options={WALL_COLOURS}
                        value={wallColour}
                        onChange={setWallColour}
                    />
                )}
                {programme ? (
                    <>
                        <label className="programme-search">
                            <svg
                                width="20"
                                height="20"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                aria-hidden="true"
                            >
                                <circle cx="10" cy="10" r="7" />
                                <path d="m15 15 6 6" />
                            </svg>
                            <input
                                type="search"
                                className="search"
                                placeholder="Titre, cinéaste, genre…"
                                aria-label="Rechercher"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                            />
                        </label>
                        {viewerId !== null && <AddSolo onChanged={onChanged} />}
                    </>
                ) : (
                    <>
                        <input
                            className="search"
                            placeholder="Chercher un titre, un réalisateur, un genre…"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            aria-label="Rechercher"
                        />
                        <span className="muted">
                            {plural(visible.length, "séance", "séances")}
                        </span>
                    </>
                )}
            </div>

            {programme && visible.length === 0 && query.trim() ? (
                <div className="programme-empty">
                    <p role="status">Aucune séance pour « {query.trim()} ».</p>
                    <button
                        type="button"
                        className="action"
                        onClick={() => setQuery("")}
                    >
                        Effacer la recherche
                    </button>
                </div>
            ) : (
                visible.length === 0 && (
                    <p className="state__title" style={{ marginTop: 80 }}>
                        Rien à l'affiche.
                    </p>
                )
            )}

            {view === "index" ? (
                <div
                    ref={listRef}
                    className={programme ? "programme-years" : undefined}
                >
                    {programme ? (
                        <PosterPreview key={JSON.stringify([scope, query])} />
                    ) : (
                        ghost
                    )}
                    {byYear.map(([year, sessions]) => (
                        <section
                            className="year-group"
                            key={year}
                            data-year={year}
                        >
                            <div className="year-group__label">
                                <div className="year-group__year">{year}</div>
                                <div className="year-group__count mono muted">
                                    {plural(
                                        sessions.filter((e) => !e.sitting)
                                            .length,
                                        programme ? "film" : "flim",
                                        programme ? "films" : "flims",
                                    )}
                                </div>
                            </div>
                            <div>
                                {sessions.map((e) => {
                                    const s = e.session;
                                    const film = filmOf(archive, s);
                                    const chip = sittingChip(e);
                                    const hollow = e.sitting || !s.finished;
                                    return (
                                        <a
                                            key={`${s.id}@${e.at}`}
                                            className={
                                                e.sitting
                                                    ? "row row--hollow row--sitting"
                                                    : hollow
                                                      ? "row row--hollow"
                                                      : "row"
                                            }
                                            href={href.session(s.id)}
                                            data-poster={
                                                film?.posterUrl ?? undefined
                                            }
                                            data-session={s.id}
                                            onMouseEnter={
                                                !programme &&
                                                s.sittings.length > 0
                                                    ? () => linkRows(s.id, true)
                                                    : undefined
                                            }
                                            onMouseLeave={
                                                !programme &&
                                                s.sittings.length > 0
                                                    ? () =>
                                                          linkRows(s.id, false)
                                                    : undefined
                                            }
                                        >
                                            {programme && (
                                                <span className="programme-thumb">
                                                    {film?.posterUrl && (
                                                        <img
                                                            crossOrigin="anonymous"
                                                            onError={
                                                                retryThumbnail
                                                            }
                                                            loading="lazy"
                                                            src={film.posterUrl.replace(
                                                                "/w500/",
                                                                "/w92/",
                                                            )}
                                                            alt=""
                                                        />
                                                    )}
                                                </span>
                                            )}
                                            <span className="row__num mono">
                                                {e.sitting
                                                    ? "↳"
                                                    : s.number
                                                      ? `N°${pad(s.number)}`
                                                      : "—"}
                                            </span>
                                            <span className="row__main">
                                                <span className="row__title">
                                                    {s.title}
                                                    {!programme && s.year && (
                                                        <small>{s.year}</small>
                                                    )}
                                                    {!s.shared && (
                                                        <span className="solo-badge">
                                                            solo
                                                        </span>
                                                    )}
                                                    <LiveHere
                                                        peers={liveWhere.get(
                                                            href.session(s.id),
                                                        )}
                                                    />
                                                </span>
                                                {programme && (
                                                    <span className="programme-byline">
                                                        {[
                                                            film?.director,
                                                            s.year,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(" · ")}
                                                    </span>
                                                )}
                                                {/* Beside the title, not in it: the
                                                    title's ellipsis hid it on a
                                                    long one, and a phone pushed
                                                    it off the edge. Its own flex
                                                    item drops to the next line. */}
                                                {chip && (
                                                    <span
                                                        className={
                                                            s.finished &&
                                                            !e.sitting
                                                                ? "sitting-chip sitting-chip--done"
                                                                : "sitting-chip"
                                                        }
                                                        style={
                                                            !s.finished &&
                                                            !e.sitting &&
                                                            s.progress !== null
                                                                ? ({
                                                                      "--p": s.progress,
                                                                  } as CSSProperties)
                                                                : undefined
                                                        }
                                                    >
                                                        {chip}
                                                    </span>
                                                )}
                                                <span className="row__sagas">
                                                    {duelOf.has(s.id) && (
                                                        <span className="duel-chip mono">
                                                            Duel{" "}
                                                            {duelOf.get(s.id)}
                                                        </span>
                                                    )}
                                                    {isHotteSession(
                                                        s,
                                                        hotteIds,
                                                    ) && (
                                                        <span className="hotte-chip mono">
                                                            Hotte 2026
                                                        </span>
                                                    )}
                                                    {(s.tmdbId === null
                                                        ? []
                                                        : (sagasOf.get(
                                                              s.tmdbId,
                                                          ) ?? [])
                                                    ).map((saga) => (
                                                        <span
                                                            key={saga.id}
                                                            className="saga-chip mono"
                                                            style={
                                                                {
                                                                    "--h": sagaHue(
                                                                        saga.id,
                                                                    ),
                                                                } as CSSProperties
                                                            }
                                                        >
                                                            {saga.name}
                                                        </span>
                                                    ))}
                                                </span>
                                            </span>
                                            <span className="row__people">
                                                <Avatars
                                                    ids={s.viewerIds}
                                                    people={archive.people}
                                                />
                                            </span>
                                            <span className="row__date mono muted">
                                                {formatDayMonth(e.at)}
                                            </span>
                                        </a>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            ) : (
                <div
                    ref={listRef}
                    className={
                        wallColour === "toutes" ? "wall wall--colour" : "wall"
                    }
                >
                    {visible.map((s) => {
                        const film = filmOf(archive, s);
                        return (
                            // In colour where the viewer is tagged, greyed
                            // out where they aren't -- the wall doubles as
                            // "what have I seen with the group".
                            <a
                                key={s.id}
                                data-year={new Date(s.watchedAt).getFullYear()}
                                className={[
                                    "tile",
                                    viewerId !== null &&
                                    s.viewerIds.includes(viewerId)
                                        ? "tile--seen"
                                        : "",
                                    s.finished ? "" : "tile--unfinished",
                                ]
                                    .filter(Boolean)
                                    .join(" ")}
                                href={href.session(s.id)}
                            >
                                {film?.posterUrl ? (
                                    <img
                                        src={film.posterUrl.replace(
                                            "/w500/",
                                            "/w342/",
                                        )}
                                        alt={s.title}
                                        loading="lazy"
                                    />
                                ) : (
                                    <span className="tile__fallback">
                                        {s.title}
                                    </span>
                                )}
                                <span className="tile__meta">
                                    <span className="mono accent">
                                        {s.number
                                            ? `N°${pad(s.number)}`
                                            : "Solo"}
                                    </span>
                                    <span
                                        className="tile__title"
                                        style={{ display: "block" }}
                                    >
                                        {s.title}
                                    </span>
                                </span>
                            </a>
                        );
                    })}
                </div>
            )}
            {programme && <WhatsNew signedIn={viewerId !== null} />}
        </main>
    );
};
