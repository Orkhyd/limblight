// The second word of "Sa note en un mot" (docs/features/profiles.md): a
// role, from the micro-genre someone watches and likes most -- next to how
// they rate (the adjective, ratingStyle.ts): "Disciple de Jasonx impitoyable".
// A member gets the one where they stand out most from the group, among
// those they clear the bar of.
// Pure: the server gathers the habits.

export interface HabitFilm {
    readonly tmdbId: number;
    // null: seen with no date (undatedSeen)
    readonly watchedAt: Date | null;
    readonly shared: boolean;
    // a real start time (a live recording), not just a day
    readonly timed: boolean;
}

export interface FilmFacts {
    readonly genres: ReadonlyArray<string>;
    readonly year: number | null;
    readonly releaseDate: Date | null;
    readonly countries: ReadonlyArray<string>;
    readonly language: string | null;
    readonly runtimeMinutes: number | null;
    readonly director: string | null;
    // TMDB keywords (for the niches of horror)
    readonly keywords: ReadonlyArray<string>;
}

export interface Habits {
    readonly id: string;
    readonly films: ReadonlyArray<HabitFilm>;
    readonly episodes: ReadonlyArray<Date>;
    readonly showsStarted: number;
    readonly showsFinished: number;
    readonly ratings: number;
    // their rating of each film (rewatches averaged): what they liked
    readonly marks: ReadonlyMap<number, number>;
    readonly comments: number;
    readonly requests: number;
    readonly checks: number;
}

export interface GroupFacts {
    readonly films: ReadonlyMap<number, FilmFacts>;
    // the Ensemble's séances, all told
    readonly ensembleSessions: number;
    // sagas, as their films' ids
    readonly sagas: ReadonlyArray<ReadonlyArray<number>>;
    // who saw each film (anyone in the group)
    readonly seenBy: ReadonlyMap<number, ReadonlySet<string>>;
}

export type Gendered = readonly [m: string, f: string, n: string];

export interface ViewerRole {
    readonly key: string;
    readonly word: Gendered;
    readonly why: string;
}

// Below this many films, too early to say.
export const MIN_FILMS_FOR_ROLE = 20;

const pct = (x: number) => `${Math.round(x * 100)} %`;
const same = (w: string): Gendered => [w, w, w];

interface Measure {
    // null: doesn't apply (not enough to tell)
    readonly value: number | null;
    // what can stand in the word (a decade, a weekday, a director)
    readonly detail?: string;
    // the plain figure, when value is weighed (a share, by the ratings)
    readonly raw?: number;
    // how much better than their own average they rate it, in points
    readonly lift?: number;
}

interface Role {
    readonly key: string;
    // the bar to clear
    readonly min: number;
    readonly measure: (h: Habits, g: GroupFacts) => Measure;
    readonly word: (detail: string | undefined) => Gendered;
    // `value` is the plain figure (Measure.raw when there is one)
    readonly why: (value: number, detail: string | undefined) => string;
}

// ---- measures --------------------------------------------------------
const factsOf = (h: Habits, g: GroupFacts) =>
    h.films.flatMap((f) => {
        const facts = g.films.get(f.tmdbId);
        return facts ? [{ film: f, facts }] : [];
    });

// A kind of film's share of theirs, weighed by how they rate it: watched
// a lot and rated above their own average counts for more, watched a lot
// but rated below it for less (from x0.4 to x2.5, a point and a half
// of difference doubling it). The detail says how they rate it, when they do.
const share = (
    h: Habits,
    g: GroupFacts,
    test: (f: FilmFacts) => boolean,
    minFilms = 1,
): Measure => {
    const seen = new Map<number, FilmFacts>();
    for (const { film, facts } of factsOf(h, g)) seen.set(film.tmdbId, facts);
    if (seen.size < MIN_FILMS_FOR_ROLE) return { value: null };
    const of = [...seen].filter(([, f]) => test(f)).map(([id]) => id);
    if (of.length < minFilms) return { value: 0 };
    const all = [...h.marks.values()];
    const marked = of.flatMap((id) => {
        const m = h.marks.get(id);
        return m === undefined ? [] : [m];
    });
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const raw = of.length / seen.size;
    if (marked.length < 3 || all.length < 10) return { value: raw, raw };
    const theirs = mean(marked);
    const overall = mean(all);
    // a kind of film they don't rate clearly above their own average
    // (0.3 point) doesn't say what they like
    if (theirs < overall + 0.3) return { value: 0 };
    const factor = Math.min(2.5, Math.max(0.4, 1 + (theirs - overall) / 1.5));
    const fr = (x: number) =>
        x.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
    return {
        value: raw * factor,
        raw,
        lift: theirs - overall,
        detail: `notés ${fr(theirs)} en moyenne, contre ${fr(overall)} en général`,
    };
};

