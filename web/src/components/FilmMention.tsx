import { useContext, useEffect, useState } from "react";
import { type MentionedFilm, resolveMentionedFilm } from "../api";
import { ArchiveContext, latestSessionOf } from "../archiveContext";
import { href } from "../router";

// A flim named in a member's text: its title as written, linked once the
// server has found which one it is -- to its most recent séance the
// viewer can see, else to the flim's page. While it looks,
// and if it finds nothing, the title shows as plain text.
//
// Inside a link already (a card on the home page, the Fil, the inbox), a
// link can't nest: the title is only marked.
export const FilmMention = ({
    title,
    year,
    inLink,
}: {
    title: string;
    year: number | null;
    inLink: boolean;
}) => {
    const archive = useContext(ArchiveContext);
    const [film, setFilm] = useState<MentionedFilm | null>(null);
    useEffect(() => {
        let alive = true;
        resolveMentionedFilm(title, year).then((f) => alive && setFilm(f));
        return () => {
            alive = false;
        };
    }, [title, year]);

    const label = film
        ? `${film.title}${film.year !== null ? ` (${film.year})` : ""}`
        : undefined;
    if (film === null) return <span className="mention">{title}</span>;
    if (inLink)
        return (
            <span className="mention mention--found" title={label}>
                {title}
            </span>
        );
    return (
        <a
            className="mention mention--found"
            href={(() => {
                const session = latestSessionOf(archive, film.tmdbId);
                return session
                    ? href.session(session.id)
                    : href.film(film.tmdbId);
            })()}
            title={label}
        >
            {title}
        </a>
    );
};
