import { useEffect, useState } from "react";
import {
    type ApiShowDetail,
    type ApiShowFollow,
    type ApiTvStatus,
    followShow,
    markEpisodes,
    reviewShow,
    unfollowShow,
    useShowDetail,
    useShows,
} from "../api";
import {
    DetailPoster,
    DetailTitle,
    HeaderArt,
    useFilmArt,
} from "../components/HeaderArt";
import { MentionTextarea } from "../components/MentionTextarea";
import { RichText } from "../components/RichText";
import { atWidth, posterSrcSet } from "../components/ShowPoster";
import { Avatar, Failure, Loading, Segmented } from "../components/ui";
import {
    detailTitleClass,
    formatDate,
    formatDayMonth,
    formatRuntime,
    genreFr,
    pad,
    plural,
} from "../format";
import { href } from "../router";
import {
    episodeLabel,
    STATUS_ORDER,
    STATUS_STANDING,
    showOrder,
} from "../shows";
import {
    clearEntrance,
    type Entrance,
    isTypingTarget,
    readEntrance,
    setEntrance,
    useSwipeNav,
} from "../swipe";

const STATUS_OPTIONS = STATUS_ORDER.map(
    (s) => [s, STATUS_STANDING[s]] as const,
);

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

// Runs a write, then asks the page to refetch. One at a time: ticking is
// quick, and two writes racing would flicker.
const useAction = (onChanged: () => void) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const run = (action: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        action()
            .then(onChanged)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    return { busy, error, run };
};

// What I do to the show itself: follow, status, privacy, stop.
const FollowControls = ({
    detail,
    mine,
    run,
    busy,
}: {
    detail: ApiShowDetail;
    mine: ApiShowFollow | undefined;
    run: (action: () => Promise<unknown>) => void;
    busy: boolean;
}) => {
    const [leaving, setLeaving] = useState(false);
    const id = detail.card.tmdbId;
    if (!mine) {
        return (
            <div className="share__buttons">
                <button
                    type="button"
                    className="action action--primary"
                    disabled={busy}
                    onClick={() =>
                        run(() => followShow(id, { status: "watching" }))
                    }
                >
                    Je la regarde
                </button>
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() =>
                        run(() => followShow(id, { status: "planned" }))
                    }
                >
                    À voir
                </button>
            </div>
        );
    }
    return (
        <div className="show-controls">
            <Segmented<ApiTvStatus>
                label="Statut"
                options={STATUS_OPTIONS}
                value={mine.status}
                onChange={(status) => run(() => followShow(id, { status }))}
            />
            <label className="show-controls__private mono">
                <input
                    type="checkbox"
                    checked={mine.private}
                    disabled={busy}
                    onChange={(e) =>
                        run(() => followShow(id, { private: e.target.checked }))
                    }
                />
                Privé : visible par moi seul·e
            </label>
            {!leaving ? (
                <button
                    type="button"
                    className="action"
                    onClick={() => setLeaving(true)}
                >
                    Ne plus suivre
                </button>
            ) : (
                <>
                    <p className="share__explain">
                        Ça efface aussi les épisodes que tu as cochés.
                    </p>
                    <div className="share__buttons">
                        <button
                            type="button"
                            className="action action--primary"
                            disabled={busy}
                            onClick={() => run(() => unfollowShow(id))}
                        >
                            Confirmer
                        </button>
                        <button
                            type="button"
                            className="action"
                            onClick={() => setLeaving(false)}
                        >
                            Annuler
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};

// My rating and comment on the show.
const ReviewForm = ({
    tmdbId,
    mine,
    run,
    busy,
}: {
    tmdbId: number;
    mine: ApiShowFollow;
    run: (action: () => Promise<unknown>) => void;
    busy: boolean;
}) => {
    const [rating, setRating] = useState<number | null>(mine.rating);
    const [comment, setComment] = useState(mine.comment ?? "");
    return (
        <form
            className="show-review"
            onSubmit={(e) => {
                e.preventDefault();
                run(() => reviewShow(tmdbId, rating, comment));
            }}
        >
            <label className="mono muted">
                Ma note
                <select
                    value={rating ?? ""}
                    onChange={(e) =>
                        setRating(
                            e.target.value ? Number(e.target.value) : null,
                        )
                    }
                >
                    <option value="">—</option>
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                            {n}/10
                        </option>
                    ))}
                </select>
            </label>
            <MentionTextarea
                value={comment}
                maxLength={1000}
                rows={3}
                placeholder="Ton avis sur la série…"
                onValueChange={setComment}
            />
            <button type="submit" className="action" disabled={busy}>
                {busy ? "…" : "Enregistrer"}
            </button>
        </form>
    );
};