// the reason, with how they rate that kind of film when known
const rated = (text: string, detail: string | undefined) =>
    detail ? `${text} (${detail}).` : `${text}.`;

// Micro-genres -- the user's call (2026-10-29): only these, no broad
// genre ("Horror freak" said too little). Each is a set of TMDB keywords
// (chosen from the ones the library's films actually carry), on films of
// the given genres when it says (any genre otherwise).
const HORROR = ["Horror"];
const NICHES: ReadonlyArray<{
    readonly key: string;
    readonly keywords: ReadonlyArray<string>;
    readonly word: Gendered;
    // for the reason: "Slashers : 13 % de ses films"
    readonly what: string;
    // only films of these genres (any genre when left out)
    readonly genres?: ReadonlyArray<string>;
}> = [
    {
        key: "slasher",
        genres: HORROR,
        keywords: ["slasher", "serial killer", "masked killer"],
        word: same("Disciple de Jasonx"),
        what: "Slashers",
    },
    {
        key: "ghosts",
        genres: HORROR,
        keywords: [
            "ghost",
            "haunted house",
            "possession",
            "demonic possession",
            "exorcism",
            "demon",
            "haunting",
            "poltergeist",
        ],
        word: [
            "Chasseur de fantômes",
            "Chasseuse de fantômes",
            "Chasseur·se de fantômes",
        ],
        what: "Fantômes et possessions",
    },
    {
        key: "gore",
        genres: HORROR,
        keywords: ["gore", "body horror", "splatter", "torture"],
        word: same("Gore-hound"),
        what: "Gore",
    },
    {
        key: "zombies",
        genres: HORROR,
        keywords: ["zombie", "zombie apocalypse", "infection", "undead"],
        word: same("Zombiphile"),
        what: "Zombies",
    },
    {
        key: "found-footage",
        genres: HORROR,
        keywords: ["found footage", "mockumentary"],
        word: ["Found-footageux", "Found-footageuse", "Found-footageux·se"],
        what: "Found footage",
    },
    {
        key: "folk",
        genres: HORROR,
        keywords: [
            "folk horror",
            "cult",
            "pagan",
            "ritual",
            "witch",
            "witchcraft",
        ],
        word: [
            "Païen du folk horror",
            "Païenne du folk horror",
            "Païen·ne du folk horror",
        ],
        what: "Folk horror, sectes et sorcières",
    },
    {
        key: "creatures",
        genres: HORROR,
        keywords: [
            "monster",
            "creature",
            "giant monster",
            "kaiju",
            "alien",
            "creature feature",
        ],
        word: same("Monster lover"),
        what: "Monstres et créatures",
    },
    {
        key: "psychological",
        keywords: [
            "psychological horror",
            "psychological thriller",
            "paranoia",
            "madness",
        ],
        genres: ["Horror", "Thriller"],
        word: [
            "Amateur de frissons psychologiques",
            "Amatrice de frissons psychologiques",
            "Amateur·ice de frissons psychologiques",
        ],
        what: "Horreur et thrillers psychologiques",
    },
    {
        key: "giallo",
        keywords: ["giallo"],
        word: same("Giallophile"),
        what: "Gialli",
    },
    // ---- science fiction
    {
        key: "kaiju",
        keywords: ["kaiju", "giant monster", "godzilla", "tokusatsu"],
        word: same("Kaijuphile"),
        what: "Kaijus et monstres géants",
    },
    {
        key: "space",
        keywords: [
            "space",
            "outer space",
            "space opera",
            "space travel",
            "spacecraft",
        ],
        word: [
            "Cadet de l'espace",
            "Cadette de l'espace",
            "Cadet·te de l'espace",
        ],
        what: "Espace",
    },
    {
        key: "collapse",
        keywords: [
            "dystopia",
            "post-apocalyptic future",
            "end of the world",
            "cyberpunk",
            "apocalypse",
        ],
        word: same("Collapsologue"),
        what: "Dystopies et fins du monde",
    },
    {
        key: "time-travel",
        keywords: ["time travel", "time loop", "time machine"],
        word: [
            "Voyageur temporel",
            "Voyageuse temporelle",
            "Voyageur·se temporel·le",
        ],
        what: "Voyages dans le temps",
    },
    {
        key: "robots",
        keywords: [
            "robot",
            "android",
            "artificial intelligence (a.i.)",
            "cyborg",
        ],
        word: same("Technophile"),
        what: "Robots et IA",
    },
    // ---- action, crime, thriller
    {
        key: "capes",
        keywords: [
            "superhero",
            "marvel cinematic universe (mcu)",
            "dc extended universe (dceu)",
        ],
        word: same("Cape addict"),
        what: "Super-héros",
    },
    {
        key: "spies",
        keywords: [
            "spy",
            "james bond",
            "secret agent",
            "espionage",
            "british secret service",
        ],
        word: ["Agent secret", "Agente secrète", "Agent·e secret·e"],
        what: "Espionnage",
    },
    {
        key: "martial-arts",
        keywords: ["martial arts", "kung fu", "samurai", "jidaigeki", "wuxia"],
        word: same("Ceinture noire"),
        what: "Arts martiaux et sabres",
    },
    {
        key: "revenge",
        keywords: ["revenge", "vigilante", "assassin", "hitman"],
        word: ["Justicier", "Justicière", "Justicier·ère"],
        what: "Vengeance et tueurs à gages",
    },
    {
        key: "whodunit",
        keywords: [
            "whodunit",
            "murder mystery",
            "detective",
            "private detective",
            "investigation",
        ],
        word: same("Détective du dimanche"),
        what: "Enquêtes",
    },
    {
        key: "noir",
        keywords: ["neo-noir", "film noir"],
        word: same("Privé sans le sou"),
        what: "Films noirs",
    },
    {
        key: "mob",
        keywords: ["gangster", "organized crime", "mafia", "mobster"],
        word: ["Parrain", "Marraine", "Parrain·e"],
        what: "Gangsters et mafia",
    },
    {
        key: "profiler",
        keywords: ["serial killer", "psychopath"],
        genres: ["Thriller", "Crime"],
        word: ["Profileur", "Profileuse", "Profileur·se"],
        what: "Tueurs en série",
    },
    // ---- comedy
    {
        key: "dark-comedy",
        keywords: ["dark comedy", "black comedy", "satire", "satirical"],
        word: same("Pince-sans-rire"),
        what: "Humour noir et satire",
    },
    {
        key: "absurd",
        keywords: ["parody", "spoof", "mockumentary", "absurd", "surrealism"],
        word: same("Dadaïste"),
        what: "Absurde, parodie et surréalisme",
    },
    {
        key: "stand-up",
        keywords: ["stand-up comedy"],
        word: same("Fan de stand-up"),
        what: "Stand-up",
    },
    // ---- animation
    {
        key: "pixar",
        keywords: ["pixar", "3d animation"],
        word: same("Pixarophile"),
        what: "Animation 3D à la Pixar",
    },
    {
        key: "anime",
        keywords: ["anime", "based on manga"],
        word: same("Weeb"),
        what: "Anime",
    },
    {
        key: "stop-motion",
        keywords: ["stop motion", "claymation"],
        word: same("Stop-motionophile"),
        what: "Stop motion",
    },
    // ---- the rest
    {
        key: "romcom",
        keywords: ["romcom", "romance", "love", "wedding", "romantic comedy"],
        word: same("Fleur bleue"),
        what: "Romance",
    },
    {
        key: "vampires",
        keywords: ["vampire", "werewolf", "vampire human love"],
        word: same("Vampirophile"),
        what: "Vampires et loups-garous",
    },
    {
        key: "true-story",
        keywords: ["based on true story", "biography", "biographical"],
        word: same("Accro aux histoires vraies"),
        what: "Histoires vraies",
    },
    {
        key: "teen",
        keywords: ["coming of age", "high school", "teen movie"],
        word: same("Éternel ado"),
        what: "Ados et passage à l'âge adulte",
    },
    {
        key: "high-fantasy",
        keywords: [
            "high fantasy",
            "sword and sorcery",
            "wizard",
            "dragon",
            "elves",
            "hobbit",
        ],
        word: same("Elfe de service"),
        what: "Fantasy, dragons et sorciers",
    },
    {
        key: "western",
        keywords: [
            "western",
            "neo-western",
            "spaghetti western",
            "old west",
            "sheriff",
            "outlaw",
        ],
        word: ["Cow-boy", "Cow-girl", "Cow-boy·girl"],
        what: "Westerns",
    },
    {
        key: "history",
        keywords: [
            "world war ii",
            "world war i",
            "period drama",
            "historical drama",
            "costume drama",
        ],
        word: ["Historien", "Historienne", "Historien·ne"],
        what: "Histoire et guerre",
    },
    {
        key: "musical",
        keywords: ["musical", "musician", "jazz", "hip-hop"],
        word: ["Mélomane", "Mélomane", "Mélomane"],
        what: "Musique et comédies musicales",
    },
    {
        key: "making-of",
        keywords: [
            "making of",
            "behind the scenes",
            "cinema history",
            "filmmaking",
            "cinema on cinema",
        ],
        word: same("Rat de making-of"),
        what: "Le cinéma sur lui-même",
    },
];
const NICHE_MIN = 0.04;
const NICHE_MIN_FILMS = 5;

