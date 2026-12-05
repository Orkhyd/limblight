import { href } from "../router";

// Where a film on a profile leads: its séance (theirs the viewer can see,
// else the viewer's own), else TMDB in a new tab -- never the film's own
// page, empty when no séance of it is the viewer's to see. A custom flim
// with no séance leads nowhere.
export const filmLink = ({
    sessionId,
    film,
}: {
    readonly sessionId?: string | null;
    readonly film: { readonly tmdbId: number };
}) =>
    sessionId
        ? { href: href.session(sessionId) }
        : film.tmdbId > 0
          ? {
                href: `https://www.themoviedb.org/movie/${film.tmdbId}`,
                target: "_blank",
                rel: "noopener noreferrer",
            }
          : {};
