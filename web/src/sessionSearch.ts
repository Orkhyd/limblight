import { genreFr } from "./format";

const norm = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();

export const matchesSearch = (
    query: string,
    title: string,
    film: {
        readonly director: string | null;
        readonly genres: ReadonlyArray<string>;
    } | null,
): boolean => {
    const q = norm(query.trim());
    const genres = film?.genres ?? [];
    return [
        title,
        film?.director ?? "",
        ...genres,
        ...genres.map(genreFr),
    ].some((t) => norm(t).includes(q));
};