const nicheRoles: ReadonlyArray<Role> = [
    ...NICHES.map(
        (n): Role => ({
            key: n.key,
            min: NICHE_MIN,
            measure: (h, g) =>
                share(
                    h,
                    g,
                    (f) =>
                        (n.genres === undefined ||
                            f.genres.some((x) => n.genres?.includes(x))) &&
                        f.keywords.some((k) => n.keywords.includes(k)),
                    NICHE_MIN_FILMS,
                ),
            word: () => n.word,
            why: (v, d) => rated(`${n.what} : ${pct(v)} de ses films`, d),
        }),
    ),
];

// Only micro-genres (the user's call, 2026-10-29): habits like binge-
// watching or commenting were tried and dropped (they said less about
// someone than what they watch and like).
const ALL_ROLES: ReadonlyArray<Role> = nicheRoles;

export const ROLE_KEYS = ALL_ROLES.map((r) => r.key);

// Between "what they watch more than the group" and "what they like
// most": each point a micro-genre is rated above one's own average adds
// this much to its score (the user's call, 2026-10-30: halfway).
const LIFT_WEIGHT = 1.5;

// Every eligible (member, role) pair, scored: how far above the group's
// average the member stands on that role (in the group's spread), plus
// how far past its bar.
const candidates = (everyone: ReadonlyArray<Habits>, group: GroupFacts) => {
    const out: Array<{ id: string; role: Role; m: Measure; score: number }> =
        [];
    for (const role of ALL_ROLES) {
        const measured = everyone
            .filter((h) => h.films.length >= MIN_FILMS_FOR_ROLE)
            .map((h) => ({ h, m: role.measure(h, group) }));
        const values = measured.flatMap(({ m }) =>
            m.value === null ? [] : [m.value],
        );
        if (values.length === 0) continue;
        const mean = values.reduce((a, b) => a + b, 0) / values.length;
        const sd = Math.sqrt(
            values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length,
        );
        for (const { h, m } of measured) {
            if (m.value === null || m.value < role.min) continue;
            // the spread, but never so small that a hair above the mean
            // wins; and how far past its bar
            const score =
                (m.value - mean) / Math.max(sd, Math.abs(mean) * 0.1, 1e-6) +
                0.5 * (m.value / role.min - 1) +
                LIFT_WEIGHT * (m.lift ?? 0);
            out.push({ id: h.id, role, m, score });
        }
    }
    return out;
};

