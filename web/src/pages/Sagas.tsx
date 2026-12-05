import { useState } from "react";
import {
    type ApiArchive,
    type ApiSaga,
    type CollectionSummary,
    createSaga,
    deleteSaga,
    editSaga,
    type FilmCandidate,
    searchCollections,
    searchFilms,
} from "../api";
import { SagaTabs, SectionHead } from "../components/ui";
import { formatDate, plural } from "../format";
import { href } from "../router";

// The film's Ensemble session to link to (the latest), else the viewer's
// own solo of it.
const sessionsOf = (
    archive: ApiArchive,
    tmdbId: number,
    viewerId: string | null,
) => {
    const all = archive.sessions.filter((s) => s.tmdbId === tmdbId);
    return {
        shared: all.find((s) => s.shared) ?? null,
        mine:
            viewerId === null
                ? null
                : (all.find((s) => s.viewerIds.includes(viewerId)) ?? null),
    };
};

const progress = (archive: ApiArchive, saga: ApiSaga) =>
    saga.films.filter((f) =>
        archive.sessions.some((s) => s.shared && s.tmdbId === f.tmdbId),
    ).length;

const Poster = ({
    url,
    title,
}: {
    url: string | null | undefined;
    title: string;
}) =>
    url ? (
        <img src={url.replace("/w500/", "/w185/")} alt="" loading="lazy" />
    ) : (
        <span className="tile__fallback">{title}</span>
    );

// "Nouvelle saga": from a TMDB collection (its films in release order)
// or by name, empty, to fill by hand.
const NewSaga = ({ onCreated }: { onCreated: (id: string) => void }) => {
    const [query, setQuery] = useState("");
    const [results, setResults] =
        useState<ReadonlyArray<CollectionSummary> | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const run = <A,>(p: Promise<A>, then: (a: A) => void) => {
        setBusy(true);
        setError(null);
        p.then(then)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    return (
        <div className="saga-new">
            <form
                className="panel__search"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (query.trim())
                        run(searchCollections(query.trim()), setResults);
                }}
            >
                <input
                    className="search"
                    value={query}
                    maxLength={60}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Nouvelle saga : Alien, Narnia, Before…"
                    aria-label="Nom de la saga"
                />
                <button
                    type="submit"
                    className="action"
                    disabled={busy || !query.trim()}
                >
                    Chercher sur TMDB
                </button>
            </form>
            {results !== null && (
                <div className="chips">
                    {results.map((c) => (
                        <button
                            type="button"
                            key={c.id}
                            className="chip"
                            disabled={busy}
                            onClick={() =>
                                run(
                                    createSaga({ tmdbCollectionId: c.id }),
                                    (r) => onCreated(r.id),
                                )
                            }
                        >
                            ◆ {c.name}
                        </button>
                    ))}
                    <button
                        type="button"
                        className="chip"
                        disabled={busy}
                        onClick={() =>
                            run(createSaga({ name: query.trim() }), (r) =>
                                onCreated(r.id),
                            )
                        }
                    >
                        + Saga vide « {query.trim()} »
                    </button>
                </div>
            )}
            {results !== null && results.length === 0 && (
                <p className="mono muted">
                    Aucune collection TMDB de ce nom : crée-la vide et
                    remplis-la à la main.
                </p>
            )}
            {error && <p className="share__error mono">{error}</p>}
        </div>
    );
};

