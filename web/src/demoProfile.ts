// The demo's own profile (web/src/demo.ts): the one thing a visitor can
// change there. What the server does on POST /api/me/profile, done in the
// browser over the demo's data: the patch is turned into the profile's
// fields, kept in the visitor's localStorage and laid over the profile,
// their name, every time they're asked for. Pure; demo.ts reads and keeps.

import type {
    ApiPerson,
    ApiProfile,
    ApiProfileComment,
    ApiProfileCurrentShow,
    ApiProfileFilm,
    ApiShowCard,
    ApiTmdbPerson,
} from "../../src/web/apiTypes";

export interface ProfilePatch {
    readonly favorites?: ReadonlyArray<number>;
    readonly pinned?: string | null;
    readonly template?: string | null;
    readonly gender?: "m" | "f" | null;
    readonly draw?: number;
    readonly displayName?: string | null;
    readonly customSentence?: string | null;
    readonly idol?: number | null;
    readonly favoriteShows?: ReadonlyArray<number>;
    readonly currentShow?: number | null;
    readonly layout?: ApiProfile["layout"];
    readonly favoriteShowPosters?: ReadonlyArray<{
        readonly tmdbId: number;
        readonly url: string;
    }>;
    readonly favoritePosters?: ReadonlyArray<{
        readonly tmdbId: number;
        readonly url: string;
    }>;
}

// What a patch can pick from: everything the demo's data knows of.
export interface DemoCatalog {
    readonly films: ReadonlyMap<number, ApiProfileFilm>;
    readonly shows: ReadonlyMap<number, ApiShowCard>;
    readonly people: ReadonlyMap<number, ApiTmdbPerson>;
    // the visitor's séance of a film, for a favourite's link
    readonly sessionOf: (tmdbId: number) => string | null;
    readonly onSite: (tmdbId: number) => boolean;
    readonly progressOf: (tmdbId: number) => ApiProfileCurrentShow["progress"];
}

// The fields a patch changes, kept as they'd come back from the server.
export type ProfileOverlay = Partial<
    Pick<
        ApiProfile,
        | "customName"
        | "template"
        | "customSentence"
        | "gender"
        | "draw"
        | "layout"
        | "pinned"
        | "favorites"
        | "favoriteShows"
        | "currentShow"
        | "idol"
    >
> & { readonly name?: string };

const MAX_NAME = 32;
const MAX_SENTENCE = 280;
const MAX_FAVORITES = 5;

