// Duels (docs/features/duels.md): two members drawn at random each pick a
// film, kept hidden, and write a tagline for it; everyone votes for a
// tagline without knowing whose it is, and the winner's film is watched.
// A cycle ends once everyone has been drawn; each duel is one match of it
// and one séance. With an odd number of members, the one left over gets a
// Spécial instead: they propose 3 films on a theme, and the most voted one
// is watched -- a match of the cycle with no number ("6.★"). Old duels
// are attached to their séance by hand on the site, by an admin.

// One duel as stored: the séance it led to (the winner's film) and its
// two sides. loserFilm is never sent to the site -- it's not always known,
// and stays a secret when it is.
//
// A Spécial uses the same row: winnerId is who proposed, winnerTagline
// the theme, otherFilms the two films not chosen (proposed in the open,
// so shown); no match number, no loser.
export interface DuelRow {
    readonly sessionId: string;
    readonly kind: "duel" | "special";
    readonly cycle: number;
    // null on a Spécial
    readonly match: number | null;
    readonly winnerId: string;
    // null on a Spécial
    readonly loserId: string | null;
    readonly winnerTagline: string;
    readonly loserTagline: string | null;
    // the votes, when counted
    readonly winnerVotes: number | null;
    readonly loserVotes: number | null;
    readonly loserFilm: string | null;
    readonly otherFilms: ReadonlyArray<string>;
}

// winnerId/winnerTagline (or loserId/loserTagline) are null when that
// participant has been hidden (left the server): the duel, votes, film,
// and the other side stay intact.
export type ApiDuel = Omit<
    DuelRow,
    "loserFilm" | "winnerId" | "winnerTagline"
> & {
    readonly winnerId: string | null;
    readonly winnerTagline: string | null;
};

export const publicDuel = ({ loserFilm: _, ...duel }: DuelRow): ApiDuel => duel;

const TAGLINE_MAX = 300;
const FILM_MAX = 200;
const SNOWFLAKE = /^\d{5,25}$/;

const text = (v: unknown, max: number) =>
    typeof v === "string" && v.trim() !== "" ? v.trim().slice(0, max) : null;
const count = (v: unknown, max: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max
        ? v
        : null;

// "7.3" (cycle 7, match 3), "6.★" for a Spécial.
export const duelTag = (d: Pick<ApiDuel, "cycle" | "match">) =>
    `${d.cycle}.${d.match ?? "★"}`;

// What the admin's form sends, checked; null when it doesn't hold.
export const parseDuel = (
    sessionId: string,
    body: Record<string, unknown>,
): DuelRow | null => {
    if (body.kind === "special") return parseSpecial(sessionId, body);
    const cycle = count(body.cycle, 999);
    const match = count(body.match, 999);
    const winnerTagline = text(body.winnerTagline, TAGLINE_MAX);
    const { winnerId, loserId } = body;
    if (
        cycle === null ||
        cycle < 1 ||
        match === null ||
        match < 1 ||
        typeof winnerId !== "string" ||
        typeof loserId !== "string" ||
        !SNOWFLAKE.test(winnerId) ||
        !SNOWFLAKE.test(loserId) ||
        winnerId === loserId ||
        winnerTagline === null
    )
        return null;
    // a score is both numbers or neither
    const winnerVotes = count(body.winnerVotes, 999);
    const loserVotes = count(body.loserVotes, 999);
    const scored = winnerVotes !== null && loserVotes !== null;
    return {
        sessionId,
        kind: "duel",
        cycle,
        match,
        winnerId,
        loserId,
        winnerTagline,
        loserTagline: text(body.loserTagline, TAGLINE_MAX),
        winnerVotes: scored ? winnerVotes : null,
        loserVotes: scored ? loserVotes : null,
        loserFilm: text(body.loserFilm, FILM_MAX),
        otherFilms: [],
    };
};

const parseSpecial = (
    sessionId: string,
    body: Record<string, unknown>,
): DuelRow | null => {
    const cycle = count(body.cycle, 999);
    const theme = text(body.winnerTagline, TAGLINE_MAX);
    const { winnerId } = body;
    if (
        cycle === null ||
        cycle < 1 ||
        typeof winnerId !== "string" ||
        !SNOWFLAKE.test(winnerId) ||
        theme === null
    )
        return null;
    return {
        sessionId,
        kind: "special",
        cycle,
        match: null,
        winnerId,
        loserId: null,
        winnerTagline: theme,
        loserTagline: null,
        winnerVotes: count(body.winnerVotes, 999),
        loserVotes: null,
        loserFilm: null,
        otherFilms: (Array.isArray(body.otherFilms) ? body.otherFilms : [])
            .map((f) => text(f, FILM_MAX))
            .filter((f): f is string => f !== null)
            .slice(0, 2),
    };
};

// The next match to attach, for the form: the last cycle's next number.
export const nextMatch = (
    duels: ReadonlyArray<Pick<ApiDuel, "cycle" | "match">>,
): { readonly cycle: number; readonly match: number } => {
    const cycle = Math.max(1, ...duels.map((d) => d.cycle));
    const match = Math.max(
        0,
        ...duels.filter((d) => d.cycle === cycle).map((d) => d.match ?? 0),
    );
    return { cycle, match: match + 1 };
};

// A cycle's matches in order, its Spéciaux last.
export const byMatch = (a: ApiDuel, b: ApiDuel) =>
    a.cycle - b.cycle || (a.match ?? 1e9) - (b.match ?? 1e9);

// A member's duels, for their profile: one medal per win, oldest first.
// A Spécial is no win (nobody to beat).
export const duelRecord = (duels: ReadonlyArray<ApiDuel>, personId: string) => {
    const real = duels.filter((d) => d.kind === "duel");
    const wins = real.filter((d) => d.winnerId === personId).sort(byMatch);
    const losses = real.filter((d) => d.loserId === personId).sort(byMatch);
    return { wins, losses };
};