// "+ Ajouter un film" at the end of a saga.
const AddFilm = ({
    saga,
    onChanged,
}: {
    saga: ApiSaga;
    onChanged: () => void;
}) => {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ReadonlyArray<FilmCandidate> | null>(
        null,
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    return (
        <div className="saga-add">
            <form
                className="panel__search"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (!query.trim()) return;
                    setBusy(true);
                    setError(null);
                    searchFilms(query.trim(), null)
                        .then(setResults)
                        .catch((err: Error) => setError(err.message))
                        .finally(() => setBusy(false));
                }}
            >
                <input
                    className="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Ajouter un flim à la saga…"
                    aria-label="Titre du flim à ajouter"
                />
                <button
                    type="submit"
                    className="action"
                    disabled={busy || !query.trim()}
                >
                    Chercher
                </button>
            </form>
            {results !== null && (
                <div className="picker">
                    {results
                        .filter(
                            (c) =>
                                !saga.films.some((f) => f.tmdbId === c.tmdbId),
                        )
                        .map((c) => (
                            <button
                                type="button"
                                key={c.tmdbId}
                                className="picker__item"
                                disabled={busy}
                                onClick={() => {
                                    setBusy(true);
                                    editSaga(saga.id, {
                                        op: "add",
                                        tmdbId: c.tmdbId,
                                    })
                                        .then(() => {
                                            setResults(null);
                                            setQuery("");
                                            onChanged();
                                        })
                                        .catch((err: Error) =>
                                            setError(err.message),
                                        )
                                        .finally(() => setBusy(false));
                                }}
                            >
                                <Poster url={c.posterUrl} title={c.title} />
                                <span className="picker__label">
                                    {c.title}
                                    <span className="mono muted">
                                        {" "}
                                        {c.year ?? "—"}
                                    </span>
                                </span>
                            </button>
                        ))}
                </div>
            )}
            {error && <p className="share__error mono">{error}</p>}
        </div>
    );
};

