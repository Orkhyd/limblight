import { type CSSProperties, useMemo } from "react";
import type { ApiArchive, ApiReaction } from "../api";
import { linkForSession } from "../derive";
import { RichText } from "./RichText";
import { Avatar } from "./ui";

// How many avis ride the strip; enough that a loop takes a while.
const PULL_COUNT = 14;

// A tilt between min and max degrees, either way round.
const tilt = (min: number, max: number) =>
    (Math.random() < 0.5 ? -1 : 1) * (min + Math.random() * (max - min));

const shuffle = <A,>(items: ReadonlyArray<A>): Array<A> => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j] as A, out[i] as A];
    }
    return out;
};

// Long comments get smaller type so the cards keep roughly one size.
const sizeFor = (comment: string) =>
    comment.length < 60 ? "l" : comment.length < 180 ? "m" : "s";

const Pull = ({
    archive,
    avis,
    posterTilt,
    cardTilt,
}: {
    archive: ApiArchive;
    avis: ApiReaction;
    posterTilt: number;
    cardTilt: number;
}) => {
    const film = archive.films[String(avis.tmdbId)];
    const person = archive.people[avis.personId];
    const comment = avis.comment?.trim() ?? "";
    return (
        <a
            className="pull"
            href={linkForSession(archive, avis.sessionId)}
            tabIndex={-1}
        >
            <span
                className="pull__poster"
                style={{ "--r": `${posterTilt}deg` } as CSSProperties}
            >
                {film?.posterUrl ? (
                    <img
                        src={film.posterUrl.replace("/w500/", "/w185/")}
                        alt=""
                        loading="lazy"
                    />
                ) : (
                    <span className="pull__fallback">{film?.title ?? "?"}</span>
                )}
            </span>
            <span
                className="pull__card"
                style={{ "--r": `${cardTilt}deg` } as CSSProperties}
            >
                <span className="pull__who">
                    <Avatar person={person} />
                    <strong>{person?.name ?? "?"}</strong>
                </span>
                <q
                    className={`pull__comment pull__comment--${sizeFor(comment)}`}
                >
                    <RichText text={comment} inLink />
                </q>
                <span className="pull__meta mono">
                    {film?.title ?? "un flim"}
                    {film?.year && ` (${film.year})`}
                    {avis.rating !== null && ` · ${avis.rating}/10`}
                </span>
            </span>
        </a>
    );
};

// The home page's hero strip: commented avis drawn at random from those
// the viewer can see, each on a paper card beside its film's poster, the
// two leaning opposite ways like prints dropped on a table. Scrolls on
// its own, paused on hover.
export const CommentPull = ({ archive }: { archive: ApiArchive }) => {
    const pulls = useMemo(
        () =>
            shuffle(archive.reactions.filter((r) => r.comment?.trim()))
                .slice(0, PULL_COUNT)
                .map((avis) => {
                    const posterTilt = tilt(2, 5);
                    return {
                        avis,
                        posterTilt,
                        cardTilt:
                            -Math.sign(posterTilt) * (1 + Math.random() * 2.5),
                    };
                }),
        [archive],
    );
    if (pulls.length === 0) return null;

    return (
        <div className="pulls" aria-hidden>
            <div
                className="pulls__track"
                style={
                    { "--duration": `${pulls.length * 8}s` } as CSSProperties
                }
            >
                {[0, 1].flatMap((copy) =>
                    pulls.map((p) => (
                        <Pull
                            key={`${copy}-${p.avis.sessionId}-${p.avis.personId}`}
                            archive={archive}
                            {...p}
                        />
                    )),
                )}
            </div>
        </div>
    );
};
