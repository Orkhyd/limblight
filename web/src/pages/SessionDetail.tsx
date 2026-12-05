import { useEffect, useState } from "react";
import {
    type ApiArchive,
    type ApiSession,
    addSolo,
    deleteSoloSession,
    setPresence,
    setSessionFinished,
    setSessionShared,
} from "../api";
import { Comments } from "../components/Comments";
import { DuelCard, DuelEditor } from "../components/Duel";
import { FavoriteCast } from "../components/FavoriteCast";
import { FilmFixer } from "../components/FilmFixer";
import { DetailTitle, HeaderArt, useFilmArt } from "../components/HeaderArt";
import { Hits } from "../components/Hits";
import { Moments } from "../components/Moments";
import { ReactionForm } from "../components/ReactionForm";
import { TagEditor } from "../components/TagEditor";
import { Avatar, Loading } from "../components/ui";
import { countedReactions, filmOf, ratingsByFilm, timesSeen } from "../derive";
import {
    detailTitleClass,
    formatDate,
    formatLongDate,
    formatRuntime,
    genreFr,
    pad,
    plural,
} from "../format";
import { backToList, href, walkTo } from "../router";
import {
    clearEntrance,
    isTypingTarget,
    readEntrance,
    setEntrance,
    useSwipeNav,
} from "../swipe";

// "Vu le …", or for a viewing spread over several days or not finished
// yet, when it began, when it was picked back up and where it stopped.
export const whenLine = (
    session: ApiSession,
    runtimeMinutes: number | null,
): string => {
    const first = session.sittings[0];
    if (session.finished)
        return first
            ? `Commencé le ${formatLongDate(first)}, fini le ${formatLongDate(session.watchedAt)}`
            : `Vu le ${formatLongDate(session.watchedAt)}`;
    const started = first
        ? `Commencé le ${formatLongDate(first)}, repris le ${formatLongDate(session.watchedAt)}`
        : `Commencé le ${formatLongDate(session.watchedAt)}`;
    if (session.progress === null) return `${started} · pas encore fini`;
    const at =
        runtimeMinutes !== null
            ? formatRuntime(Math.round(session.progress * runtimeMinutes))
            : null;
    return at !== null
        ? `${started} · arrêté à ${at} sur ${formatRuntime(runtimeMinutes)}`
        : `${started} · arrêté à ${Math.round(session.progress * 100)} %`;
};