const SagaDetail = ({
    archive,
    saga,
    viewerId,
    onChanged,
}: {
    archive: ApiArchive;
    saga: ApiSaga;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const run = (p: Promise<unknown>, after: () => void = onChanged) => {
        setBusy(true);
        setError(null);
        p.then(after)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    const seen = progress(archive, saga);
    return (
        <>
            <SectionHead
                index="01"
                title={<em>{saga.name}</em>}
                aside={`${seen}/${saga.films.length} vus ensemble · créée par ${archive.people[saga.createdBy]?.name ?? "?"}`}
            />
            <ol className="saga-list">
                {saga.films.map((f, i) => {
                    const film = archive.films[String(f.tmdbId)];
                    const title = film?.title ?? `TMDB ${f.tmdbId}`;
                    const { shared, mine } = sessionsOf(
                        archive,
                        f.tmdbId,
                        viewerId,
                    );
                    const link = shared ?? mine;
                    return (
                        <li
                            key={f.tmdbId}
                            className={shared ? "saga-row is-seen" : "saga-row"}
                        >
                            <span className="saga-row__n mono">
                                {String(i + 1).padStart(2, "0")}
                            </span>
                            <a
                                className="saga-row__poster"
                                href={link ? href.session(link.id) : undefined}
                            >
                                <Poster url={film?.posterUrl} title={title} />
                            </a>
                            <div className="saga-row__text">
                                {link ? (
                                    <a
                                        href={href.session(link.id)}
                                        className="saga-row__title"
                                    >
                                        {title}
                                    </a>
                                ) : (
                                    <span className="saga-row__title">
                                        {title}
                                    </span>
                                )}
                                <span className="mono muted">
                                    {film?.year ?? "—"}
                                    {" · "}
                                    {shared
                                        ? `vu ensemble le ${formatDate(shared.watchedAt)}`
                                        : "pas encore vu ensemble"}
                                    {mine && !mine.shared && " · vu en solo"}
                                </span>
                            </div>
                            {viewerId !== null && (
                                <div className="saga-row__tools">
                                    <button
                                        type="button"
                                        aria-label={`Monter ${title}`}
                                        disabled={busy || i === 0}
                                        onClick={() =>
                                            run(
                                                editSaga(saga.id, {
                                                    op: "move",
                                                    tmdbId: f.tmdbId,
                                                    index: i - 1,
                                                }),
                                            )
                                        }
                                    >
                                        ↑
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`Descendre ${title}`}
                                        disabled={
                                            busy || i === saga.films.length - 1
                                        }
                                        onClick={() =>
                                            run(
                                                editSaga(saga.id, {
                                                    op: "move",
                                                    tmdbId: f.tmdbId,
                                                    index: i + 1,
                                                }),
                                            )
                                        }
                                    >
                                        ↓
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`Retirer ${title} de la saga`}
                                        title="Retirer de la saga"
                                        disabled={busy}
                                        onClick={() =>
                                            run(
                                                editSaga(saga.id, {
                                                    op: "remove",
                                                    tmdbId: f.tmdbId,
                                                }),
                                            )
                                        }
                                    >
                                        ×
                                    </button>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ol>
            {saga.films.length === 0 && (
                <p className="mono muted">
                    Saga vide : ajoute ses flims ci-dessous, ou depuis la page
                    d'un flim.
                </p>
            )}
            {error && <p className="share__error mono">{error}</p>}
            {viewerId !== null && <AddFilm saga={saga} onChanged={onChanged} />}
            {viewerId === saga.createdBy && (
                <div className="share">
                    {!confirmDelete ? (
                        <button
                            type="button"
                            className="action"
                            onClick={() => setConfirmDelete(true)}
                        >
                            Supprimer la saga
                        </button>
                    ) : (
                        <div className="share__buttons">
                            <button
                                type="button"
                                className="action action--primary"
                                disabled={busy}
                                onClick={() =>
                                    run(deleteSaga(saga.id), () => {
                                        onChanged();
                                        location.hash = href.sagas();
                                    })
                                }
                            >
                                Supprimer pour de bon
                            </button>
                            <button
                                type="button"
                                className="action"
                                onClick={() => setConfirmDelete(false)}
                            >
                                Annuler
                            </button>
                        </div>
                    )}
                </div>
            )}
        </>
    );
};

export const Sagas = ({
    archive,
    saga: sagaId,
    viewerId,
    onChanged,
}: {
    archive: ApiArchive;
    saga: string | null;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const selected = archive.sagas.find((s) => s.id === sagaId) ?? null;
    const sorted = [...archive.sagas].sort((a, b) =>
        a.name.localeCompare(b.name, "fr"),
    );
    return (
        <main className="page">
            <SagaTabs current="sagas" />
            <section className="hero">
                <h1 className="hero__word">
                    Sagas
                    <span className="hero__count">
                        [{archive.sagas.length}]
                    </span>
                </h1>
                {viewerId !== null && (
                    <NewSaga
                        onCreated={(id) => {
                            onChanged();
                            location.hash = href.sagas(id);
                        }}
                    />
                )}
            </section>

            {selected ? (
                <SagaDetail
                    archive={archive}
                    saga={selected}
                    viewerId={viewerId}
                    onChanged={onChanged}
                />
            ) : (
                <div className="sagas">
                    {sorted.length === 0 && (
                        <p
                            className="serif"
                            style={{ fontSize: 30, fontStyle: "italic" }}
                        >
                            Aucune saga pour l'instant.
                        </p>
                    )}
                    {sorted.map((s) => {
                        const seen = progress(archive, s);
                        return (
                            <a
                                key={s.id}
                                className="saga-card"
                                href={href.sagas(s.id)}
                            >
                                <div className="saga-card__head">
                                    <span className="saga-card__name">
                                        {s.name}
                                    </span>
                                    <span className="mono muted">
                                        {seen}/
                                        {plural(
                                            s.films.length,
                                            "flim",
                                            "flims",
                                        )}
                                        {seen === s.films.length &&
                                        s.films.length > 0
                                            ? " · terminée"
                                            : ""}
                                    </span>
                                </div>
                                <div className="saga-card__strip">
                                    {s.films.map((f) => {
                                        const film =
                                            archive.films[String(f.tmdbId)];
                                        const watched = archive.sessions.some(
                                            (x) =>
                                                x.shared &&
                                                x.tmdbId === f.tmdbId,
                                        );
                                        return (
                                            <span
                                                key={f.tmdbId}
                                                className={
                                                    watched
                                                        ? "is-seen"
                                                        : undefined
                                                }
                                            >
                                                <Poster
                                                    url={film?.posterUrl}
                                                    title={film?.title ?? ""}
                                                />
                                            </span>
                                        );
                                    })}
                                </div>
                                <div className="meter" aria-hidden>
                                    <div
                                        style={{
                                            width: `${s.films.length ? (seen / s.films.length) * 100 : 0}%`,
                                        }}
                                    />
                                </div>
                            </a>
                        );
                    })}
                </div>
            )}
        </main>
    );
};