// One member's eligible roles, best first, with their scores -- to look
// into why someone got what they got.
export const roleCandidates = (
    id: string,
    everyone: ReadonlyArray<Habits>,
    group: GroupFacts,
) =>
    candidates(everyone, group)
        .filter((c) => c.id === id)
        .sort((a, b) => b.score - a.score)
        .map((c) => ({
            key: c.role.key,
            score: Math.round(c.score * 100) / 100,
            value: c.m.value,
            why: c.role.why(c.m.raw ?? (c.m.value as number), c.m.detail),
        }));

// Everyone's role at once, no role given twice (the user's call,
// 2026-10-29): the strongest pairs first -- a role goes to whoever stands
// out most on it, and the others take their next best. Someone whose
// every role went to others gets none.
export const viewerRoles = (
    everyone: ReadonlyArray<Habits>,
    group: GroupFacts,
): ReadonlyMap<string, ViewerRole> => {
    const taken = new Set<string>();
    const roles = new Map<string, ViewerRole>();
    for (const c of candidates(everyone, group).sort(
        (a, b) => b.score - a.score,
    )) {
        if (roles.has(c.id) || taken.has(c.role.key)) continue;
        taken.add(c.role.key);
        roles.set(c.id, {
            key: c.role.key,
            word: c.role.word(c.m.detail),
            why: c.role.why(c.m.raw ?? (c.m.value as number), c.m.detail),
        });
    }
    return roles;
};

// One member's role, among everyone's.
export const viewerRole = (
    id: string,
    everyone: ReadonlyArray<Habits>,
    group: GroupFacts,
): ViewerRole | null => viewerRoles(everyone, group).get(id) ?? null;
