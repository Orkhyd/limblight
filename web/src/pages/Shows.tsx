import { useEffect, useMemo, useRef, useState } from "react";
import {
    type ApiShowCandidate,
    type ApiShowCard,
    type ApiShowFollow,
    type ApiShowLogEntry,
    type ApiShows,
    type ApiTvStatus,
    followShow,
    getSeasonNames,
    importPlexHistory,
    markEpisodes,
    type PlexImportResult,
    searchShows,
    setPlexSync,
    useShowLog,
    useShows,
} from "../api";
import { Panel } from "../components/FilmFixer";
import { ShowPoster } from "../components/ShowPoster";
import { Failure, Loading, Segmented } from "../components/ui";
import { formatDayMonth, plural } from "../format";
import { programme } from "../programme";
import { href } from "../router";
import {
    episodeLabel,
    followsOfStatus,
    STATUS_LABELS,
    STATUS_ORDER,
} from "../shows";
import { useStickyState } from "../sticky";

// Two ways in: my shows (as an index or as cards, like the archive's
// Index / Mur), or the journal of every episode I watched.
const MODES = [
    ["serie", "Par série"],
    ["journal", "Journal"],
] as const;
type Mode = (typeof MODES)[number][0];

const SERIE_LAYOUTS = [
    ["index", "Index"],
    ["cartes", "Cartes"],
] as const;
type SerieLayout = (typeof SERIE_LAYOUTS)[number][0];

// "+ Ajouter une série": the same button and panel as "+ Ajouter un flim"
// on the séances page -- search TMDB, pick the show, say how you stand
// with it. "Je la regarde" goes on to its page, to tick what's been seen.
const AddShow = ({
    followed,
    onChanged,
}: {
    followed: ReadonlySet<number>;
    onChanged: () => void;
}) => {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                className="action"
                aria-label="Ajouter une série"
                onClick={() => setOpen(true)}
            >
                {programme ? "+ Ajouter" : "+ Ajouter une série"}
            </button>
            {open && (
                <Panel title="Ajouter une série" onClose={() => setOpen(false)}>
                    <AddShowForm
                        followed={followed}
                        onFollowed={(tmdbId, status) => {
                            setOpen(false);
                            onChanged();
                            if (status === "watching") {
                                location.hash = href.show(tmdbId);
                            }
                        }}
                    />
                </Panel>
            )}
        </>
    );
};

