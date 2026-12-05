import { useEffect, useState } from "react";
import {
    type ApiArchive,
    type ApiFilm,
    filmDetail,
    setUndatedSeen,
    useUndatedSeen,
} from "../api";
import { Comments } from "../components/Comments";
import { FilmFixer } from "../components/FilmFixer";
import { DetailTitle, HeaderArt, useFilmArt } from "../components/HeaderArt";
import { countedReactions, ratingsByFilm } from "../derive";
import {
    detailTitleClass,
    formatDate,
    formatRuntime,
    genreFr,
    plural,
} from "../format";
import { href } from "../router";

// "Je l'ai déjà vu": a film I've seen with no date to put on it -- counted
// in my films seen, nothing in my journal (docs/features/undated-seen.md).
// Only offered while I'm on no séance of it.
const SeenWithoutDate = ({ tmdbId }: { tmdbId: number }) => {
    const [version, setVersion] = useState(0);
    const mine = useUndatedSeen(version);
    const [busy, setBusy] = useState(false);
    if (mine.state !== "ready") return null;
    const seen = mine.data.some((u) => u.tmdbId === tmdbId);
    const set = (next: boolean) => {
        setBusy(true);
        setUndatedSeen(tmdbId, next)
            .then(() => setVersion((v) => v + 1))
            .finally(() => setBusy(false));
    };
    return (
        <div className="share__buttons" style={{ marginTop: 20 }}>
            {seen ? (
                <>
                    <span className="mono accent">✓ Déjà vu, sans date</span>
                    <button
                        type="button"
                        className="link-button mono"
                        disabled={busy}
                        onClick={() => set(false)}
                    >
                        Retirer
                    </button>
                </>
            ) : (
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() => set(true)}
                    title="Compté dans tes films vus, sans rien dans ton journal"
                >
                    Je l'ai déjà vu
                </button>
            )}
        </div>
    );
};