const ShowBody = ({
    detail,
    viewerId,
    onChanged,
    previous,
    next,
    entrance,
}: {
    detail: ApiShowDetail;
    viewerId: string | null;
    onChanged: () => void;
    // The shows either side of this one in my list, for swiping (and ←/→).
    previous: number | undefined;
    next: number | undefined;
    // Reached by a swipe or an arrow: come in from that side.
    entrance: Entrance | null;
}) => {
    const { busy, error, run } = useAction(onChanged);
    const art = useFilmArt("tv", detail.card.tmdbId);

    // The same walk as the séances': a finger moving right goes to the
    // show before this one in the list, moving left to the one after.
    useSwipeNav({
        onSwipeRight:
            previous === undefined
                ? undefined
                : () => {
                      location.hash = href.show(previous);
                  },
        onSwipeLeft:
            next === undefined
                ? undefined
                : () => {
                      location.hash = href.show(next);
                  },
    });
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (isTypingTarget(e.target)) return;
            if (e.key === "ArrowLeft" && previous !== undefined) {
                setEntrance("from-left");
                location.hash = href.show(previous);
            }
            if (e.key === "ArrowRight" && next !== undefined) {
                setEntrance("from-right");
                location.hash = href.show(next);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [previous, next]);
    const { card } = detail;
    const seen = new Set(detail.watched.map(([s, e]) => `${s}x${e}`));
    const mine = detail.follows.find((f) => f.personId === viewerId);
    const others = detail.follows.filter((f) => f.personId !== viewerId);

    // The season to open: where I am, else the latest.
    const [open, setOpen] = useState<ReadonlySet<number>>(() => {
        const current = detail.seasons.find((s) =>
            s.episodes.some(
                (e) => !e.upcoming && !seen.has(`${s.number}x${e.number}`),
            ),
        );
        const last = detail.seasons.at(-1);
        return new Set(
            [mine?.next?.season ?? current?.number ?? last?.number].flatMap(
                (n) => (n === undefined ? [] : [n]),
            ),
        );
    });

    const airing =
        card.airing === "Returning Series"
            ? "en cours de diffusion"
            : card.airing === "Ended"
              ? "terminée"
              : card.airing === "Canceled"
                ? "annulée"
                : null;
    // Where I am in it, in the line the séance page gives to its date.
    const whereIAm = !mine
        ? "Pas encore dans tes séries."
        : mine.watched === 0
          ? "Aucun épisode vu pour l'instant."
          : mine.next === null
            ? `Tout vu${card.nextAir ? `, prochain épisode le ${formatDayMonth(card.nextAir)}.` : "."}`
            : `${plural(mine.watched, "épisode vu", "épisodes vus")} sur ${card.totalEpisodes}, prochain : ${episodeLabel(mine.next.season, mine.next.episode)}`;

    const tick = (pick: Parameters<typeof markEpisodes>[2], seenNow: boolean) =>
        run(() => markEpisodes(card.tmdbId, seenNow, pick));

    return (
        <main
            className={`page page--swipe${entrance ? ` page--${entrance}` : ""}`}
        >
            {/* The séance page's header, for a show: its poster blurred
                behind, its first year in outline, the poster rising, the
                title large, where I am in it, then the facts. */}
            <section className="detail">
                <HeaderArt
                    art={art}
                    poster={card.posterUrl && atWidth(card.posterUrl, 342)}
                />
                <div className="detail__number" aria-hidden>
                    {card.year ?? "—"}
                </div>

                <div className="detail__grid">
                    <div>
                        <DetailPoster
                            src={
                                card.posterUrl
                                    ? atWidth(card.posterUrl, 500)
                                    : null
                            }
                            srcSet={
                                card.posterUrl
                                    ? posterSrcSet(card.posterUrl)
                                    : undefined
                            }
                            sizes="(max-width: 760px) 240px, 360px"
                            title={card.title}
                        />
                    </div>
                    <div>
                        <div className="detail__heading">
                            <span className="mono accent">
                                {mine ? STATUS_STANDING[mine.status] : "Série"}
                                {airing && (
                                    <span className="muted"> / {airing}</span>
                                )}
                            </span>
                            <DetailTitle
                                art={art}
                                title={card.title}
                                className={detailTitleClass(card.title)}
                            />
                            <p className="detail__when">{whereIAm}</p>
                        </div>
                        <div className="facts">
                            {[
                                ["Première diffusion", card.year],
                                ["Saisons", card.seasons || null],
                                ["Épisodes", card.totalEpisodes || null],
                                [
                                    "Genres",
                                    detail.genres.map(genreFr).join(", "),
                                ],
                                [
                                    "TMDB",
                                    detail.tmdbRating
                                        ? `${detail.tmdbRating.toFixed(1)} / 10`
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
                    <div className="show-follow">
                        {viewerId !== null && (
                            <FollowControls
                                detail={detail}
                                mine={mine}
                                run={run}
                                busy={busy}
                            />
                        )}
                        {mine && (
                            <div className="show-progress">
                                <Progress
                                    done={mine.watched}
                                    total={card.totalEpisodes}
                                />
                                {mine.next && (
                                    <button
                                        type="button"
                                        className="action"
                                        disabled={busy}
                                        onClick={() =>
                                            tick(
                                                {
                                                    episodes: [
                                                        [
                                                            mine.next?.season ??
                                                                0,
                                                            mine.next
                                                                ?.episode ?? 0,
                                                        ],
                                                    ],
                                                },
                                                true,
                                            )
                                        }
                                    >
                                        Vu{" "}
                                        {episodeLabel(
                                            mine.next.season,
                                            mine.next.episode,
                                        )}{" "}
                                        ✓
                                    </button>
                                )}
                            </div>
                        )}
                        {error && (
                            <p className="share__error mono" role="alert">
                                {error}
                            </p>
                        )}
                        <a className="mono muted" href={href.shows}>
                            ← Séries
                        </a>
                    </div>
                    <div className="detail__content">
                        {detail.overview && (
                            <p className="overview">{detail.overview}</p>
                        )}
                    </div>
                </div>
            </section>

            {viewerId !== null && (
                <section className="show-seasons">
                    {detail.seasons.map((season) => {
                        const aired = season.episodes.filter(
                            (e) => !e.upcoming,
                        );
                        const done = aired.filter((e) =>
                            seen.has(`${season.number}x${e.number}`),
                        ).length;
                        const complete =
                            aired.length > 0 && done === aired.length;
                        return (
                            <details
                                key={season.number}
                                className="season"
                                open={open.has(season.number)}
                                onToggle={(e) => {
                                    const isOpen = (
                                        e.currentTarget as HTMLDetailsElement
                                    ).open;
                                    setOpen((current) => {
                                        const next = new Set(current);
                                        if (isOpen) next.add(season.number);
                                        else next.delete(season.number);
                                        return next;
                                    });
                                }}
                            >
                                <summary className="season__head">
                                    <span className="season__name">
                                        {season.name ||
                                            `Saison ${season.number}`}
                                    </span>
                                    <span className="mono muted">
                                        {done} / {aired.length}
                                        {season.episodes.length >
                                            aired.length &&
                                            ` (+${season.episodes.length - aired.length} à venir)`}
                                    </span>
                                    <button
                                        type="button"
                                        className="action season__all"
                                        disabled={busy || aired.length === 0}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            tick(
                                                { season: season.number },
                                                !complete,
                                            );
                                        }}
                                    >
                                        {complete
                                            ? "Tout décocher"
                                            : "Tout cocher"}
                                    </button>
                                </summary>
                                <ol className="episodes">
                                    {season.episodes.map((ep) => {
                                        const isSeen = seen.has(
                                            `${season.number}x${ep.number}`,
                                        );
                                        return (
                                            <li
                                                key={ep.number}
                                                className={
                                                    ep.upcoming
                                                        ? "ep ep--upcoming"
                                                        : isSeen
                                                          ? "ep ep--seen"
                                                          : "ep"
                                                }
                                            >
                                                <button
                                                    type="button"
                                                    className="ep__check"
                                                    aria-pressed={isSeen}
                                                    aria-label={`${episodeLabel(season.number, ep.number)} vu`}
                                                    disabled={
                                                        busy || ep.upcoming
                                                    }
                                                    onClick={() =>
                                                        tick(
                                                            {
                                                                episodes: [
                                                                    [
                                                                        season.number,
                                                                        ep.number,
                                                                    ],
                                                                ],
                                                            },
                                                            !isSeen,
                                                        )
                                                    }
                                                >
                                                    ✓
                                                </button>
                                                <span className="ep__num mono">
                                                    E{pad(ep.number, 2)}
                                                </span>
                                                <span className="ep__name">
                                                    {ep.name}
                                                </span>
                                                <span className="ep__meta mono muted">
                                                    {[
                                                        ep.airDate
                                                            ? formatDate(
                                                                  ep.airDate,
                                                              )
                                                            : null,
                                                        formatRuntime(
                                                            ep.runtimeMinutes,
                                                        ),
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" · ")}
                                                </span>
                                                {!ep.upcoming && !isSeen && (
                                                    <button
                                                        type="button"
                                                        className="ep__upto mono"
                                                        disabled={busy}
                                                        title="Cocher tout jusqu'ici"
                                                        onClick={() =>
                                                            tick(
                                                                {
                                                                    upTo: [
                                                                        season.number,
                                                                        ep.number,
                                                                    ],
                                                                },
                                                                true,
                                                            )
                                                        }
                                                    >
                                                        ↑ jusqu'ici
                                                    </button>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ol>
                            </details>
                        );
                    })}
                </section>
            )}

            {mine && (
                <section className="show-section">
                    <h2 className="mono muted">Mon avis</h2>
                    <ReviewForm
                        tmdbId={card.tmdbId}
                        mine={mine}
                        run={run}
                        busy={busy}
                    />
                </section>
            )}

            {others.length > 0 && (
                <section className="show-section">
                    <h2 className="mono muted">
                        Qui la regarde · {others.length}
                    </h2>
                    <ul className="show__watchers show__watchers--wide">
                        {others.map((f) => (
                            <li key={f.personId}>
                                <Avatar
                                    person={detail.people[f.personId]}
                                    large
                                />
                                <span>
                                    <a href={href.profile(f.personId)}>
                                        {detail.people[f.personId]?.name ??
                                            f.personId}
                                    </a>
                                    <small className="mono muted">
                                        {STATUS_STANDING[f.status]} ·{" "}
                                        {f.watched}/{card.totalEpisodes}
                                        {f.rating !== null &&
                                            ` · ${f.rating}/10`}
                                    </small>
                                    {f.comment && (
                                        <q className="show__comment">
                                            <RichText text={f.comment} />
                                        </q>
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </main>
    );
};

export const ShowPage = ({
    tmdbId,
    viewerId,
}: {
    tmdbId: number;
    viewerId: string | null;
}) => {
    const [version, setVersion] = useState(0);
    const detail = useShowDetail(tmdbId, version);
    // Where this show sits in my list, to swipe to its neighbours. Fetched
    // once, so the order holds while I tick episodes here (ticking moves a
    // show to the front of its group).
    const shows = useShows();
    const order = shows.state === "ready" ? showOrder(shows.data.follows) : [];
    const at = order.indexOf(tmdbId);
    const [entrance] = useState(readEntrance);
    useEffect(clearEntrance, []);
    if (detail.state === "loading") return <Loading label="Série" />;
    if (detail.state === "error") return <Failure message={detail.message} />;
    if (detail.data === null) {
        return (
            <main className="page">
                <section className="hero">
                    <p className="state__title">Série introuvable.</p>
                    <a className="mono muted" href={href.shows}>
                        ← Séries
                    </a>
                </section>
            </main>
        );
    }
    return (
        <ShowBody
            detail={detail.data}
            viewerId={viewerId}
            onChanged={() => setVersion((v) => v + 1)}
            previous={at > 0 ? order[at - 1] : undefined}
            next={at >= 0 ? order[at + 1] : undefined}
            entrance={entrance}
        />
    );
};
