import type { ApiArchive, ApiFilm, ApiReaction, ApiSession } from "./api";
import { href } from "./router";

export type Scope = "partagees" | "solo" | "toutes";

export const SCOPES: ReadonlyArray<readonly [Scope, string]> = [
    ["partagees", "Ensemble"],
    ["solo", "Mes solos"],
    ["toutes", "Tout"],
];

export const inScope = (session: ApiSession, scope: Scope) =>
    scope === "toutes" || session.shared === (scope === "partagees");

export interface RatingStats {
    readonly average: number;
    readonly count: number;
}

// Movie-level, across every session of the film -- the same aggregation
// getMovieRatingStats does for /session history.
export const ratingsByFilm = (
    reactions: ReadonlyArray<ApiReaction>,
): ReadonlyMap<number, RatingStats> => {
    const sums = new Map<number, { total: number; count: number }>();
    for (const r of reactions) {
        if (r.rating === null) continue;
        const entry = sums.get(r.tmdbId) ?? { total: 0, count: 0 };
        entry.total += r.rating;
        entry.count += 1;
        sums.set(r.tmdbId, entry);
    }
    return new Map(
        [...sums].map(([id, { total, count }]) => [
            id,
            { average: total / count, count },
        ]),
    );
};

// The avis behind ratings and stats: those on sessions the viewer sees.
// Someone's public solo avis is left out -- shown, but not a vote of the
// group's (the same line as before it could be shown at all).
export const countedReactions = (archive: ApiArchive) => {
    const visible = new Set(archive.sessions.map((s) => s.id));
    return archive.reactions.filter((r) => visible.has(r.sessionId));
};

// Where a comment's link goes: its session when the viewer can see it,
// else (someone's public solo avis) the film's own page.
export const linkForSession = (archive: ApiArchive, sessionId: string) => {
    if (archive.sessions.some((s) => s.id === sessionId))
        return href.session(sessionId);
    const tmdbId = archive.reactions.find(
        (r) => r.sessionId === sessionId,
    )?.tmdbId;
    return tmdbId === undefined ? href.sessions : href.film(tmdbId);
};

export const titleForSession = (archive: ApiArchive, sessionId: string) => {
    const session = archive.sessions.find((s) => s.id === sessionId);
    if (session) return session.title;
    const tmdbId = archive.reactions.find(
        (r) => r.sessionId === sessionId,
    )?.tmdbId;
    return archive.films[String(tmdbId)]?.title ?? "un flim";
};

// How many times someone saw a film, from what the viewer may see: the
// group sessions they were in, their solos listed "vu à part" on those,
// and (for the viewer) their own solos.
export const timesSeen = (
    archive: ApiArchive,
    tmdbId: number,
    personId: string,
): number => {
    const ids = new Set<string>();
    for (const s of archive.sessions) {
        if (s.tmdbId !== tmdbId) continue;
        if (s.viewerIds.includes(personId)) ids.add(s.id);
        for (const a of s.apart) {
            if (a.personId === personId) ids.add(a.sessionId);
        }
    }
    return ids.size;
};

// Each film's sagas, for the index rows.
export const sagasByFilm = (
    archive: ApiArchive,
): ReadonlyMap<number, ReadonlyArray<ApiArchive["sagas"][number]>> => {
    const map = new Map<number, Array<ApiArchive["sagas"][number]>>();
    for (const saga of archive.sagas) {
        for (const f of saga.films) {
            map.set(f.tmdbId, [...(map.get(f.tmdbId) ?? []), saga]);
        }
    }
    return map;
};

// A saga's own colour: a hue hashed from its id, so it stays put when
// other sagas come and go. Fixed lightness and chroma keep every hue
// equally readable on the dark page.
export const sagaHue = (id: string) => {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h % 360;
};

export const filmOf = (
    archive: ApiArchive,
    session: ApiSession,
): ApiFilm | null =>
    session.tmdbId === null
        ? null
        : (archive.films[String(session.tmdbId)] ?? null);

const countBy = <K>(items: Iterable<K>): Map<K, number> => {
    const counts = new Map<K, number>();
    for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
    return counts;
};

const topEntries = <K>(counts: Map<K, number>, limit: number) =>
    [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit);

const DAY_MS = 24 * 60 * 60 * 1000;

// Monday-start week index, used for the calendar heatmap's columns.
export const startOfWeek = (date: Date): Date => {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const offset = (d.getDay() + 6) % 7;
    return new Date(d.getTime() - offset * DAY_MS);
};

export const computeStats = (
    archive: ApiArchive,
    sessions: ReadonlyArray<ApiSession>,
) => {
    const films = sessions.map((s) => filmOf(archive, s));
    const minutes = films.reduce((sum, f) => sum + (f?.runtimeMinutes ?? 0), 0);
    const dates = sessions.map((s) => new Date(s.watchedAt));

    const byYear = countBy(dates.map((d) => d.getFullYear()));
    const years = [...byYear.keys()].sort((a, b) => a - b);

    const weekday = Array.from({ length: 7 }, () => 0);
    for (const d of dates)
        weekday[(d.getDay() + 6) % 7] =
            (weekday[(d.getDay() + 6) % 7] ?? 0) + 1;

    const decades = countBy(
        sessions.flatMap((s) => {
            const year = s.year ?? filmOf(archive, s)?.year ?? null;
            return year === null ? [] : [Math.floor(year / 10) * 10];
        }),
    );

    const genres = countBy(films.flatMap((f) => f?.genres ?? []));
    const directors = countBy(
        films.flatMap((f) => (f?.director ? [f.director] : [])),
    );
    const attendance = countBy(sessions.flatMap((s) => s.viewerIds));
    const weeks = countBy(dates.map((d) => startOfWeek(d).getTime()));

    // Longest run of consecutive weeks with at least one session.
    const weekKeys = [...weeks.keys()].sort((a, b) => a - b);
    let streak = 0;
    let run = 0;
    for (let i = 0; i < weekKeys.length; i++) {
        const prev = weekKeys[i - 1];
        const cur = weekKeys[i] as number;
        run =
            prev !== undefined && Math.round((cur - prev) / (7 * DAY_MS)) === 1
                ? run + 1
                : 1;
        streak = Math.max(streak, run);
    }

    const ratings = ratingsByFilm(countedReactions(archive));
    const topRated = [...ratings]
        .filter(([id]) => archive.films[String(id)])
        .sort((a, b) => b[1].average - a[1].average || b[1].count - a[1].count)
        .slice(0, 8);

    return {
        sessions: sessions.length,
        films: new Set(sessions.map((s) => s.tmdbId ?? s.title)).size,
        hours: Math.round(minutes / 60),
        people: attendance.size,
        first: dates.at(-1) ?? null,
        last: dates[0] ?? null,
        streak,
        years: years.map((y) => [y, byYear.get(y) ?? 0] as const),
        weekday,
        decades: [...decades].sort((a, b) => a[0] - b[0]),
        genres: topEntries(genres, 10),
        directors: topEntries(directors, 8).filter(([, n]) => n > 1),
        attendance: topEntries(attendance, 12),
        weeks,
        topRated,
    };
};

export type Stats = ReturnType<typeof computeStats>;
