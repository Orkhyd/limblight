import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    type ApiFilm,
    type ApiSession,
    type FilmCandidate,
    filmLogos,
    filmPosters,
    filmStills,
    searchFilms,
    setFilmArt,
    setFilmPoster,
    setFilmVersion,
    setSessionFilm,
} from "../api";
import { CustomFilmForm } from "./CustomFilmForm";
import { refreshFilmArt, useFilmArt } from "./HeaderArt";
import { Segmented } from "./ui";

const TITLES = {
    match: "Le bon flim",
    custom: "Personnaliser",
    create: "Nouvelle fiche",
    edit: "Modifier la fiche",
} as const;

// The fixes under a film's poster: on a séance, "Mauvais flim ?" (re-match
// it to the right TMDB entry, or create a custom one when TMDB doesn't have
// it); on any film page or séance, "Personnaliser" (the poster, the header's
// logo and backdrop, and VO/VF) -- or, on a custom flim, "Modifier la fiche".
// One panel, a mode each.
export const FilmFixer = ({
    session,
    film,
    currentPoster,
    onChanged,
}: {
    session?: ApiSession;
    film: ApiFilm | null;
    currentPoster: string | null;
    onChanged: () => void;
}) => {
    const [mode, setMode] = useState<keyof typeof TITLES | null>(null);
    const done = () => {
        setMode(null);
        onChanged();
    };
    const tmdbId = session ? session.tmdbId : (film?.tmdbId ?? null);
    return (
        <>
            <div className="poster-actions mono">
                {session && (
                    <button type="button" onClick={() => setMode("match")}>
                        Mauvais flim ?
                    </button>
                )}
                {film?.custom ? (
                    <button type="button" onClick={() => setMode("edit")}>
                        Modifier la fiche
                    </button>
                ) : (
                    tmdbId !== null && (
                        <button type="button" onClick={() => setMode("custom")}>
                            Personnaliser
                        </button>
                    )
                )}
            </div>
            {mode !== null && (
                <Panel title={TITLES[mode]} onClose={() => setMode(null)}>
                    {mode === "match" && session ? (
                        <MatchPicker
                            session={session}
                            onPicked={done}
                            onCreate={() => setMode("create")}
                        />
                    ) : mode === "create" && session ? (
                        <CustomFilmForm
                            initialTitle={session.title}
                            onSaved={(id) =>
                                setSessionFilm(session.id, id).then(done)
                            }
                            onCancel={() => setMode("match")}
                        />
                    ) : mode === "edit" && film ? (
                        <CustomFilmForm
                            film={film}
                            onSaved={done}
                            onCancel={() => setMode(null)}
                        />
                    ) : (
                        tmdbId !== null && (
                            <Customize
                                tmdbId={tmdbId}
                                currentPoster={currentPoster}
                                onChanged={onChanged}
                            />
                        )
                    )}
                </Panel>
            )}
        </>
    );
};