const posterOf = (
    posters: ProfilePatch["favoritePosters"],
    tmdbId: number,
): string | null =>
    posters?.find((p) => p.tmdbId === tmdbId && /^https?:\/\//.test(p.url))
        ?.url ?? null;

const withPosters = (
    films: ReadonlyArray<ApiProfileFilm>,
    posters: ProfilePatch["favoritePosters"],
): ReadonlyArray<ApiProfileFilm> =>
    films.map((film) => {
        const chosen = posterOf(posters, film.tmdbId);
        return chosen
            ? { ...film, posterUrl: chosen, chosenPoster: true }
            : film;
    });

// The overlay after one more save. Anything the catalog doesn't know is
// left out rather than shown half-made.
export const applyPatch = (
    current: ApiProfile,
    overlay: ProfileOverlay,
    patch: ProfilePatch,
    catalog: DemoCatalog,
    original: ApiPerson,
): ProfileOverlay => {
    let next: ProfileOverlay = { ...overlay };
    if (patch.displayName !== undefined) {
        const name = patch.displayName?.trim().slice(0, MAX_NAME) ?? "";
        next =
            name === "" || name === original.name
                ? { ...next, name: original.name, customName: false }
                : { ...next, name, customName: true };
    }
    if (patch.template !== undefined)
        next = { ...next, template: patch.template };
    if (patch.customSentence !== undefined)
        next = {
            ...next,
            customSentence:
                patch.customSentence?.slice(0, MAX_SENTENCE) ?? null,
        };
    if (patch.gender !== undefined) next = { ...next, gender: patch.gender };
    if (patch.draw !== undefined && Number.isFinite(patch.draw))
        next = { ...next, draw: patch.draw };
    if (patch.layout !== undefined) next = { ...next, layout: patch.layout };
    if (patch.pinned !== undefined) {
        const comments: ReadonlyArray<ApiProfileComment> =
            current.comments ?? [];
        next = {
            ...next,
            pinned:
                patch.pinned === null
                    ? null
                    : (comments.find((c) => c.sessionId === patch.pinned) ??
                      current.pinned),
        };
    }
    if (patch.favorites !== undefined || patch.favoritePosters !== undefined) {
        const films =
            patch.favorites === undefined
                ? current.favorites.map((f) => ({ ...f, chosenPoster: false }))
                : patch.favorites.slice(0, MAX_FAVORITES).flatMap((id) => {
                      const film = catalog.films.get(id);
                      return film
                          ? [
                                {
                                    tmdbId: film.tmdbId,
                                    title: film.title,
                                    year: film.year,
                                    posterUrl: film.posterUrl,
                                    chosenPoster: false,
                                    sessionId: catalog.sessionOf(id),
                                    onSite: catalog.onSite(id),
                                },
                            ]
                          : [];
                  });
        // a poster already chosen stays unless another is
        const kept = current.favorites.filter((f) => f.chosenPoster);
        next = {
            ...next,
            favorites: withPosters(
                withPosters(
                    films,
                    kept.flatMap((f) =>
                        f.posterUrl
                            ? [{ tmdbId: f.tmdbId, url: f.posterUrl }]
                            : [],
                    ),
                ),
                patch.favoritePosters,
            ),
        };
    }
    if (
        patch.favoriteShows !== undefined ||
        patch.favoriteShowPosters !== undefined
    ) {
        const shows =
            patch.favoriteShows === undefined
                ? current.favoriteShows
                : patch.favoriteShows.slice(0, MAX_FAVORITES).flatMap((id) => {
                      const show = catalog.shows.get(id);
                      return show
                          ? [
                                {
                                    tmdbId: show.tmdbId,
                                    title: show.title,
                                    year: show.year,
                                    posterUrl: show.posterUrl,
                                    chosenPoster: false,
                                },
                            ]
                          : [];
                  });
        next = {
            ...next,
            favoriteShows: withPosters(shows, patch.favoriteShowPosters),
        };
    }
    if (patch.currentShow !== undefined) {
        const card =
            patch.currentShow === null
                ? null
                : catalog.shows.get(patch.currentShow);
        next = {
            ...next,
            currentShow: card
                ? { card, progress: catalog.progressOf(card.tmdbId) }
                : null,
        };
    }
    if (patch.idol !== undefined) {
        next = {
            ...next,
            idol:
                patch.idol === null
                    ? null
                    : (catalog.people.get(patch.idol) ?? current.idol),
        };
    }
    return next;
};

// The profile as the visitor left it.
export const withOverlay = (
    profile: ApiProfile,
    overlay: ProfileOverlay,
): ApiProfile => {
    const { name, ...fields } = overlay;
    return {
        ...profile,
        ...fields,
        person:
            name === undefined ? profile.person : { ...profile.person, name },
    };
};

const fold = (text: string) =>
    text
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLocaleLowerCase("fr");

// The searches the profile's pickers make (films, shows, people), over
// what the demo has: a title or name holding every word typed.
export const searchCatalog = <A>(
    items: Iterable<A>,
    text: (item: A) => string,
    q: string,
    year: number | null = null,
    limit = 20,
): ReadonlyArray<A> => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    return [...items]
        .filter((item) => {
            const hay = fold(text(item));
            return (
                words.every((w) => hay.includes(w)) &&
                (year === null ||
                    (item as { readonly year?: number | null }).year === year)
            );
        })
        .sort((a, b) => {
            const exact = (item: A) =>
                fold(text(item)) === words.join(" ") ? 0 : 1;
            return exact(a) - exact(b);
        })
        .slice(0, limit);
};
