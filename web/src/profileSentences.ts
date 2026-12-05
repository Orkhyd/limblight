import { genreFr } from "./format";

// The description sentences a member picks from (docs/features/profiles.md).
// Holes are typed -- {genre}, {theme}, {director}, {decade}, {country} --
// and filled with that member's most characteristic value of the kind
// (the server ranks them). {genre#2} takes the second one; {de:genre}
// writes "de"/"d'" before it as French wants; {^genre} capitalises it
// (a hole opening the sentence). Every sentence is written so any value of
// the hole's kind reads right where it sits: no article to agree, no
// gender -- hence the colons and the "côté".
//
// The member's own gender is theirs to say (M, F, or neither: the inclusive
// writing): {g:masculin|féminin|inclusif} picks the word for it --
// "{g:Grandi|Grandie|Grandi·e}".
export const SENTENCES: ReadonlyArray<{
    readonly id: string;
    readonly text: string;
}> = [
    {
        id: "fan",
        text: "Fan {de:genre}, avec un faible pour {theme} et tout ce qu'a fait {director}.",
    },
    {
        id: "jure",
        text: "Ne jure que par {director}, les années {decade} et tout ce qui parle de {theme}.",
    },
    {
        id: "specialiste",
        text: "Spécialiste {de:genre} des années {decade}, option {theme}.",
    },
    {
        id: "jour-nuit",
        text: "{^genre} le jour, {genre#2} la nuit, {director} le week-end.",
    },
    {
        id: "plutot",
        text: "Plutôt {genre} que {genre#2}, et jamais sans {director}.",
    },
    {
        id: "grandi",
        text: "{g:Grandi|Grandie|Grandi·e} avec les années {decade}, {g:resté fidèle|restée fidèle|resté·e fidèle} à {director}.",
    },
    {
        id: "cherche",
        text: "Cherche toujours {theme}. Trouve souvent {director}.",
    },
    {
        id: "cinephile",
        text: "Cinéphile {de:genre}, {de:theme} et {de:director}.",
    },
    {
        id: "passeport",
        text: "Passeport cinéma tamponné : {country}, {country#2}, {country#3}.",
    },
    {
        id: "pied",
        text: "Un pied dans les années {decade}, l'autre dans {theme}, le cœur côté {country}.",
    },
    {
        id: "rassasie",
        text: "Jamais {g:rassasié|rassasiée|rassasié·e} {de:theme}, toujours {g:partant|partante|partant·e} pour {director}.",
    },
    {
        id: "amateur",
        text: "{g:Amateur éclairé|Amatrice éclairée|Amateur·ice éclairé·e} {de:genre}, {g:converti|convertie|converti·e} à {director}.",
    },
    {
        id: "programme",
        text: "{^theme}, {theme#2}, {theme#3} : voilà le programme.",
    },
];

export const DEFAULT_SENTENCE = "fan";

export const sentenceById = (id: string | null) =>
    SENTENCES.find((s) => s.id === id) ??
    (SENTENCES.find(
        (s) => s.id === DEFAULT_SENTENCE,
    ) as (typeof SENTENCES)[number]);

// "m", "f", or null: neither, the inclusive writing.
export type Gender = "m" | "f" | null;

const GENDERED = /\{g:([^|}]*)\|([^|}]*)\|([^|}]*)\}/g;

type Kind = "genre" | "theme" | "director" | "decade" | "country";

export interface Hole {
    readonly kind: Kind;
    // 1 for the most characteristic value, 2 for the next...
    readonly nth: number;
    readonly de: boolean;
    readonly capital: boolean;
}
export type Part = string | Hole;