export const Panel = ({
    title,
    onClose,
    children,
}: {
    title: string;
    onClose: () => void;
    children: React.ReactNode;
}) => {
    useEffect(() => {
        // an Escape something inside already used (closing a menu) isn't
        // for the panel
        const onKey = (e: KeyboardEvent) =>
            e.key === "Escape" && !e.defaultPrevented && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    // The backdrop closes only on a tap that started on it: on a phone, a
    // drag that began inside (framing an image, scrolling the list) and
    // ended outside, or content that shrank under a finger, used to close
    // the panel.
    const downOnBackdrop = useRef(false);
    // Portaled to <body>: opened from inside the sticky filter bar ("+
    // Ajouter un film"), it would otherwise inherit that bar's uppercase
    // mono text and be trapped in its stacking context.
    return createPortal(
        <div
            className="panel"
            onPointerDownCapture={() => {
                downOnBackdrop.current = false;
            }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
        >
            <button
                type="button"
                className="panel__backdrop"
                aria-label="Fermer"
                onPointerDown={() => {
                    downOnBackdrop.current = true;
                }}
                onClick={() => {
                    if (downOnBackdrop.current) onClose();
                    downOnBackdrop.current = false;
                }}
            />
            <div className="panel__body">
                <header className="panel__head">
                    <h2>{title}</h2>
                    <button type="button" className="action" onClick={onClose}>
                        Fermer
                    </button>
                </header>
                {children}
            </div>
        </div>,
        document.body,
    );
};

const MatchPicker = ({
    session,
    onPicked,
    onCreate,
}: {
    session: ApiSession;
    onPicked: () => void;
    onCreate: () => void;
}) => {
    const [query, setQuery] = useState(session.title);
    const [year, setYear] = useState(session.year ? String(session.year) : "");
    const [results, setResults] = useState<ReadonlyArray<FilmCandidate> | null>(
        null,
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const search = () => {
        setError(null);
        setResults(null);
        searchFilms(query, Number(year) || null)
            .then(setResults)
            .catch((e: Error) => setError(e.message));
    };
    // biome-ignore lint/correctness/useExhaustiveDependencies: search once with the session's own title on open
    useEffect(search, []);

    const pick = (c: FilmCandidate) => {
        setBusy(true);
        setError(null);
        setSessionFilm(session.id, c.tmdbId)
            .then(onPicked)
            .catch((e: Error) => {
                setError(e.message);
                setBusy(false);
            });
    };

    return (
        <>
            <form
                className="panel__search"
                onSubmit={(e) => {
                    e.preventDefault();
                    search();
                }}
            >
                <input
                    className="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Titre"
                />
                <input
                    className="search panel__year"
                    value={year}
                    onChange={(e) =>
                        setYear(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                    placeholder="Année"
                    aria-label="Année"
                />
                <button type="submit" className="action">
                    Chercher
                </button>
            </form>
            {error && <p className="share__error mono">{error}</p>}
            {results === null ? (
                <div className="loader" />
            ) : results.length === 0 ? (
                <p className="mono muted">
                    Aucun résultat : essaie le titre original.
                </p>
            ) : (
                <div className="picker">
                    {results.map((c) => (
                        <button
                            type="button"
                            key={c.tmdbId}
                            className="picker__item"
                            disabled={busy}
                            aria-current={c.tmdbId === session.tmdbId}
                            onClick={() => pick(c)}
                        >
                            {c.posterUrl ? (
                                <img
                                    src={c.posterUrl.replace(
                                        "/w500/",
                                        "/w185/",
                                    )}
                                    alt=""
                                    loading="lazy"
                                />
                            ) : (
                                <span className="tile__fallback">
                                    {c.title}
                                </span>
                            )}
                            <span className="picker__label">
                                {c.title}
                                <span className="mono muted">
                                    {" "}
                                    {c.year ?? "—"}
                                    {c.tmdbId === session.tmdbId
                                        ? " · actuel"
                                        : ""}
                                </span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
            <button
                type="button"
                className="custom-film-offer"
                onClick={onCreate}
            >
                Pas sur TMDB ? Créer une fiche
            </button>
        </>
    );
};

const TABS = [
    ["poster", "Affiche"],
    ["backdrop", "Fond"],
    ["logo", "Logo"],
] as const;
type Tab = (typeof TABS)[number][0];

// "Personnaliser": how the flim shows, for everyone and every séance of
// it. Stays open from one pick to the next, the current choice marked.
const Customize = ({
    tmdbId,
    currentPoster,
    onChanged,
}: {
    tmdbId: number;
    currentPoster: string | null;
    onChanged: () => void;
}) => {
    const [tab, setTab] = useState<Tab>("poster");
    const art = useFilmArt("movie", tmdbId);
    // Shown at once; the server catches up (or it goes back).
    const [version, setVersion] = useState<"vo" | "vf" | null>(null);
    const shown = version ?? art?.version ?? "vo";
    // The order the server ranks them in: the lists refetch once a
    // switch is saved (art comes back with it), not on the click.
    const saved = art?.version ?? "vo";
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const toggle = () => {
        const next = shown === "vo" ? "vf" : "vo";
        setVersion(next);
        setBusy(true);
        setError(null);
        setFilmVersion(tmdbId, next)
            .then(() => {
                refreshFilmArt("movie", tmdbId);
                onChanged();
            })
            .catch((e: Error) => {
                setVersion(null);
                setError(e.message);
            })
            .finally(() => setBusy(false));
    };
    return (
        <>
            <div className="customize__tabs">
                <Segmented
                    label="Personnaliser"
                    options={TABS}
                    value={tab}
                    onChange={setTab}
                />
                {/* A French film's VO is its VF: nothing to switch. */}
                {art !== null && art.originalLanguage !== "fr" && (
                    <button
                        type="button"
                        className="vf-toggle"
                        aria-pressed={shown === "vf"}
                        disabled={busy}
                        title={
                            shown === "vf"
                                ? "En VF : affiche, logo et titre en français. Repasser en VO"
                                : "En VO. Passer en VF : affiche, logo et titre en français"
                        }
                        onClick={toggle}
                    >
                        <span className="vf-toggle__label" aria-hidden>
                            <span>VO</span>
                            <span>VF</span>
                        </span>
                        <span className="sr-only">Version française</span>
                    </button>
                )}
            </div>
            {error && <p className="share__error mono">{error}</p>}
            {tab === "poster" ? (
                <PosterPicker
                    tmdbId={tmdbId}
                    version={saved}
                    currentPoster={currentPoster}
                    french={shown === "vf"}
                    onPicked={onChanged}
                />
            ) : (
                <ArtPicker
                    key={tab}
                    tmdbId={tmdbId}
                    part={tab}
                    version={saved}
                />
            )}
        </>
    );
};

const ART_PARTS = {
    logo: {
        explain:
            "Le logo remplace le titre en haut de la page du flim et de toutes ses séances.",
        none: "Pas de logo, le titre écrit",
        empty: "TMDB n'a pas de logo pour ce flim.",
    },
    backdrop: {
        explain:
            "L'image derrière le haut de la page du flim et de toutes ses séances.",
        none: "Pas d'image de fond",
        empty: "TMDB n'a pas d'image de fond pour ce flim.",
    },
} as const;

// What the film's page header shows: one of TMDB's logos (each on a grey
// tile, where both the white ones and the black ones show) or backdrops,
// or none.
const ArtPicker = ({
    tmdbId,
    part,
    version,
}: {
    tmdbId: number;
    part: "logo" | "backdrop";
    // refetched (in place, no loader) when VO/VF reorders them
    version: "vo" | "vf";
}) => {
    const art = useFilmArt("movie", tmdbId);
    const [choices, setChoices] = useState<ReadonlyArray<{
        readonly url: string;
        readonly thumb: string;
    }> | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: version is the refetch trigger itself
    useEffect(() => {
        (part === "logo"
            ? filmLogos(tmdbId).then((urls) =>
                  urls.map((url) => ({
                      url,
                      thumb: url.replace("/w500/", "/w300/"),
                  })),
              )
            : filmStills(tmdbId).then((paths) =>
                  paths.map((path) => ({
                      url: `https://image.tmdb.org/t/p/w1280${path}`,
                      thumb: `https://image.tmdb.org/t/p/w300${path}`,
                  })),
              )
        )
            .then(setChoices)
            .catch((e: Error) => setError(e.message));
    }, [tmdbId, part, version]);
    // "" (no backdrop picked) and null both mean the "none" tile
    const current = (part === "logo" ? art?.logoUrl : art?.backdropUrl) || null;
    const text = ART_PARTS[part];

    const pick = (url: string | null) => {
        setBusy(true);
        setError(null);
        setFilmArt(tmdbId, part, url)
            .then(() => {
                setBusy(false);
                refreshFilmArt("movie", tmdbId);
            })
            .catch((e: Error) => {
                setError(e.message);
                setBusy(false);
            });
    };

    return (
        <>
            <p className="mono muted" style={{ marginTop: 0 }}>
                {text.explain}{" "}
                <button
                    type="button"
                    className="link-button"
                    disabled={busy}
                    onClick={() => pick(null)}
                >
                    Revenir à celui par défaut
                </button>
            </p>
            {error && <p className="share__error mono">{error}</p>}
            {choices === null || art === null ? (
                <div className="loader" />
            ) : (
                <div className={`art-picker art-picker--${part}`}>
                    <button
                        type="button"
                        className="art-picker__item art-picker__item--none"
                        disabled={busy}
                        aria-current={current === null}
                        onClick={() => pick("")}
                    >
                        {text.none}
                    </button>
                    {choices.map((c) => (
                        <button
                            type="button"
                            key={c.url}
                            className="art-picker__item"
                            disabled={busy}
                            aria-current={c.url === current}
                            onClick={() => pick(c.url)}
                        >
                            <img src={c.thumb} alt="" loading="lazy" />
                        </button>
                    ))}
                    {choices.length === 0 && (
                        <p className="mono muted">{text.empty}</p>
                    )}
                </div>
            )}
        </>
    );
};

const PosterPicker = ({
    tmdbId,
    version,
    currentPoster,
    french,
    onPicked,
}: {
    tmdbId: number;
    // refetched (in place, no loader) when VO/VF reorders them
    version: "vo" | "vf";
    currentPoster: string | null;
    // VF: its default is its first poster, the best French one
    french: boolean;
    onPicked: () => void;
}) => {
    const [posters, setPosters] = useState<ReadonlyArray<string> | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: version is the refetch trigger itself
    useEffect(() => {
        filmPosters(tmdbId)
            .then(setPosters)
            .catch((e: Error) => setError(e.message));
    }, [tmdbId, version]);

    const pick = (url: string | null) => {
        setBusy(true);
        setError(null);
        setFilmPoster(tmdbId, url)
            .then(() => {
                setBusy(false);
                onPicked();
            })
            .catch((e: Error) => {
                setError(e.message);
                setBusy(false);
            });
    };

    return (
        <>
            <p className="mono muted" style={{ marginTop: 0 }}>
                L'affiche vaut pour le flim, donc pour toutes ses séances.{" "}
                <button
                    type="button"
                    className="link-button"
                    disabled={busy}
                    onClick={() => pick(french ? (posters?.[0] ?? null) : null)}
                >
                    Revenir à celle par défaut
                </button>
            </p>
            {error && <p className="share__error mono">{error}</p>}
            {posters === null ? (
                <div className="loader" />
            ) : posters.length === 0 ? (
                <p className="mono muted">
                    TMDB n'a pas d'autre affiche pour ce flim.
                </p>
            ) : (
                <div className="picker">
                    {posters.map((url) => (
                        <button
                            type="button"
                            key={url}
                            className="picker__item"
                            disabled={busy}
                            aria-current={url === currentPoster}
                            onClick={() => pick(url)}
                        >
                            <img
                                src={url.replace("/w500/", "/w185/")}
                                alt=""
                                loading="lazy"
                            />
                        </button>
                    ))}
                </div>
            )}
        </>
    );
};
