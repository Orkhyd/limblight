import type { ApiDivergentFilm, ApiProfile } from "../api";
import { filmLink } from "./filmLink";

// "Contre l'avis du groupe" (docs/features/profiles.md): the films they
// rated furthest above, and below, everyone else.

const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString("fr-FR");

const Row = ({ d }: { d: ApiDivergentFilm }) => {
    const gap = d.mine - d.group;
    return (
        <li>
            <a className="divergent__film" {...filmLink(d)}>
                <span className="divergent__poster">
                    {d.film.posterUrl && (
                        <img
                            src={d.film.posterUrl.replace("/w500/", "/w92/")}
                            alt=""
                            loading="lazy"
                        />
                    )}
                </span>
                <span className="divergent__title">
                    {d.film.title}
                    <span className="mono muted"> {d.film.year ?? ""}</span>
                </span>
                <span className="divergent__scores mono">
                    <b>{one(d.mine)}</b>
                    <span className="muted">
                        {" "}
                        vs {one(d.group)}
                        <span className="divergent__raters"> ({d.raters})</span>
                    </span>
                </span>
                <span
                    className={`divergent__gap mono ${gap > 0 ? "is-up" : "is-down"}`}
                >
                    {gap > 0 ? "+" : "−"}
                    {one(Math.abs(gap))}
                </span>
            </a>
        </li>
    );
};

export const Divergent = ({
    divergent,
    isMe,
}: {
    divergent: ApiProfile["divergent"];
    isMe: boolean;
}) => (
    <div className="divergent">
        {(
            [
                [isMe ? "J'ai plus aimé" : "A plus aimé", divergent.more],
                [isMe ? "J'ai moins aimé" : "A moins aimé", divergent.less],
            ] as const
        ).map(([title, list]) => (
            <div key={title}>
                <h3 className="chart__title">{title}</h3>
                {list.length === 0 ? (
                    <p className="mono muted">Rien de franchement à part.</p>
                ) : (
                    <ol className="divergent__list">
                        {list.map((d) => (
                            <Row key={d.film.tmdbId} d={d} />
                        ))}
                    </ol>
                )}
            </div>
        ))}
    </div>
);