const HOLE = /\{(\^)?(de:)?(genre|theme|director|decade|country)(?:#(\d))?\}/g;

export const parseSentence = (
    template: string,
    gender: Gender = null,
): ReadonlyArray<Part> => {
    const text = template.replace(GENDERED, (_, m, f, n) =>
        gender === "m" ? m : gender === "f" ? f : n,
    );
    const parts: Part[] = [];
    let last = 0;
    for (const m of text.matchAll(HOLE)) {
        const at = m.index ?? 0;
        if (at > last) parts.push(text.slice(last, at));
        parts.push({
            capital: m[1] === "^",
            de: m[2] === "de:",
            kind: m[3] as Kind,
            nth: m[4] ? Number(m[4]) : 1,
        });
        last = at + m[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
};

// TMDB's keywords exist only in English: the commonest ones read in
// French, the rest stay as they are (in quotes either way).
const THEMES: Readonly<Record<string, string>> = {
    "time travel": "voyage dans le temps",
    "time loop": "boucle temporelle",
    heist: "casse",
    revenge: "vengeance",
    dystopia: "dystopie",
    "serial killer": "tueur en série",
    zombie: "zombies",
    vampire: "vampires",
    alien: "extraterrestres",
    "alien invasion": "invasion extraterrestre",
    space: "espace",
    "outer space": "espace",
    robot: "robots",
    "artificial intelligence (a.i.)": "intelligence artificielle",
    "artificial intelligence": "intelligence artificielle",
    friendship: "amitié",
    love: "amour",
    romance: "romance",
    "coming of age": "passage à l'âge adulte",
    "high school": "lycée",
    "world war ii": "Seconde Guerre mondiale",
    "world war i": "Première Guerre mondiale",
    "post-apocalyptic future": "post-apocalypse",
    murder: "meurtre",
    detective: "enquête",
    police: "police",
    prison: "prison",
    survival: "survie",
    monster: "monstres",
    ghost: "fantômes",
    "haunted house": "maison hantée",
    supernatural: "surnaturel",
    magic: "magie",
    superhero: "super-héros",
    family: "famille",
    "father son relationship": "père et fils",
    "mother daughter relationship": "mère et fille",
    "father daughter relationship": "père et fille",
    musical: "comédie musicale",
    biography: "biopic",
    "based on true story": "histoire vraie",
    satire: "satire",
    "black comedy": "humour noir",
    "dark comedy": "humour noir",
    parody: "parodie",
    conspiracy: "complot",
    spy: "espionnage",
    "martial arts": "arts martiaux",
    samurai: "samouraïs",
    "small town": "petite ville",
    "new york city": "New York",
    "paris, france": "Paris",
    "tokyo, japan": "Tokyo",
    "london, england": "Londres",
    dinosaur: "dinosaures",
    shark: "requins",
    "found footage": "found footage",
    nightmare: "cauchemars",
    dream: "rêves",
    drugs: "drogue",
    gangster: "gangsters",
    mafia: "mafia",
    kidnapping: "enlèvement",
    "parallel world": "mondes parallèles",
    "virtual reality": "réalité virtuelle",
    cyberpunk: "cyberpunk",
    christmas: "Noël",
    sports: "sport",
    boxing: "boxe",
    music: "musique",
    dance: "danse",
    "cult film": "film culte",
    surrealism: "surréalisme",
    "psychological thriller": "thriller psychologique",
    "mental illness": "folie",
    loneliness: "solitude",
    grief: "deuil",
    death: "mort",
    war: "guerre",
    cannibal: "cannibales",
    witch: "sorcières",
    demon: "démons",
    possession: "possession",
    exorcism: "exorcisme",
    slasher: "slasher",
    "body horror": "body horror",
    "road trip": "road trip",
    "road movie": "road movie",
    western: "western",
    "film noir": "film noir",
    "neo-noir": "néo-noir",
    "giant monster": "monstres géants",
    kaiju: "kaijū",
    "mad scientist": "savant fou",
    "time machine": "machine à remonter le temps",
    "end of the world": "fin du monde",
    "nuclear war": "guerre nucléaire",
    pandemic: "pandémie",
    "evil corporation": "multinationale maléfique",
    "fish out of water": "poisson hors de l'eau",
    "buddy cop": "duo de flics",
    "teenage girl": "adolescentes",
    teenager: "adolescents",
    "twist ending": "twist final",
};

const countryNames = (() => {
    try {
        return new Intl.DisplayNames(["fr"], { type: "region" });
    } catch {
        return null;
    }
})();

const capitalise = (s: string) =>
    s.startsWith("« ")
        ? `« ${s.charAt(2).toUpperCase()}${s.slice(3)}`
        : `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

// "de" then the value, as French has it: "d'" before a vowel or a mute h,
// never before the quotes of a theme.
const withDe = (s: string) =>
    /^[aeiouyàâäéèêëîïôöûüœh]/i.test(s) ? `d'${s}` : `de ${s}`;

// The words a value is written in, at a hole -- null when the member has
// no such value (yet).
export const holeText = (
    hole: Hole,
    traits: Readonly<Record<string, ReadonlyArray<string>>>,
): string | null => {
    const value = traits[hole.kind]?.[hole.nth - 1];
    if (value === undefined) return null;
    let text: string;
    switch (hole.kind) {
        case "genre":
            text = genreFr(value).toLowerCase();
            break;
        case "theme":
            text = `« ${THEMES[value] ?? value} »`;
            break;
        case "director":
            text = value;
            break;
        case "decade":
            text = Number(value) >= 2000 ? value : value.slice(2);
            break;
        case "country":
            text = countryNames?.of(value) ?? value;
            break;
    }
    if (hole.capital) text = capitalise(text);
    return hole.de ? withDe(text) : text;
};

// "Piocher d'autres tags": the server sends a pool of values per kind,
// best first; a draw reorders each pool, so the holes take others. Draw 0
// is the pool as it is -- the best ones. Otherwise seeded (the seed is
// stored, so everyone reads the same sentence), and still leaning towards
// the best: a value's chance falls off with its rank.
const mulberry32 = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const drawTraits = (
    traits: Readonly<Record<string, ReadonlyArray<string>>>,
    draw: number,
): Readonly<Record<string, ReadonlyArray<string>>> => {
    if (draw === 0) return traits;
    return Object.fromEntries(
        Object.entries(traits).map(([kind, pool], k) => {
            const random = mulberry32(draw * 31 + k);
            const left = pool.map((v, rank) => ({
                v,
                weight: 1 / Math.sqrt(rank + 1),
            }));
            const out: string[] = [];
            while (left.length > 0) {
                const total = left.reduce((n, x) => n + x.weight, 0);
                let at = random() * total;
                let i = 0;
                while (i < left.length - 1 && at >= (left[i]?.weight ?? 0)) {
                    at -= left[i]?.weight ?? 0;
                    i++;
                }
                out.push((left.splice(i, 1)[0] as { v: string }).v);
            }
            return [kind, out];
        }),
    );
};

// A new draw's seed, never 0 (that's "the best ones").
export const newDraw = () => 1 + Math.floor(Math.random() * 2 ** 30);

// ---- A sentence of one's own -------------------------------------------
// Written by the member, holes and gendered words in braces; typing "{"
// offers what can go there (suggestHoles), each shown filled with their
// own traits. The server checks every brace is one of these.

export const CUSTOM_SENTENCE = "custom";

// The sentence a profile shows: its own when it chose one.
export const profileSentenceText = (profile: {
    readonly template: string | null;
    readonly customSentence: string | null;
}) =>
    profile.template === CUSTOM_SENTENCE && profile.customSentence
        ? profile.customSentence
        : sentenceById(profile.template).text;

const KIND_LABELS: Readonly<Record<Kind, string>> = {
    genre: "Genre",
    theme: "Thème",
    director: "Réalisation",
    decade: "Décennie",
    country: "Pays",
};

export interface HoleSuggestion {
    // What gets inserted, braces included.
    readonly token: string;
    readonly label: string;
    // The token filled with these traits (null: nothing to fill it yet).
    readonly preview: string | null;
}

const fold = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();

// What can follow a "{" the member just typed, `query` being what they
// typed after it. Matches the token itself ("de:ge") or its label
// ("réal").
export const suggestHoles = (
    query: string,
    traits: Readonly<Record<string, ReadonlyArray<string>>>,
    gender: Gender,
): ReadonlyArray<HoleSuggestion> => {
    const all: HoleSuggestion[] = [];
    for (const kind of Object.keys(KIND_LABELS) as Kind[]) {
        const label = KIND_LABELS[kind];
        const variants: ReadonlyArray<[string, string]> = [
            [`{${kind}}`, `${label} n°1`],
            [`{${kind}#2}`, `${label} n°2`],
            [`{${kind}#3}`, `${label} n°3`],
            [`{de:${kind}}`, `${label}, avec « de »`],
            [`{^${kind}}`, `${label}, en début de phrase`],
        ];
        for (const [token, l] of variants) {
            const hole = parseSentence(token)[0] as Hole;
            all.push({ token, label: l, preview: holeText(hole, traits) });
        }
    }
    const gendered = "{g:masculin|féminin|inclusif}";
    all.push({
        token: gendered,
        label: "Mot accordé (M | F | NG)",
        preview: parseSentence(gendered, gender)[0] as string,
    });
    const q = fold(query);
    return q === ""
        ? all
        : all.filter(
              (s) =>
                  fold(s.token.slice(1)).startsWith(q) ||
                  fold(s.token.slice(1))
                      .replace(/^[\^]|^de:/, "")
                      .startsWith(q) ||
                  fold(s.label).includes(q),
          );
};

// The "{..." being typed at the caret, if any: where it starts and what
// follows the brace (no closing brace or line break in between).
export const openBraceAt = (
    text: string,
    caret: number,
): { readonly start: number; readonly query: string } | null => {
    const before = text.slice(0, caret);
    const start = before.lastIndexOf("{");
    if (start === -1) return null;
    const query = before.slice(start + 1);
    return /[}\n]/.test(query) || query.length > 30 ? null : { start, query };
};

// Same rule as the server (src/web/profile.ts validCustomSentence).
const KNOWN_BRACES =
    /\{\^?(?:de:)?(?:genre|theme|director|decade|country)(?:#[1-9])?\}|\{g:[^|{}]*\|[^|{}]*\|[^|{}]*\}/g;
export const CUSTOM_SENTENCE_MAX = 200;
export const unknownBraces = (text: string) =>
    /[{}]/.test(text.replace(KNOWN_BRACES, ""));