// "Pas fini" / "Fini" for someone who was there: what the end-of-watch
// check records on its own, by hand. One click -- it only changes how
// the séance is drawn and whether the next playback picks it back up.
const FinishedToggle = ({
    session,
    onChanged,
}: {
    session: ApiSession;
    onChanged: () => void;
}) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const submit = () => {
        setBusy(true);
        setError(null);
        setSessionFinished(session.id, !session.finished)
            .then(onChanged)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    return (
        <div className="share">
            <button
                type="button"
                className="action"
                onClick={submit}
                disabled={busy}
            >
                {busy
                    ? "…"
                    : session.finished
                      ? "Pas fini, on reprendra"
                      : "C'est fini"}
            </button>
            {!session.finished && (
                <p className="share__explain">
                    La prochaine fois que ce flim sera lancé sur Plex par des
                    personnes qui étaient là, la séance reprendra ici.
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

// "Passer en Ensemble" for the viewer's own solo session, and its undo
// while nobody else has confirmed being there. Two clicks: moving a film
// into the group history shows it to the whole server.
const ShareToggle = ({
    session,
    onChanged,
}: {
    session: ApiSession;
    onChanged: () => void;
}) => {
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const toShared = !session.shared;

    const submit = () => {
        setBusy(true);
        setError(null);
        setSessionShared(session.id, toShared)
            .then(onChanged)
            .catch((e: Error) => setError(e.message))
            .finally(() => {
                setBusy(false);
                setConfirming(false);
            });
    };

    return (
        <div className="share">
            {!confirming ? (
                <button
                    type="button"
                    className="action"
                    onClick={() => setConfirming(true)}
                >
                    {toShared ? "Passer en Ensemble" : "Repasser en solo"}
                </button>
            ) : (
                <>
                    <p className="share__explain">
                        {toShared
                            ? "Elle rejoindra l'historique de groupe, visible par tout le serveur, et les autres pourront confirmer leur présence avec /jévu."
                            : "Elle redeviendra une séance solo, visible par toi seul."}
                    </p>
                    <div className="share__buttons">
                        <button
                            type="button"
                            className="action action--primary"
                            onClick={submit}
                            disabled={busy}
                        >
                            {busy ? "…" : "Confirmer"}
                        </button>
                        <button
                            type="button"
                            className="action"
                            onClick={() => setConfirming(false)}
                            disabled={busy}
                        >
                            Annuler
                        </button>
                    </div>
                </>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
};

// "Supprimer ce flim" on your own solo, two clicks. Back to the list
// once it's gone (its page no longer exists).
const DeleteSolo = ({
    session,
    hasAvis,
    onChanged,
}: {
    session: ApiSession;
    hasAvis: boolean;
    onChanged: () => void;
}) => {
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    return (
        <div className="share">
            {!confirming ? (
                <button
                    type="button"
                    className="action"
                    onClick={() => setConfirming(true)}
                >
                    Supprimer ce flim
                </button>
            ) : (
                <>
                    <p className="share__explain">
                        {hasAvis
                            ? "Le flim disparaîtra de tes solos, avec ton avis dessus."
                            : "Le flim disparaîtra de tes solos."}
                    </p>
                    <div className="share__buttons">
                        <button
                            type="button"
                            className="action action--primary"
                            disabled={busy}
                            onClick={() => {
                                setBusy(true);
                                setError(null);
                                deleteSoloSession(session.id)
                                    .then(() => {
                                        onChanged();
                                        location.hash = href.sessions;
                                    })
                                    .catch((e: Error) => {
                                        setError(e.message);
                                        setBusy(false);
                                    });
                            }}
                        >
                            {busy ? "…" : "Supprimer"}
                        </button>
                        <button
                            type="button"
                            className="action"
                            disabled={busy}
                            onClick={() => setConfirming(false)}
                        >
                            Annuler
                        </button>
                    </div>
                </>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
};

// Past this, "J'étais là" first asks whether it really was with the
// group: ticking an old séance is how a fresh solo rewatch ended up
// counted as part of a 2025 room.
const RECENT_MS = 2 * 24 * 60 * 60 * 1000;

const today = () => new Date().toISOString().slice(0, 10);

// "J'étais là" / "Je n'y étais pas" on an Ensemble session -- the same
// answer /jévu records, one click since it only concerns the clicker.
// On a séance older than two days, "J'étais là" asks first: with them,
// or on your own -- which files a solo, and any solo of a film the group
// saw shows under its room as "vu à part".
const PresenceToggle = ({
    archive,
    session,
    viewerId,
    present,
    onChanged,
}: {
    archive: ApiArchive;
    session: ApiSession;
    viewerId: string;
    present: boolean;
    onChanged: () => void;
}) => {
    const [step, setStep] = useState<"idle" | "ask" | "apart">("idle");
    // Their latest solo of the film, if any (the Letterboxd sync may have
    // filed it already): its date is the default, so it gets reused.
    const ownSolo = archive.sessions.find(
        (s) =>
            !s.shared &&
            s.tmdbId !== null &&
            s.tmdbId === session.tmdbId &&
            s.viewerIds.includes(viewerId),
    );
    const [date, setDate] = useState(
        () => ownSolo?.watchedAt.slice(0, 10) ?? today(),
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const old = Date.now() - new Date(session.watchedAt).getTime() > RECENT_MS;

    const run = (action: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        action()
            .then(() => {
                setStep("idle");
                onChanged();
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    const markPresent = () => run(() => setPresence(session.id, !present));
    const tmdbId = session.tmdbId;

    return (
        <div className="share">
            {step === "idle" && (
                <button
                    type="button"
                    className={present ? "action" : "action action--primary"}
                    disabled={busy}
                    onClick={() =>
                        !present && old ? setStep("ask") : markPresent()
                    }
                >
                    {busy ? "…" : present ? "Je n'y étais pas" : "J'étais là"}
                </button>
            )}
            {step === "ask" && (
                <>
                    <p className="share__explain">
                        Tu l'as vu avec eux, le{" "}
                        {formatLongDate(session.watchedAt)} ?
                    </p>
                    <div className="share__buttons">
                        <button
                            type="button"
                            className="action action--primary"
                            onClick={markPresent}
                            disabled={busy}
                        >
                            {busy ? "…" : "Oui, avec eux"}
                        </button>
                        {tmdbId !== null && (
                            <button
                                type="button"
                                className="action"
                                onClick={() => setStep("apart")}
                                disabled={busy}
                            >
                                Non, de mon côté
                            </button>
                        )}
                        <button
                            type="button"
                            className="action"
                            onClick={() => setStep("idle")}
                            disabled={busy}
                        >
                            Annuler
                        </button>
                    </div>
                </>
            )}
            {step === "apart" && tmdbId !== null && (
                <>
                    <label className="add-solo__date">
                        <span className="mono muted">Vu le</span>
                        <input
                            type="date"
                            className="search"
                            value={date}
                            max={today()}
                            onChange={(e) => setDate(e.target.value)}
                        />
                    </label>
                    <p className="share__explain">
                        {ownSolo
                            ? "Tu l'as déjà en solo : à cette date, il ne sera pas ajouté une deuxième fois."
                            : "Il rejoindra tes solos, et apparaîtra ici en « vu à part »."}
                    </p>
                    <div className="share__buttons">
                        <button
                            type="button"
                            className="action action--primary"
                            onClick={() => run(() => addSolo(tmdbId, date))}
                            disabled={busy || !date}
                        >
                            {busy ? "…" : "Confirmer"}
                        </button>
                        <button
                            type="button"
                            className="action"
                            onClick={() => setStep("ask")}
                            disabled={busy}
                        >
                            Retour
                        </button>
                    </div>
                </>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
};

export const SessionDetail = ({
    archive,
    id,
    viewerId,
    admin,
    onChanged,
    refreshing,
}: {
    archive: ApiArchive;
    id: string;
    viewerId: string | null;
    // the admin's tools (attaching an old duel)
    admin: boolean;
    onChanged: () => void;
    // A reload is in flight: a session missing from the current copy may
    // be one just created ("+ Ajouter un film"), not a wrong link.
    refreshing: boolean;
}) => {
    const session = archive.sessions.find((s) => s.id === id);
    // Reached by a swipe or an arrow: come in from that side.
    const [entrance] = useState(readEntrance);
    useEffect(clearEntrance, []);

    // Prev/next walks the same kind of session (shared vs solo) the one
    // on screen is, like /session history's ◀/▶ within its scope.
    const siblings = session
        ? archive.sessions.filter((s) => s.shared === session.shared)
        : [];
    const index = session ? siblings.indexOf(session) : -1;
    const older = siblings[index + 1];
    const newer = index > 0 ? siblings[index - 1] : undefined;

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            // Never while typing (the avis form, the tag field) -- an
            // arrow there moves the caret, not to another film.
            if (isTypingTarget(e.target)) return;
            // An open picker panel handles its own Escape (closing itself).
            if (e.key === "Escape" && !document.querySelector(".panel")) {
                backToList(session?.id);
                return;
            }
            // The keys turn the page the same way a swipe does.
            if (e.key === "ArrowLeft" && older) {
                setEntrance("from-left");
                walkTo(href.session(older.id));
            }
            if (e.key === "ArrowRight" && newer) {
                setEntrance("from-right");
                walkTo(href.session(newer.id));
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [older, newer, session?.id]);

    // The same walk by touch, for the installed app: a finger moving right
    // goes to the older séance (like ←), moving left to the newer (like →).
    const art = useFilmArt("movie", session?.tmdbId);

    useSwipeNav({
        onSwipeRight: older ? () => walkTo(href.session(older.id)) : undefined,
        onSwipeLeft: newer ? () => walkTo(href.session(newer.id)) : undefined,
    });

    if (!session && refreshing) {
        return <Loading label="Séance" />;
    }
    if (!session) {
        return (
            <div className="state">
                <div>
                    <p className="state__title">Séance introuvable.</p>
                    <a className="chip" href={href.sessions}>
                        Retour à l'archive
                    </a>
                </div>
            </div>
        );
    }

    const film = filmOf(archive, session);
    const stats =
        session.tmdbId === null
            ? undefined
            : ratingsByFilm(countedReactions(archive)).get(session.tmdbId);
    const reactions = archive.reactions.filter(
        (r) => r.tmdbId === session.tmdbId,
    );
    const comments = reactions.filter((r) => r.comment);
    const myReaction = archive.reactions.find(
        (r) => r.sessionId === session.id && r.personId === viewerId,
    );
    const duel = archive.duels.find((d) => d.sessionId === session.id);
    const rewatches = archive.sessions.filter(
        (s) =>
            s.tmdbId !== null &&
            s.tmdbId === session.tmdbId &&
            s.id !== session.id,
    );

    return (
        <main
            className={`page page--swipe${entrance ? ` page--${entrance}` : ""}`}
            key={session.id}
        >
            <section className="detail">
                <HeaderArt art={art} poster={film?.posterUrl} />
                <div className="detail__number" aria-hidden>
                    {session.number ?? "—"}
                </div>

                <div className="detail__grid">
                    <div>
                        <div className="detail__poster">
                            {film?.posterUrl ? (
                                <img
                                    src={film.posterUrl}
                                    alt={`Affiche de ${session.title}`}
                                />
                            ) : (
                                <span className="tile__fallback">
                                    {session.title}
                                </span>
                            )}
                        </div>
                        {viewerId !== null && (
                            <FilmFixer
                                session={session}
                                film={film}
                                currentPoster={film?.posterUrl ?? null}
                                onChanged={onChanged}
                            />
                        )}
                    </div>
                    <div>
                        <span className="mono accent">
                            {session.number
                                ? `Séance N°${pad(session.number)}`
                                : "Séance solo"}
                            <span className="muted">
                                {" "}
                                /{" "}
                                {
                                    archive.sessions.filter((s) => s.shared)
                                        .length
                                }
                            </span>
                        </span>
                        <DetailTitle
                            art={art}
                            title={session.title}
                            className={detailTitleClass(session.title)}
                        />
                        <p
                            className={
                                session.finished
                                    ? "detail__when"
                                    : "detail__when detail__when--unfinished"
                            }
                        >
                            {whenLine(session, film?.runtimeMinutes ?? null)}
                        </p>
                        {!session.finished && session.progress !== null && (
                            <div
                                className="progress-dash"
                                role="img"
                                aria-label={`${Math.round(session.progress * 100)} % vu`}
                            >
                                <span
                                    style={{
                                        width: `${session.progress * 100}%`,
                                    }}
                                />
                                <i
                                    style={{
                                        left: `${session.progress * 100}%`,
                                    }}
                                />
                                <small
                                    className="progress-dash__pct"
                                    style={{
                                        left: `${session.progress * 100}%`,
                                    }}
                                >
                                    {Math.round(session.progress * 100)} %
                                </small>
                            </div>
                        )}
                        <div className="facts">
                            {[
                                ["Année", session.year ?? film?.year],
                                ["Réalisation", film?.director],
                                [
                                    "Durée",
                                    formatRuntime(film?.runtimeMinutes ?? null),
                                ],
                                [
                                    "Genres",
                                    film?.genres.map(genreFr).join(", "),
                                ],
                                [
                                    "TMDB",
                                    film?.tmdbRating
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
                    </div>
                </div>

                <div className="detail__body">
                    <aside>
                        <div className="mono muted">Note du serveur</div>
                        {stats ? (
                            <>
                                <div className="score">
                                    <span className="score__value">
                                        {stats.average.toFixed(1)}
                                    </span>
                                    <span className="score__max">/10</span>
                                </div>
                                <div className="meter" aria-hidden>
                                    <div
                                        style={{
                                            width: `${stats.average * 10}%`,
                                        }}
                                    />
                                </div>
                                <div className="mono muted">
                                    {plural(stats.count, "vote", "votes")}
                                </div>
                            </>
                        ) : (
                            <p
                                className="serif"
                                style={{
                                    fontSize: 30,
                                    fontStyle: "italic",
                                    margin: "8px 0 0",
                                }}
                            >
                                Pas encore noté.
                            </p>
                        )}

                        <div className="mono muted" style={{ marginTop: 48 }}>
                            Dans la salle · {session.viewerIds.length}
                        </div>
                        <div className="people">
                            {session.viewerIds.length === 0 && (
                                <span className="muted">
                                    Personne n'a encore confirmé.
                                </span>
                            )}
                            {session.viewerIds.map((pid) => (
                                <a
                                    className="person"
                                    key={pid}
                                    href={href.profile(pid)}
                                >
                                    <Avatar
                                        person={archive.people[pid]}
                                        large
                                    />
                                    {archive.people[pid]?.name ?? pid}
                                    {session.tmdbId !== null && (
                                        <Hits
                                            times={timesSeen(
                                                archive,
                                                session.tmdbId,
                                                pid,
                                            )}
                                        />
                                    )}
                                </a>
                            ))}
                        </div>
                        {session.apart.length > 0 && (
                            <>
                                <div className="mono muted apart__label">
                                    Vu à part · {session.apart.length}
                                </div>
                                <div className="people apart">
                                    {session.apart.map((a) => {
                                        const who = (
                                            <>
                                                <Avatar
                                                    person={
                                                        archive.people[
                                                            a.personId
                                                        ]
                                                    }
                                                    large
                                                />
                                                <span>
                                                    {archive.people[a.personId]
                                                        ?.name ?? a.personId}
                                                    <small className="mono muted">
                                                        {formatDate(
                                                            a.watchedAt,
                                                        )}
                                                    </small>
                                                </span>
                                                {session.tmdbId !== null && (
                                                    <Hits
                                                        times={timesSeen(
                                                            archive,
                                                            session.tmdbId,
                                                            a.personId,
                                                        )}
                                                    />
                                                )}
                                            </>
                                        );
                                        // Its owner opens the solo; anyone else, their profile.
                                        return a.personId === viewerId ? (
                                            <a
                                                className="person"
                                                key={a.sessionId}
                                                href={href.session(a.sessionId)}
                                            >
                                                {who}
                                            </a>
                                        ) : (
                                            <a
                                                className="person"
                                                key={a.sessionId}
                                                href={href.profile(a.personId)}
                                            >
                                                {who}
                                            </a>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                        {session.source === "live_recording" && (
                            <Moments sessionId={session.id} />
                        )}
                        {viewerId !== null && session.shared && (
                            <PresenceToggle
                                archive={archive}
                                session={session}
                                viewerId={viewerId}
                                present={session.viewerIds.includes(viewerId)}
                                onChanged={onChanged}
                            />
                        )}
                        {viewerId !== null &&
                            session.source === "live_recording" &&
                            session.viewerIds.includes(viewerId) && (
                                <FinishedToggle
                                    session={session}
                                    onChanged={onChanged}
                                />
                            )}
                        {viewerId !== null &&
                            session.viewerIds.includes(viewerId) &&
                            (!session.shared ||
                                (session.markedShared &&
                                    session.viewerIds.length < 2)) && (
                                <ShareToggle
                                    session={session}
                                    onChanged={onChanged}
                                />
                            )}
                        {viewerId !== null &&
                            !session.shared &&
                            session.viewerIds.length === 1 &&
                            session.viewerIds[0] === viewerId && (
                                <DeleteSolo
                                    session={session}
                                    hasAvis={archive.reactions.some(
                                        (r) =>
                                            r.sessionId === session.id &&
                                            r.personId === viewerId,
                                    )}
                                    onChanged={onChanged}
                                />
                            )}

                        {admin && session.shared && (
                            <DuelEditor
                                archive={archive}
                                session={session}
                                onChanged={onChanged}
                            />
                        )}

                        {film &&
                            (viewerId !== null || film.tags.length > 0) && (
                                <TagEditor
                                    tmdbId={film.tmdbId}
                                    tags={film.tags}
                                    taggedBy={(name) =>
                                        archive.tags
                                            .find((t) => t.name === name)
                                            ?.films.find(
                                                (f) => f.tmdbId === film.tmdbId,
                                            )?.taggedBy
                                    }
                                    allTags={archive.tags.map((t) => t.name)}
                                    sagas={archive.sagas}
                                    viewerId={viewerId}
                                    onChanged={onChanged}
                                />
                            )}

                        {rewatches.length > 0 && (
                            <>
                                <div
                                    className="mono muted"
                                    style={{ marginTop: 48 }}
                                >
                                    Autres séances de ce flim
                                </div>
                                <div className="chips">
                                    {rewatches.map((r) => (
                                        <a
                                            key={r.id}
                                            className="chip"
                                            href={href.session(r.id)}
                                        >
                                            {formatDate(r.watchedAt)}
                                        </a>
                                    ))}
                                </div>
                            </>
                        )}
                    </aside>

                    <div>
                        {duel && <DuelCard archive={archive} duel={duel} />}
                        {film?.overview && (
                            <p className="overview">{film.overview}</p>
                        )}
                        {film?.trailerUrl && (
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

                        <FavoriteCast
                            archive={archive}
                            reactions={reactions}
                            sessionId={
                                viewerId !== null &&
                                session.viewerIds.includes(viewerId) &&
                                session.tmdbId !== null
                                    ? session.id
                                    : null
                            }
                            mine={myReaction}
                            onChanged={onChanged}
                        />

                        {viewerId !== null &&
                            session.viewerIds.includes(viewerId) &&
                            session.tmdbId !== null && (
                                <ReactionForm
                                    // a "Moi aussi" changes my character
                                    // from outside the form: start afresh
                                    key={`${myReaction?.favoriteCharacter}|${myReaction?.characterPick?.photoUrl}`}
                                    sessionId={session.id}
                                    tmdbId={session.tmdbId}
                                    solo={!session.shared}
                                    current={archive.reactions.find(
                                        (r) =>
                                            r.sessionId === session.id &&
                                            r.personId === viewerId,
                                    )}
                                    onChanged={onChanged}
                                />
                            )}

                        <Comments
                            archive={archive}
                            comments={comments}
                            currentSessionId={session.id}
                            viewerId={viewerId}
                            onChanged={onChanged}
                        />
                    </div>
                </div>

                <nav className="pager" aria-label="Séances voisines">
                    {older ? (
                        <a
                            href={href.session(older.id)}
                            onClick={(e) => {
                                if (e.metaKey || e.ctrlKey || e.shiftKey)
                                    return;
                                e.preventDefault();
                                walkTo(href.session(older.id));
                            }}
                        >
                            <span className="mono muted">
                                <span className="kbd">←</span> Plus ancien ·{" "}
                                {formatDate(older.watchedAt)}
                            </span>
                            <div className="pager__title">{older.title}</div>
                        </a>
                    ) : (
                        <span />
                    )}
                    {newer && (
                        <a
                            href={href.session(newer.id)}
                            onClick={(e) => {
                                if (e.metaKey || e.ctrlKey || e.shiftKey)
                                    return;
                                e.preventDefault();
                                walkTo(href.session(newer.id));
                            }}
                        >
                            <span className="mono muted">
                                {formatDate(newer.watchedAt)} · Plus récent{" "}
                                <span className="kbd">→</span>
                            </span>
                            <div className="pager__title">{newer.title}</div>
                        </a>
                    )}
                </nav>
            </section>
        </main>
    );
};