// A film on its own, for when there's no session of it to show: someone
// commented it after a solo watch (made public), and the link from the
// Fil or the inbox lands here -- even if the viewer never saw it. Lists
// the sessions of it they *can* see, if any.
//
// A flim nobody here has seen (a link from {Election} in a comment) isn't
// in the archive: its card comes from the server, the page shows the
// same, with nothing of the group's yet.
export const FilmPage = ({
    archive,
    tmdbId,
    viewerId,
    onChanged,
}: {
    archive: ApiArchive;
    tmdbId: number;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const known = archive.films[String(tmdbId)];
    const [detailVersion, setDetailVersion] = useState(0);
    const [fetched, setFetched] = useState<{
        readonly tmdbId: number;
        readonly film: ApiFilm | null;
    } | null>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: detailVersion is the refetch trigger after customizing an unlogged film
    useEffect(() => {
        if (known) return;
        let alive = true;
        filmDetail(tmdbId)
            .then((film) => alive && setFetched({ tmdbId, film }))
            .catch(
                () =>
                    alive &&
                    setFetched((prev) =>
                        prev?.tmdbId === tmdbId ? prev : { tmdbId, film: null },
                    ),
            );
        return () => {
            alive = false;
        };
    }, [known, tmdbId, detailVersion]);

    const loading = !known && fetched?.tmdbId !== tmdbId;
    const film = known ?? (fetched?.tmdbId === tmdbId ? fetched.film : null);
    if (loading) {
        return (
            <div className="state">
                <div className="loader" />
            </div>
        );
    }
    if (!film) {
        return (
            <div className="state">
                <div>
                    <p className="state__title">Flim introuvable.</p>
                    <a className="chip" href={href.sessions}>
                        Retour à l'archive
                    </a>
                </div>
            </div>
        );
    }
    const handleChanged = () => {
        if (!known) setDetailVersion((v) => v + 1);
        onChanged();
    };
    return (
        <FilmView
            archive={archive}
            film={film}
            outside={!known}
            viewerId={viewerId}
            onChanged={handleChanged}
        />
    );
};

const FilmView = ({
    archive,
    film,
    outside,
    viewerId,
    onChanged,
}: {
    archive: ApiArchive;
    film: ApiFilm;
    // not in the viewer's archive: no séance of it to show them
    outside: boolean;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const tmdbId = film.tmdbId;
    const art = useFilmArt("movie", tmdbId);
    const sessions = archive.sessions.filter((s) => s.tmdbId === tmdbId);
    const comments = archive.reactions.filter(
        (r) => r.tmdbId === tmdbId && r.comment,
    );
    const stats = ratingsByFilm(countedReactions(archive)).get(tmdbId);
    const sagas = archive.sagas.filter((s) =>
        s.films.some((f) => f.tmdbId === tmdbId),
    );

    return (
        <main className="page">
            <section className="detail">
                <HeaderArt art={art} poster={film.posterUrl} />
                <div className="detail__grid">
                    <div>
                        <div className="detail__poster">
                            {film.posterUrl ? (
                                <img
                                    src={film.posterUrl}
                                    alt={`Affiche de ${film.title}`}
                                />
                            ) : (
                                <span className="tile__fallback">
                                    {film.title}
                                </span>
                            )}
                        </div>
                        {viewerId !== null && (
                            <FilmFixer
                                film={film}
                                currentPoster={film.posterUrl}
                                onChanged={onChanged}
                            />
                        )}
                    </div>
                    <div>
                        <span className="mono accent">
                            {sessions.some((s) => s.shared)
                                ? "Vu ensemble"
                                : "Pas encore vu ensemble"}
                        </span>
                        <DetailTitle
                            art={art}
                            title={film.title}
                            className={detailTitleClass(film.title)}
                        />
                        <div className="facts">
                            {[
                                ["Année", film.year],
                                ["Réalisation", film.director],
                                ["Durée", formatRuntime(film.runtimeMinutes)],
                                ["Genres", film.genres.map(genreFr).join(", ")],
                                [
                                    "Note du serveur",
                                    stats
                                        ? `${stats.average.toFixed(1)} / 10 · ${plural(stats.count, "vote", "votes")}`
                                        : null,
                                ],
                                [
                                    "TMDB",
                                    film.tmdbRating
                                        ? `${film.tmdbRating.toFixed(1)} / 10`
                                        : null,
                                ],
                            ]
                                .filter(([, v]) => v)
                                .map(([label, value]) => (
                                    <div className="fact" key={label}>
                                        <div className="mono muted">
                                            {label}
                                        </div>
                                        <div className="fact__value">
                                            {value}
                                        </div>
                                    </div>
                                ))}
                        </div>
                        {viewerId !== null &&
                            !sessions.some((s) =>
                                s.viewerIds.includes(viewerId),
                            ) && <SeenWithoutDate tmdbId={tmdbId} />}
                        {outside && !film.custom && (
                            <div className="chips" style={{ marginTop: 12 }}>
                                <a className="chip" href={href.requests}>
                                    Le demander sur le serveur
                                </a>
                            </div>
                        )}
                    </div>
                </div>

                <div className="detail__body">
                    <aside>
                        {sessions.length > 0 && (
                            <>
                                <div className="mono muted">Séances</div>
                                <div className="chips">
                                    {sessions.map((s) => (
                                        <a
                                            key={s.id}
                                            className={
                                                s.finished
                                                    ? "chip"
                                                    : "chip chip--unfinished"
                                            }
                                            href={href.session(s.id)}
                                        >
                                            {s.shared ? "" : "Solo · "}
                                            {s.sittings[0]
                                                ? `${formatDate(s.sittings[0])} → `
                                                : ""}
                                            {formatDate(s.watchedAt)}
                                            {s.finished ? "" : " · pas fini"}
                                        </a>
                                    ))}
                                </div>
                            </>
                        )}
                        {(sagas.length > 0 || film.tags.length > 0) && (
                            <>
                                <div
                                    className="mono muted"
                                    style={{
                                        marginTop: sessions.length ? 48 : 0,
                                    }}
                                >
                                    Tags & sagas
                                </div>
                                <div className="chips">
                                    {sagas.map((s) => (
                                        <a
                                            key={s.id}
                                            className="chip chip--saga"
                                            href={href.sagas(s.id)}
                                        >
                                            ◆ {s.name}
                                        </a>
                                    ))}
                                    {film.tags.map((t) => (
                                        <a
                                            key={t}
                                            className="chip"
                                            href={href.tags(t)}
                                        >
                                            {t}
                                        </a>
                                    ))}
                                </div>
                            </>
                        )}
                    </aside>
                    <div>
                        {film.overview && (
                            <p className="overview">{film.overview}</p>
                        )}
                        {film.trailerUrl && (
                            <div className="chips">
                                <a
                                    className="chip"
                                    href={film.trailerUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    ▶ Bande-annonce
                                </a>
                            </div>
                        )}
                        <Comments
                            archive={archive}
                            comments={comments}
                            currentSessionId={null}
                            viewerId={viewerId}
                            onChanged={onChanged}
                        />
                    </div>
                </div>
            </section>
        </main>
    );
};
