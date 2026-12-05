import { useEffect, useState } from "react";
import {
    type ApiArchive,
    type ApiMe,
    type ApiOpenRoom,
    type ApiRoomNight,
    useSalle,
} from "../api";
import { Avatar, Avatars, Failure, Loading } from "../components/ui";
import { clock, formatDate } from "../format";
import { href } from "../router";

// The Salle tab (docs/features/c-limb.md): limb-rum's watch room open
// right now -- the film, who's in, where it's at -- and the way in; when
// none is open, the last nights watched in a room. Asked again every
// 10 s while the tab is in view: a room changes by the minute, and a
// handful of members on one page is nothing for the bot.
const REFRESH_MS = 10_000;

const useTicking = () => {
    const [tick, setTick] = useState(0);
    useEffect(() => {
        const id = setInterval(() => {
            if (document.visibilityState === "visible") setTick((t) => t + 1);
        }, REFRESH_MS);
        const onShow = () => {
            if (document.visibilityState === "visible") setTick((t) => t + 1);
        };
        document.addEventListener("visibilitychange", onShow);
        return () => {
            clearInterval(id);
            document.removeEventListener("visibilitychange", onShow);
        };
    }, []);
    return tick;
};

const STATUS: Record<ApiOpenRoom["viewers"][number]["status"], string> = {
    ready: "",
    "catching-up": "rattrape",
    stalled: "en attente",
    lobby: "à l'entrée",
};

const OpenRoom = ({
    room,
    archive,
}: {
    room: ApiOpenRoom;
    archive: ApiArchive;
}) => {
    const inArchive =
        room.tmdbId !== null &&
        archive.films[String(room.tmdbId)] !== undefined;
    const share =
        room.durationSeconds > 0
            ? Math.min(1, room.positionSeconds / room.durationSeconds)
            : 0;
    const present = room.viewers.filter((v) => v.status !== "lobby");
    return (
        <article className="salle-room">
            <div className="salle-room__poster">
                {room.posterUrl ? (
                    <img src={room.posterUrl} alt="" loading="lazy" />
                ) : (
                    <span className="serif" aria-hidden>
                        {room.title.slice(0, 1)}
                    </span>
                )}
            </div>
            <div className="salle-room__body">
                <p className="mono muted salle-room__eyebrow">
                    <span className="salle-room__live" aria-hidden />
                    Salle ouverte · depuis{" "}
                    {new Date(room.startedAt).toLocaleTimeString("fr-FR", {
                        hour: "2-digit",
                        minute: "2-digit",
                    })}
                </p>
                <h2 className="salle-room__title">
                    {inArchive && room.tmdbId !== null ? (
                        <a href={href.film(room.tmdbId)}>{room.title}</a>
                    ) : (
                        room.title
                    )}
                    {room.year !== null && (
                        <span className="mono muted"> {room.year}</span>
                    )}
                </h2>
                <p className="mono salle-room__state">
                    {room.playing ? "▶ en cours" : "❚❚ en pause"} ·{" "}
                    {clock(room.positionSeconds)}
                    {room.durationSeconds > 0 && (
                        <span className="muted">
                            {" "}
                            / {clock(room.durationSeconds)}
                        </span>
                    )}
                </p>
                <div className="meter" aria-hidden>
                    <div style={{ width: `${share * 100}%` }} />
                </div>
                <p className="mono muted">
                    {present.length === 0
                        ? "Personne devant l'écran pour l'instant"
                        : `${present.length} dans la salle`}
                </p>
                <ul className="salle-room__viewers">
                    {room.viewers.map((v) => (
                        <li
                            key={v.person.id}
                            className={
                                v.status === "lobby" ? "is-lobby" : undefined
                            }
                        >
                            <Avatar person={v.person} />
                            <span>{v.person.name}</span>
                            {STATUS[v.status] && (
                                <small className="mono muted">
                                    {STATUS[v.status]}
                                </small>
                            )}
                        </li>
                    ))}
                </ul>
                <a
                    className="action action--primary salle-room__join"
                    href={room.joinUrl}
                >
                    Rejoindre
                </a>
            </div>
        </article>
    );
};

const RecentNights = ({
    nights,
    archive,
}: {
    nights: ReadonlyArray<ApiRoomNight>;
    archive: ApiArchive;
}) => (
    <ol className="salle-recent">
        {nights.map((n) => {
            const poster =
                n.tmdbId !== null
                    ? (archive.films[String(n.tmdbId)]?.posterUrl ?? null)
                    : null;
            const body = (
                <>
                    <span className="salle-recent__poster">
                        {poster && <img src={poster} alt="" loading="lazy" />}
                    </span>
                    <span className="salle-recent__title">
                        {archive.films[String(n.tmdbId)]?.title ?? n.title}
                        <small className="mono muted">
                            {formatDate(n.startedAt)}
                        </small>
                    </span>
                    <Avatars ids={n.viewerIds} people={archive.people} />
                </>
            );
            return (
                <li key={n.roomId}>
                    {n.sessionId ? (
                        <a href={href.session(n.sessionId)}>{body}</a>
                    ) : (
                        <div>{body}</div>
                    )}
                </li>
            );
        })}
    </ol>
);

export const SallePage = ({
    archive,
    tools,
}: {
    archive: ApiArchive;
    tools: ApiMe["tools"];
}) => {
    const tick = useTicking();
    const salle = useSalle(tick);
    if (salle.state === "loading") return <Loading label="Salle" />;
    if (salle.state === "error") return <Failure message={salle.message} />;
    const { open, recent, enabled, unreachable } = salle.data;
    return (
        <main className="page">
            <section className="hero">
                <h1 className="hero__word">
                    Salle
                    <span className="hero__count">[{open.length}]</span>
                </h1>
                <p className="mono muted">
                    Un flim lancé pour tout le monde, dans le navigateur : on
                    entre avec son compte Discord.
                </p>
            </section>

            {open.map((room) => (
                <OpenRoom key={room.id} room={room} archive={archive} />
            ))}
            {open.length === 0 && (
                <p className="salle-empty serif">
                    {!enabled
                        ? "Les salles ne sont pas encore reliées au bot."
                        : unreachable
                          ? "La salle ne répond pas pour l'instant."
                          : "Pas de salle ouverte ce soir."}
                </p>
            )}

            {recent.length > 0 && (
                <>
                    <div className="section-head">
                        <span className="mono muted">Archive</span>
                        <h2>
                            Dernières <em>séances en salle</em>
                        </h2>
                    </div>
                    <RecentNights nights={recent} archive={archive} />
                </>
            )}

            {tools && (
                <>
                    <div className="section-head">
                        <span className="mono muted">Admin</span>
                        <h2>
                            Les <em>outils</em>
                        </h2>
                    </div>
                    <p className="salle-tools mono">
                        <a
                            href={tools.limbRum}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Ouvrir une salle · limb-rum ↗
                        </a>
                        <a href={tools.cLimb} target="_blank" rel="noreferrer">
                            Couper un clip · c-limb ↗
                        </a>
                    </p>
                </>
            )}
        </main>
    );
};