// Debounced: a request per keystroke would be a request per letter.
const AddShowForm = ({
    followed,
    onFollowed,
}: {
    followed: ReadonlySet<number>;
    onFollowed: (tmdbId: number, status: ApiTvStatus) => void;
}) => {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ReadonlyArray<ApiShowCandidate>>([]);
    const [busy, setBusy] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    // The panel opens to type a title: focus the field (a ref rather than
    // autoFocus, which screen readers handle badly).
    const searchRef = useRef<HTMLInputElement>(null);
    useEffect(() => searchRef.current?.focus(), []);

    useEffect(() => {
        const q = query.trim();
        if (q.length < 2) {
            setResults([]);
            return;
        }
        let alive = true;
        const timer = setTimeout(() => {
            searchShows(q)
                .then((found) => alive && setResults(found))
                .catch((e: Error) => alive && setError(e.message));
        }, 300);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [query]);

    const follow = (tmdbId: number, status: ApiTvStatus) => {
        setBusy(tmdbId);
        setError(null);
        followShow(tmdbId, { status })
            .then(() => onFollowed(tmdbId, status))
            .catch((e: Error) => {
                setError(e.message);
                setBusy(null);
            });
    };

    return (
        <div className="add-show">
            <input
                ref={searchRef}
                className="search"
                placeholder="Chercher une série sur TMDB…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Chercher une série à suivre"
            />
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
            {results.length > 0 && (
                <ul className="add-show__results">
                    {results.map((r) => (
                        <li key={r.tmdbId} className="add-show__result">
                            <ShowPoster
                                tmdbId={r.tmdbId}
                                title={r.title}
                                posterUrl={r.posterUrl}
                                sizes="56px"
                            />
                            <div>
                                <a
                                    className="add-show__title"
                                    href={href.show(r.tmdbId)}
                                >
                                    {r.title}
                                </a>
                                <span className="mono muted">
                                    {r.year ?? "—"}
                                </span>
                                {followed.has(r.tmdbId) ? (
                                    <span className="mono muted">
                                        Déjà dans tes séries
                                    </span>
                                ) : (
                                    <div className="share__buttons">
                                        <button
                                            type="button"
                                            className="action action--primary"
                                            disabled={busy !== null}
                                            onClick={() =>
                                                follow(r.tmdbId, "watching")
                                            }
                                        >
                                            Je la regarde
                                        </button>
                                        <button
                                            type="button"
                                            className="action"
                                            disabled={busy !== null}
                                            onClick={() =>
                                                follow(r.tmdbId, "planned")
                                            }
                                        >
                                            À voir
                                        </button>
                                    </div>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

const Progress = ({ done, total }: { done: number; total: number }) => (
    <div
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
    >
        <i style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }} />
    </div>
);

// Am I caught up on a show I'm watching? A pill either way: "À jour" (with
// when the next episode comes out, if TMDB knows), or how many are left.
const CatchUp = ({
    card,
    follow,
}: {
    card: ApiShowCard;
    follow: ApiShowFollow;
}) =>
    follow.next === null ? (
        <span className="show__badge show__badge--ok mono">
            À jour ✓
            {card.nextAir && ` · prochain le ${formatDayMonth(card.nextAir)}`}
        </span>
    ) : (
        <span className="show__badge mono">
            {plural(
                Math.max(card.totalEpisodes - follow.watched, 0),
                "épisode à voir",
                "épisodes à voir",
            )}
        </span>
    );

// One of my own shows: where I am, and one click to tick the next episode.
const MyShow = ({
    card,
    follow,
    onChanged,
}: {
    card: ApiShowCard;
    follow: ApiShowFollow;
    onChanged: () => void;
}) => {
    const [busy, setBusy] = useState(false);
    const next = follow.next;
    return (
        <article className="show">
            <ShowPoster
                tmdbId={card.tmdbId}
                title={card.title}
                posterUrl={card.posterUrl}
            />
            <div className="show__body">
                <a className="show__title" href={href.show(card.tmdbId)}>
                    {card.title}
                    {follow.private && (
                        <span className="solo-badge">privé</span>
                    )}
                </a>
                <p className="mono muted show__line">
                    {follow.watched} / {card.totalEpisodes} épisodes
                    {follow.lastWatchedAt &&
                        ` · vu le ${formatDayMonth(follow.lastWatchedAt)}`}
                </p>
                <Progress done={follow.watched} total={card.totalEpisodes} />
                {follow.status === "watching" && (
                    <CatchUp card={card} follow={follow} />
                )}
                {follow.status === "watching" && next && (
                    <button
                        type="button"
                        className="action show__next"
                        disabled={busy}
                        onClick={() => {
                            setBusy(true);
                            markEpisodes(card.tmdbId, true, {
                                episodes: [[next.season, next.episode]],
                            })
                                .then(onChanged)
                                .catch(() => {})
                                .finally(() => setBusy(false));
                        }}
                    >
                        {busy
                            ? "…"
                            : `Vu ${episodeLabel(next.season, next.episode)} ✓`}
                    </button>
                )}
            </div>
        </article>
    );
};

// One line of the "en ligne" view, laid out like an archive row: where I
// am, the show, the next episode, when I last watched.
const ShowRow = ({
    card,
    follow,
}: {
    card: ApiShowCard;
    follow: ApiShowFollow;
}) => {
    const next = follow.next;
    const pct =
        card.totalEpisodes === 0
            ? 0
            : (follow.watched / card.totalEpisodes) * 100;
    const bar = (
        <i
            className="row__bar"
            style={{ width: `${Math.min(100, pct)}%` }}
            aria-hidden
        />
    );
    return (
        <a className="row row--show" href={href.show(card.tmdbId)}>
            <span className="row__num mono show-count">
                {follow.watched}/{card.totalEpisodes}
                {programme && bar}
            </span>
            <span className="row__main">
                <span className="row__title">
                    {card.title}
                    {card.year && <small>{card.year}</small>}
                    {follow.private && (
                        <span className="solo-badge">privé</span>
                    )}
                </span>
            </span>
            <span
                className={
                    next === null && follow.status === "watching"
                        ? "row__next mono accent"
                        : "row__next mono muted"
                }
            >
                {next
                    ? `→ ${episodeLabel(next.season, next.episode)}`
                    : follow.status === "watching"
                      ? "À jour ✓"
                      : ""}
            </span>
            <span className="row__date mono muted">
                {follow.lastWatchedAt
                    ? formatDayMonth(follow.lastWatchedAt)
                    : "—"}
            </span>
            {!programme && bar}
        </a>
    );
};

// The Plex side: the automatic sync's switch and the one-off import of
// what was watched before it existed.
const PlexPanel = ({
    plex,
    onChanged,
    manual,
}: {
    plex: ApiShows["plex"];
    onChanged: () => void;
    // The journal's "À la main" switch, when the journal is showing: it
    // sits on this row, at its right end.
    manual?: { readonly on: boolean; readonly toggle: () => void };
}) => {
    const [busy, setBusy] = useState<"sync" | "import" | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [imported, setImported] = useState<PlexImportResult | null>(null);

    if (!plex.linked) {
        return (
            <p className="plex-panel mono muted">
                Pour cocher tes épisodes tout seul, lie ton compte Plex avec
                /history sur Discord.
            </p>
        );
    }
    return (
        <div className="plex-panel mono">
            <span className="muted">
                Plex · synchro automatique{" "}
                <strong className={plex.auto ? "accent" : undefined}>
                    {plex.auto ? "activée" : "désactivée"}
                </strong>
            </span>
            <div className="share__buttons">
                <button
                    type="button"
                    className="action"
                    disabled={busy !== null}
                    onClick={() => {
                        setBusy("sync");
                        setError(null);
                        setPlexSync(!plex.auto)
                            .then(onChanged)
                            .catch((e: Error) => setError(e.message))
                            .finally(() => setBusy(null));
                    }}
                >
                    {plex.auto ? "Désactiver" : "Activer"}
                </button>
                {!plex.imported && (
                    <button
                        type="button"
                        className="action"
                        disabled={busy !== null}
                        title="Coche d'un coup tout ce que tu as déjà regardé sur Plex"
                        onClick={() => {
                            setBusy("import");
                            setError(null);
                            importPlexHistory()
                                .then((result) => {
                                    setImported(result);
                                    onChanged();
                                })
                                .catch((e: Error) => setError(e.message))
                                .finally(() => setBusy(null));
                        }}
                    >
                        {busy === "import"
                            ? "Import en cours…"
                            : "Importer mon historique Plex"}
                    </button>
                )}
                {manual && (
                    <button
                        type="button"
                        className="action plex-panel__manual"
                        aria-pressed={manual.on}
                        title="Afficher aussi les épisodes cochés à la main sur le site"
                        onClick={manual.toggle}
                    >
                        Afficher à la main
                    </button>
                )}
            </div>
            {imported && (
                <p className="share__explain">
                    {plural(
                        imported.episodes,
                        "épisode coché",
                        "épisodes cochés",
                    )}{" "}
                    sur {plural(imported.shows, "série", "séries")}.
                    {imported.unmatched.length > 0 &&
                        ` Non reconnues par TMDB : ${imported.unmatched.join(", ")}.`}
                </p>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
};

const JOURNAL_PAGE = 100;

// Accent- and case-blind, like the séances page's search.
const norm = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();

const monthOf = (iso: string) =>
    new Date(iso).toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
    });

const timeOf = (iso: string) =>
    new Date(iso).toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
    });

// "1 à 3", "1 et 3", "1, 2 et 4": the seasons a line covers.
const seasonList = (numbers: ReadonlyArray<number>) => {
    const last = numbers.at(-1);
    const first = numbers[0];
    if (first === undefined || last === undefined) return "";
    if (numbers.length > 2 && last - first + 1 === numbers.length)
        return `${first} à ${last}`;
    if (numbers.length === 1) return String(first);
    return `${numbers.slice(0, -1).join(", ")} et ${last}`;
};

const episodeCount = (e: ApiShowLogEntry) =>
    e.seasons.reduce((n, s) => n + s.episodes.length, 0);

// Whether a line is whole seasons -- worth the accent colour.
const journalComplete = (e: ApiShowLogEntry) =>
    episodeCount(e) > 1 && e.seasons.every((s) => s.complete);

// Consecutive episode numbers as runs: [1,2,3,5] -> [[1,2,3],[5]].
const runsOf = (episodes: ReadonlyArray<number>) =>
    episodes.reduce<number[][]>((runs, n) => {
        const run = runs.at(-1);
        if (run && n === (run.at(-1) ?? 0) + 1) run.push(n);
        else runs.push([n]);
        return runs;
    }, []);

// What a journal line says about the episodes. A single episode with its
// name; whole seasons by number ("Saisons 4 à 7 terminées"); anything
// partial by what it holds ("S01E03–E04, S02E05"), whole seasons first.
const journalWhat = (e: ApiShowLogEntry, name: string | null) => {
    const total = episodeCount(e);
    const only = e.seasons[0];
    const first = only?.episodes[0];
    if (only === undefined || first === undefined) return "";
    if (total === 1) {
        return `${episodeLabel(only.season, first)}${name ? ` · ${name}` : ""}`;
    }
    const count = plural(total, "épisode", "épisodes");
    const whole = e.seasons.filter((s) => s.complete).map((s) => s.season);
    const partial = e.seasons.filter((s) => !s.complete);
    const wholeLabel =
        whole.length > 1
            ? `Saisons ${seasonList(whole)}`
            : `Saison ${whole[0]}`;
    if (partial.length === 0) {
        return `${wholeLabel} ${whole.length > 1 ? "terminées" : "terminée"} · ${count}`;
    }
    const tokens = [
        ...(whole.length > 0 ? [wholeLabel] : []),
        ...partial.flatMap((s) =>
            runsOf(s.episodes).map((run) => {
                const start = run[0] ?? 0;
                const end = run.at(-1) ?? start;
                return end === start
                    ? episodeLabel(s.season, start)
                    : `${episodeLabel(s.season, start)}–E${String(end).padStart(2, "0")}`;
            }),
        ),
    ];
    return `${tokens.join(", ")} · ${count}`;
};

// Where a day's ticks came from.
const SOURCE_LABELS: Readonly<Record<string, string>> = {
    plex: "Plex",
    manual: "à la main",
    mixed: "Plex + main",
};

// One line per show per day, newest first, by month: a lone episode, a
// season ticked at once, several seasons, a handful of clicks -- one
// sitting. A lone Plex play shows its real time; a ticked episode only
// carries the moment of the click.
// `manual`: whether ticks made by hand show (see the "À la main" switch).
const Journal = ({ manual, query }: { manual: boolean; query: string }) => {
    const [visible, setVisible] = useState(JOURNAL_PAGE);
    const log = useShowLog(manual);
    // Episode names, by "show:season:episode", asked for as lines appear.
    const [names, setNames] = useState<Readonly<Record<string, string>>>({});
    const asked = useRef(new Set<string>());

    // The whole journal is here, so the search is a filter on it -- as
    // instant as the lists' -- and "Voir plus" only shows more of it.
    const wanted = norm(query.trim());
    const lines = useMemo(() => {
        if (log.state !== "ready") return [];
        const { entries, shows } = log.data;
        return wanted === ""
            ? entries
            : entries.filter((e) =>
                  norm(shows[String(e.tmdbId)]?.title ?? "").includes(wanted),
              );
    }, [log, wanted]);
    const shown = useMemo(() => lines.slice(0, visible), [lines, visible]);
    // A new search starts again from the first lines.
    // biome-ignore lint/correctness/useExhaustiveDependencies: wanted is the trigger
    useEffect(() => setVisible(JOURNAL_PAGE), [wanted]);

    // Only a line that is a single episode shows a name; fetch the seasons
    // of the ones on screen that haven't been asked for yet.
    useEffect(() => {
        const missing = new Set<string>();
        for (const e of shown) {
            const only = e.seasons[0];
            if (e.seasons.length === 1 && only?.episodes.length === 1) {
                const key = `${e.tmdbId}:${only.season}`;
                if (!asked.current.has(key)) missing.add(key);
            }
        }
        if (missing.size === 0) return;
        for (const key of missing) asked.current.add(key);
        getSeasonNames([...missing])
            .then((got) =>
                setNames((previous) => {
                    const next = { ...previous };
                    for (const [season, episodes] of Object.entries(got)) {
                        for (const [episode, name] of Object.entries(
                            episodes,
                        )) {
                            next[`${season}:${episode}`] = name;
                        }
                    }
                    return next;
                }),
            )
            .catch(() => {
                // a season that failed is asked for again next time
                for (const key of missing) asked.current.delete(key);
            });
    }, [shown]);

    if (log.state === "loading")
        return (
            <p className="mono muted" style={{ marginTop: 48 }}>
                Chargement…
            </p>
        );
    if (log.state === "error")
        return (
            <p className="share__error mono" role="alert">
                {log.message}
            </p>
        );
    const { entries, shows } = log.data;
    if (lines.length === 0)
        return (
            <>
                <p className="state__title" style={{ marginTop: 80 }}>
                    {entries.length > 0
                        ? "Aucun résultat."
                        : manual
                          ? "Aucun épisode coché."
                          : "Rien de Plex pour l'instant."}
                </p>
                {!manual && entries.length === 0 && (
                    <p className="mono muted">
                        « Afficher à la main » montre aussi ce que tu as coché
                        sur le site.
                    </p>
                )}
            </>
        );

    const months: Array<[string, Array<(typeof entries)[number]>]> = [];
    for (const entry of shown) {
        const month = monthOf(entry.watchedAt);
        const last = months.at(-1);
        if (last && last[0] === month) last[1].push(entry);
        else months.push([month, [entry]]);
    }

    return (
        <>
            {months.map(([month, group]) => (
                <section className="year-group" key={month}>
                    <div className="year-group__label">
                        <div className="year-group__year year-group__year--status">
                            {month}
                        </div>
                        <div className="year-group__count mono muted">
                            {plural(
                                group.reduce((n, e) => n + episodeCount(e), 0),
                                "épisode",
                                "épisodes",
                            )}
                        </div>
                    </div>
                    <div>
                        {group.map((e) => {
                            const card = shows[String(e.tmdbId)];
                            const only = e.seasons[0];
                            const name =
                                e.seasons.length === 1 &&
                                only?.episodes.length === 1
                                    ? (names[
                                          `${e.tmdbId}:${only.season}:${only.episodes[0]}`
                                      ] ?? null)
                                    : null;
                            return (
                                <a
                                    key={`${e.tmdbId}-${only?.season}-${only?.episodes[0]}-${e.watchedAt}`}
                                    className="row row--show"
                                    href={href.show(e.tmdbId)}
                                >
                                    <span className="row__num mono">
                                        {formatDayMonth(e.watchedAt)}
                                    </span>
                                    <span className="row__main">
                                        <span className="row__title">
                                            {card?.title ?? "?"}
                                            <small
                                                className={
                                                    journalComplete(e)
                                                        ? "accent"
                                                        : undefined
                                                }
                                            >
                                                {journalWhat(e, name)}
                                            </small>
                                        </span>
                                    </span>
                                    <span className="row__next mono muted">
                                        {e.source === "plex" &&
                                        episodeCount(e) === 1
                                            ? timeOf(e.watchedAt)
                                            : ""}
                                    </span>
                                    <span className="row__date mono muted">
                                        {SOURCE_LABELS[e.source] ?? e.source}
                                    </span>
                                </a>
                            );
                        })}
                    </div>
                </section>
            ))}
            {lines.length > shown.length && (
                <div style={{ marginTop: 40 }}>
                    <button
                        type="button"
                        className="action"
                        onClick={() => setVisible((n) => n + JOURNAL_PAGE)}
                    >
                        {`Voir plus (${lines.length - shown.length})`}
                    </button>
                </div>
            )}
        </>
    );
};

const ShowsBody = ({
    data,
    viewerId,
    onChanged,
}: {
    data: ApiShows;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const [mode, setMode] = useStickyState<Mode>("shows.mode", "serie");
    const [layout, setLayout] = useStickyState<SerieLayout>(
        "shows.serieLayout",
        "index",
    );
    // With the Plex sync on, what was ticked by hand stays out of the
    // journal until asked for: the sync already fills it, and a catch-up
    // by hand is noise beside it. Without the sync, ticks are all there is.
    const syncOn = data.plex.linked && data.plex.auto;
    const [showManual, setShowManual] = useStickyState(
        "shows.journalManual",
        false,
    );
    const manual = syncOn ? showManual : true;
    const [query, setQuery] = useStickyState("shows.query", "");
    // Statuses folded away (remembered for the tab). A search opens them
    // all: a match hiding in a closed group would look like no match.
    const [folded, setFolded] = useStickyState<ReadonlyArray<ApiTvStatus>>(
        "shows.folded",
        [],
    );
    const toggleFold = (status: ApiTvStatus) =>
        setFolded((current) =>
            current.includes(status)
                ? current.filter((s) => s !== status)
                : [...current, status],
        );
    const all = data.follows;
    const followed = new Set(all.map((f) => f.tmdbId));
    const watching = all.filter((f) => f.status === "watching").length;
    // The search bar narrows my shows by title (the journal does it on the
    // server, where its lines are made).
    const wanted = norm(query.trim());
    const mine =
        wanted === ""
            ? all
            : all.filter((f) => {
                  const card = data.shows[String(f.tmdbId)];
                  return (
                      card !== undefined && norm(card.title).includes(wanted)
                  );
              });

    const plexPanel = viewerId !== null && (
        <PlexPanel
            plex={data.plex}
            onChanged={onChanged}
            manual={
                mode === "journal" && syncOn
                    ? {
                          on: showManual,
                          toggle: () => setShowManual(!showManual),
                      }
                    : undefined
            }
        />
    );
    return (
        <main className="page series-page">
            <section className="hero">
                <h1 className="hero__word">
                    Séries
                    <span className="hero__count">
                        [{programme ? all.length : watching + " en cours"}]
                    </span>
                </h1>
                {programme ? (
                    viewerId !== null && (
                        <AddShow followed={followed} onChanged={onChanged} />
                    )
                ) : (
                    <p
                        className="hero__lede"
                        style={{ marginTop: "var(--lede-gap, 24px)" }}
                    >
                        Où tu en es, <em>épisode par épisode.</em>
                    </p>
                )}
            </section>

            <div className="controls mono">
                {!programme && viewerId !== null && (
                    <AddShow followed={followed} onChanged={onChanged} />
                )}
                {programme ? (
                    <Segmented
                        label="Affichage"
                        options={
                            [...SERIE_LAYOUTS, ["journal", "Journal"]] as const
                        }
                        value={mode === "journal" ? mode : layout}
                        onChange={(value) => {
                            setMode(value === "journal" ? "journal" : "serie");
                            if (value !== "journal") setLayout(value);
                        }}
                    />
                ) : (
                    <>
                        <Segmented
                            label="Affichage"
                            options={MODES}
                            value={mode}
                            onChange={setMode}
                        />
                        {mode === "serie" && (
                            <Segmented
                                label="Présentation"
                                options={SERIE_LAYOUTS}
                                value={layout}
                                onChange={setLayout}
                            />
                        )}
                    </>
                )}
                <input
                    className="search"
                    placeholder={
                        mode === "journal"
                            ? "Rechercher dans le journal…"
                            : "Chercher une de mes séries…"
                    }
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Rechercher"
                />
                {mode === "serie" && (!programme || wanted) && (
                    <span className="muted">
                        {plural(mine.length, "série", "séries")}
                    </span>
                )}
            </div>

            {programme && viewerId !== null ? (
                <details className="series-sync">
                    <summary>
                        Synchronisation Plex{syncOn && " · active"}
                    </summary>
                    {plexPanel}
                </details>
            ) : (
                plexPanel
            )}

            {mode === "journal" && (
                // Keyed by the switch: flipping it starts the journal over
                // from its first page.
                <Journal key={String(manual)} manual={manual} query={query} />
            )}

            {mode === "serie" && mine.length === 0 && (
                <p className="state__title" style={{ marginTop: 80 }}>
                    {all.length === 0
                        ? "Aucune série suivie."
                        : "Aucun résultat."}
                </p>
            )}

            {mode === "serie" &&
                STATUS_ORDER.map((status) => {
                    const group = followsOfStatus(mine, status);
                    if (group.length === 0) return null;
                    const entries = group.flatMap((follow) => {
                        const card = data.shows[String(follow.tmdbId)];
                        return card ? [{ card, follow }] : [];
                    });
                    const open = wanted !== "" || !folded.includes(status);
                    const chevron = open ? "▾" : "▸";
                    return layout === "cartes" ? (
                        <section key={status} className="shows-group">
                            <h2 className="mono muted shows-group__label">
                                <button
                                    type="button"
                                    className="group-toggle"
                                    aria-expanded={open}
                                    onClick={() => toggleFold(status)}
                                >
                                    <span aria-hidden>{chevron}</span>{" "}
                                    {STATUS_LABELS[status]} · {group.length}
                                </button>
                            </h2>
                            {open && (
                                <div className="shows">
                                    {entries.map(({ card, follow }) => (
                                        <MyShow
                                            key={card.tmdbId}
                                            card={card}
                                            follow={follow}
                                            onChanged={onChanged}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>
                    ) : (
                        <section className="year-group" key={status}>
                            <div className="year-group__label">
                                <button
                                    type="button"
                                    className="group-toggle group-toggle--stack"
                                    aria-expanded={open}
                                    onClick={() => toggleFold(status)}
                                >
                                    <span className="year-group__year year-group__year--status">
                                        {STATUS_LABELS[status]}
                                    </span>
                                    <span className="year-group__count mono muted">
                                        <span aria-hidden>{chevron}</span>{" "}
                                        {plural(
                                            group.length,
                                            "série",
                                            "séries",
                                        )}
                                    </span>
                                </button>
                            </div>
                            {open ? (
                                <div>
                                    {entries.map(({ card, follow }) => (
                                        <ShowRow
                                            key={card.tmdbId}
                                            card={card}
                                            follow={follow}
                                        />
                                    ))}
                                </div>
                            ) : (
                                <div />
                            )}
                        </section>
                    );
                })}
        </main>
    );
};

export const ShowsPage = ({ viewerId }: { viewerId: string | null }) => {
    const [version, setVersion] = useState(0);
    const shows = useShows(version);
    if (shows.state === "loading") return <Loading label="Séries" />;
    if (shows.state === "error") return <Failure message={shows.message} />;
    return (
        <ShowsBody
            data={shows.data}
            viewerId={viewerId}
            onChanged={() => setVersion((v) => v + 1)}
        />
    );
};
