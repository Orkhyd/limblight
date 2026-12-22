import {
    type CSSProperties,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { hexToRgb } from "../../../src/web/hotteBox";
import {
    ALREADY_IN_HOTTE,
    type ApiArchive,
    type ApiEventFilm,
    type ApiFilm,
    type ApiPerson,
    addHotteFilm,
    type FilmCandidate,
    removeHotteFilm,
    searchFilms,
    setHotteFilmBox,
    useEventHotte,
} from "../api";
import { Avatar } from "../components/ui";
import { href } from "../router";
import { useFilmTombMap } from "./dvdTomb/posterColor";
import { SeenSeal, SeenSheet, type SeenSheetData } from "./dvdTomb/SeenMarks";
import {
    type BoxControls,
    TombDvdCase,
    TombFrontCover,
    tombStyleVars,
} from "./dvdTomb/TombDvdCase";
import { TOMB_BY_INDEX, TOMB_CATALOG } from "./dvdTomb/tombCatalog";
import type { PosterColorInfo, TombDesign, TombMatch } from "./dvdTomb/types";
import {
    SNOW_FILL,
    SNOW_FLAKES,
    SNOW_FRAME1_SCALE,
    SNOW_OPACITY,
} from "./eventSnow";
import { pickHotteIndex, shuffleBeats } from "./hottePick";
import { hotteSeenByTmdb, seenDay } from "./hotteSeen";
import "./Event.css";

// Written by scripts/publish-event-media.sh; frames live in a folder named
// after the render (version), so they can be cached forever.
interface HotteManifest {
    readonly version: string;
    readonly frameCount: number;
    readonly width: number;
    readonly height: number;
    readonly fps: number;
    readonly format: string;
    readonly pattern: string;
    readonly mobileVideo?: string;
    readonly mobileVideoOut?: string;
    readonly mobilePoster?: string;
    readonly mobileInside?: string;
    readonly mobileWidth?: number;
    readonly mobileHeight?: number;
    readonly mobileCropX0?: number;
}

const EVENT_BASE_URL = "/events/hotte";
const MANIFEST_URL = `${EVENT_BASE_URL}/manifest.json`;

const formatAssetUrl = (manifest: HotteManifest, filename: string) =>
    `${EVENT_BASE_URL}/${manifest.version}/${filename}`;

const formatFrameUrl = (manifest: HotteManifest, index1: number) => {
    const padded = String(index1).padStart(4, "0");
    return formatAssetUrl(manifest, manifest.pattern.replace("%04d", padded));
};

// Curated studio DVD spine palettes (main tone, darker bevel tone)
const SPINE_PALETTES: ReadonlyArray<readonly [string, string]> = [
    ["#7b2229", "#461116"], // deep festive crimson
    ["#23593a", "#133321"], // emerald witch green
    ["#273b66", "#16213b"], // midnight sleigh blue
    ["#6e4c1e", "#3d290f"], // burnished gold-amber
    ["#4f295e", "#2d1636"], // velvet plum
    ["#1f535c", "#113036"], // winter teal
    ["#5e2c3f", "#361824"], // mulled wine
    ["#353c4a", "#1d222b"], // classic slate
    ["#6b3822", "#3d1e12"], // warm chestnut
];

const hashKey = (str: string): number => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
};

const spineStyleFor = (film: ApiEventFilm): CSSProperties => {
    const h = hashKey(`${film.key}:${film.title}`);
    const [bg, dark] = SPINE_PALETTES[h % SPINE_PALETTES.length] ?? [
        "#2e3859",
        "#1b2136",
    ];
    return {
        "--spine-bg": bg,
        "--spine-dark": dark,
    } as CSSProperties;
};

// ---- DVDs scattered over the sack's floor ----
//
// The floor is a rectangle seen from above at an angle; each case lies flat
// on it. Sizes are fractions of the floor's width (the CSS gets the same
// numbers through custom properties), so the overlap test below matches
// what is drawn. Wide screens get a landscape floor, phones a portrait one.
// Cases are as large as the pile allows: a handful of films get big cases
// whose covers read from across the room, a full sack smaller ones so the
// pile doesn't turn into one tall stack (caseWidth = k / sqrt(n), clamped).
interface FloorShape {
    readonly heightRatio: number; // floor height / floor width
    readonly caseWidth: number; // case width / floor width
    readonly maxCols: number;
}

interface FloorSpec {
    readonly heightRatio: number;
    readonly maxCols: number;
    readonly k: number;
    readonly min: number;
    readonly max: number;
}

const FLOOR_WIDE: FloorSpec = {
    heightRatio: 0.6,
    maxCols: 6,
    k: 0.62,
    min: 0.14,
    max: 0.21,
};
const FLOOR_NARROW: FloorSpec = {
    heightRatio: 1.35,
    maxCols: 3,
    k: 0.95,
    min: 0.26,
    max: 0.37,
};

const floorShapeFor = (spec: FloorSpec, filmCount: number): FloorShape => ({
    heightRatio: spec.heightRatio,
    maxCols: spec.maxCols,
    caseWidth: clamp(
        spec.k / Math.sqrt(Math.max(1, filmCount)),
        spec.min,
        spec.max,
    ),
});
// DVD keep-case proportions: 135 × 190 mm.
const CASE_RATIO = 190 / 135;

interface ScatterSpot {
    readonly x: number; // case centre, 0..1 of floor width
    readonly y: number; // case centre, 0..1 of floor height
    readonly turn: number; // degrees
    readonly level: number; // cases underneath it
}

// A loose, brick-staggered grid, every case shifted and turned a little
// (stable per film), then raised onto whatever it ends up overlapping --
// cases tipped out of a sack, not shelved.
const scatterLayout = (
    films: ReadonlyArray<ApiEventFilm>,
    floor: FloorShape,
): ReadonlyArray<ScatterSpot> => {
    const n = films.length;
    const aspect = 1 / floor.heightRatio;
    const cols = clamp(
        Math.ceil(Math.sqrt(n * aspect * 0.9)),
        1,
        floor.maxCols,
    );
    const rows = Math.max(1, Math.ceil(n / cols));
    // Case footprint as fractions of the floor, padded for the turn.
    const halfW = floor.caseWidth * 0.62;
    const halfD = (floor.caseWidth * CASE_RATIO * 0.62) / floor.heightRatio;
    const spots: ScatterSpot[] = [];
    films.forEach((film, i) => {
        const h = hashKey(`${film.key}:${film.title}`);
        const rand = (shift: number) => ((h >>> shift) % 997) / 997;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const stagger = rows > 1 ? (row % 2 === 0 ? -0.22 : 0.22) : 0;
        const x = clamp(
            (col + 0.5 + stagger + (rand(1) - 0.5) * 0.6) / cols,
            halfW,
            1 - halfW,
        );
        const y = clamp(
            (row + 0.5 + (rand(11) - 0.5) * 0.5) / rows,
            halfD,
            1 - halfD,
        );
        let level = 0;
        for (const s of spots) {
            if (
                Math.abs(s.x - x) < halfW * 2 &&
                Math.abs(s.y - y) < halfD * 2
            ) {
                level = Math.max(level, s.level + 1);
            }
        }
        spots.push({ x, y, turn: (rand(21) - 0.5) * 50, level });
    });
    return spots;
};

const caseStyleFor = (
    film: ApiEventFilm,
    spot: ScatterSpot,
    match?: TombMatch,
): CSSProperties => {
    const vars: Record<string, string | number> = match
        ? {
              ...tombStyleVars(match.design, match.color.hex),
              "--spine-bg": match.design.spineBg,
              "--spine-dark": match.design.spineDark,
              "--spine-ink": match.design.shellText,
              "--spine-accent": match.design.accentColor,
          }
        : { ...(spineStyleFor(film) as Record<string, string | number>) };
    vars["--x"] = spot.x;
    vars["--y"] = spot.y;
    vars["--turn"] = `${spot.turn.toFixed(1)}deg`;
    vars["--level"] = spot.level;
    return vars as CSSProperties;
};

const toEventFilm = (film: ApiFilm): ApiEventFilm => ({
    key: `tmdb-${film.tmdbId}`,
    tmdbId: film.tmdbId,
    title: film.title,
    year: film.year,
    posterUrl: film.posterUrl,
    overview: film.overview,
    runtimeMinutes: film.runtimeMinutes,
    director: film.director,
    genres: film.genres,
    rating: film.tmdbRating,
});

const clamp = (v: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v));

const smoothstep = (x: number) => {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
};

const easeOutCubic = (x: number) => {
    const t = clamp(x, 0, 1);
    return 1 - (1 - t) ** 3;
};

// Where the sack sits horizontally in the rendered frames (0 = left edge),
// sampled from the Blender export. A narrow (portrait) screen only shows a
// slice of each frame, so the crop follows the sack: on the witch's hand at
// the start, the mouth around a third of the way, centred once inside.
// Only matters when the frame is wider than the screen.
const FOCUS_KEYS: ReadonlyArray<readonly [number, number]> = [
    [0, 0.72],
    [0.2, 0.56],
    [0.38, 0.37],
    [0.6, 0.47],
    [1, 0.5],
];

const focusXAt = (p: number) => {
    for (let i = 1; i < FOCUS_KEYS.length; i += 1) {
        const [p1, f1] = FOCUS_KEYS[i] ?? [1, 0.5];
        const [p0, f0] = FOCUS_KEYS[i - 1] ?? [0, 0.5];
        if (p <= p1) return f0 + ((f1 - f0) * (p - p0)) / (p1 - p0 || 1);
    }
    return 0.5;
};

const formatRuntime = (minutes: number | null) => {
    if (!minutes || minutes <= 0) return null;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
};

// ---- Artwork credit -----------------------------------------------------
// The green witch and her sack were drawn by a member of the server, so the
// hero credits them the way a print page credits its illustrator: by name,
// linking to their own profile.
//
// `archive.people` is the right place to look. /api/members (useMembers) is
// literally `Object.values(archive.people)` of the same per-viewer archive
// this page already holds (src/services/ApiServer.ts), so a second fetch
// would buy nothing and only add a loading state to the hero's first paint.
// ApiPerson has no username/displayName either -- just `id`, `name`,
// `avatarUrl` (src/web/apiTypes.ts) -- so `name` is the only field to match
// on, and in demo mode (or if they are ever absent from the archive) the
// credit falls back to plain unlinked text.
const ARTIST_NAME = "gourgpie";

// Case- and punctuation-insensitive, so "Gourgpie", "gourg_pie" and
// "gourgpie." all land on the same person.
const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

const findArtist = (
    people: Readonly<Record<string, ApiPerson>>,
): ApiPerson | null => {
    const want = nameKey(ARTIST_NAME);
    const everyone = Object.values(people);
    // Exact first, contains only as a fallback, so a decorated nickname
    // still resolves without some unrelated shorter name winning.
    return (
        everyone.find((p) => nameKey(p.name) === want) ??
        everyone.find((p) => nameKey(p.name).includes(want)) ??
        null
    );
};

const pickDefaultSagaId = (archive: ApiArchive): string => {
    const withPosters = archive.sagas
        .map((saga) => ({
            saga,
            count: saga.films.filter(
                (f) => archive.films[String(f.tmdbId)]?.posterUrl,
            ).length,
        }))
        .filter((s) => s.count >= 3);
    const sweetSpot = withPosters.find((s) => s.count >= 5 && s.count <= 14);
    if (sweetSpot) return sweetSpot.saga.id;
    const largest = [...withPosters].sort((a, b) => b.count - a.count)[0];
    return largest ? largest.saga.id : "__recent__";
};

// ---- Per-film box history ("Autre boîtier" / "Revenir au précédent" /
// "Annuler le retour" / "Boîtier par défaut") ----
//
// `undefined` is the poster's colour-matched default box, so the stacks
// hold `number | undefined` and the default is a first-class history
// entry like any other box.
interface BoxHistory {
    readonly past: ReadonlyArray<number | undefined>;
    readonly current: number | undefined;
    readonly future: ReadonlyArray<number | undefined>;
}

const EMPTY_HISTORY: BoxHistory = { past: [], current: undefined, future: [] };

/** A fresh box: the move forgets whatever "Annuler le retour" held. */
const historyPush = (h: BoxHistory, next: number): BoxHistory => ({
    past: [...h.past, h.current],
    current: next,
    future: [],
});

/** One step back; the box we leave becomes the one "Annuler le retour" restores. */
const historyBack = (h: BoxHistory): BoxHistory =>
    h.past.length === 0
        ? h
        : {
              past: h.past.slice(0, -1),
              current: h.past[h.past.length - 1],
              future: [h.current, ...h.future],
          };

/** Cancels the last step back (or the last reset), redo-style. */
const historyForward = (h: BoxHistory): BoxHistory =>
    h.future.length === 0
        ? h
        : {
              past: [...h.past, h.current],
              current: h.future[0],
              future: h.future.slice(1),
          };

/** Back to the poster's default: a step back onto the default entry, so
 *  "Annuler le retour" puts the chosen box straight back. A default
 *  already sitting on top of `past` would make that step invisible, so it
 *  is dropped rather than repeated. */
const historyReset = (h: BoxHistory): BoxHistory =>
    h.current === undefined
        ? h
        : {
              past:
                  h.past.length > 0 && h.past[h.past.length - 1] === undefined
                      ? h.past.slice(0, -1)
                      : h.past,
              current: undefined,
              future: [h.current, ...h.future],
          };

/** The colour the server sampled for a locked box, for the case's tint.
 *  Its own anchor when the row somehow carries no colour. */
const lockedBoxColor = (
    film: ApiEventFilm,
    design: TombDesign,
): PosterColorInfo => {
    const hex =
        typeof film.boxColorHex === "string" && film.boxColorHex !== ""
            ? film.boxColorHex
            : design.targetHex;
    const { r, g, b } = hexToRgb(hex);
    return { hex, r, g, b, source: "poster" };
};

// ---- The sack's copy ----------------------------------------------------
// Every word shown on this page is the group's own, validated as-is; none
// of it is paraphrased or decorated here.
const HERO_SUB =
    "Oh Oh Oh c'est la sorcière verte !! ma hotte est pleine de flims, merry flim-mas !";
const HOTTE_TITLE = "La Hotte 2026";
const ADD_PLACEHOLDER = "Ajouter un flim…";
const ADD_SEARCHING = "Recherche…";
const ADD_EMPTY = "Aucun résultat";
const ADD_FAILED = "Impossible d'ajouter ce film";
const WHY_HEAD = "Ca a pas l'air d'être un flim de Noël...";
const WHY_LABEL = "Vas y, justifie toi : en quoi ça a sa place dans la hotte ?";
const WHY_PLACEHOLDER = "Ta justification probablement bullshit...";
const WHY_SUBMIT = "Mettre dans la hotte";
const WHY_CANCEL = "Annuler";
const REMOVE_LABEL = "Retirer de la hotte";
// The random pick's button (added 2026-12-05, not yet validated by the
// group -- swap freely).
const PICK_LABEL = "Au hasard";
const PICK_ARIA = "Tirer un flim au hasard dans la hotte";

// ---- The ride, or the flat list ----------------------------------------
// The sack can be visited two ways. The ride (the default) is the
// pre-rendered camera zoom with the 3D cases lying on the sack's floor.
// The flat list runs none of it -- no frame sequence, no snow canvas, no
// CSS 3D, no backdrop-filter -- which is what keeps Firefox and low-power
// GPUs smooth; it shows exactly the same flims, the same words and the
// same notes. The visitor's choice is remembered, and `3D` / `2D` are the
// only two words the toggle itself puts on the page.
type ViewMode = "3d" | "2d";

const VIEW_MODE_KEY = "limblight.hotte.view";

const readViewMode = (): ViewMode => {
    try {
        return window.localStorage.getItem(VIEW_MODE_KEY) === "2d"
            ? "2d"
            : "3d";
    } catch {
        // Private browsing, or storage blocked: the ride is the default.
        return "3d";
    }
};

const writeViewMode = (mode: ViewMode) => {
    try {
        window.localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
        // The choice simply doesn't outlive the page.
    }
};

const VIEW_MODES: ReadonlyArray<readonly [ViewMode, string]> = [
    ["3d", "3D"],
    ["2d", "2D"],
];

// Fixed in the viewport's top-right corner, under the header, in both
// views and at every width: a flat hairline segmented pill in the theme's
// own tokens, with no glow of any kind. Whatever bar can reach that corner
// gives the pill's width back through --hotte-view-reserve (Event.css), so
// it never lands on the picker, the Aperçu select or the hero card.
const HotteViewToggle = ({
    mode,
    onChange,
}: {
    mode: ViewMode;
    onChange: (next: ViewMode) => void;
}) => (
    // biome-ignore lint/a11y/useSemanticElements: a segmented view switch is two buttons, not form controls; <fieldset> would bring form semantics (and UA styling) this doesn't want, and role="group" is already the right ARIA for it
    <div className="hotte-view" role="group" aria-label="Mode d'affichage">
        {VIEW_MODES.map(([value, label]) => (
            <button
                key={value}
                type="button"
                className="hotte-view__btn mono"
                aria-pressed={mode === value}
                onClick={() => onChange(value)}
            >
                {label}
            </button>
        ))}
    </div>
);

// Nothing in the flat list ever asks a poster for its dominant colour, so
// the extraction hook is handed this instead of the films: no offscreen
// canvas and no pixel sampling at all (posterColor.ts).
const NO_FILMS: ReadonlyArray<ApiEventFilm> = [];

// The flat list's own section, so its hero button can scroll to it.
const FLAT_LIST_ID = "hotte-2d-list";

const AddIcon = () => (
    <svg
        viewBox="0 0 16 16"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        aria-hidden="true"
        focusable="false"
    >
        <circle cx="6.8" cy="6.8" r="4.3" />
        <path d="M10 10l3.4 3.4" />
        <path d="M6.8 4.9v3.8M4.9 6.8h3.8" />
    </svg>
);

const DiceIcon = () => (
    <svg
        viewBox="0 0 16 16"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
    >
        <rect x="2.5" y="2.5" width="11" height="11" rx="2.2" />
        <circle cx="5.6" cy="5.6" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="10.4" cy="10.4" r="0.9" fill="currentColor" stroke="none" />
    </svg>
);

// The random pick's pause on the drawn case before it opens (ms).
const PICK_HOLD_MS = 420;

// ---- The hero's card ----------------------------------------------------
// One card for both views: the ride lays it over the sticky stage and
// fades it out with the camera, the flat list sets it in its own hero
// band. `linked` is the ride's hero phase -- the colophon link leaves the
// tab order once the camera is inside the sack.
const HotteHeroCopy = ({
    artist,
    linked,
}: {
    artist: ApiPerson | null;
    linked: boolean;
}) => (
    <div className="hotte-hero__copy">
        <div className="hotte-hero__eyebrow mono">
            <span className="hotte-hero__dot" aria-hidden />
            Événement · Édition 2026
        </div>
        <div className="hotte-hero__head">
            <h1 className="hotte-hero__title">
                La Hotte de la
                <br />
                Sorcière Verte
            </h1>
            <span className="hotte-hero__edition" aria-hidden="true">
                26
            </span>
        </div>
        <p className="hotte-hero__sub">{HERO_SUB}</p>
        {/* Who drew the witch. In the ride this card inherits
            .hotte-hero's pointer-events -- `none` in the stylesheet,
            flipped to `auto` inline on that section only while isHero --
            so the link is clickable in the hero view and can never
            intercept a click once the camera is inside the sack;
            `linked` is that same hero phase, and keeps it out of the tab
            order there too. The flat list has no such phase: its hero
            band is just the top of the page, so the link is always
            live. */}
        <p className="hotte-hero__colophon">
            <span className="hotte-hero__colophon-label mono">
                Illustration
            </span>
            {artist !== null ? (
                <a
                    className="hotte-hero__colophon-who"
                    href={href.profile(artist.id)}
                    tabIndex={linked ? undefined : -1}
                >
                    <Avatar person={artist} />
                    <span>{artist.name}</span>
                </a>
            ) : (
                <span className="hotte-hero__colophon-who">{ARTIST_NAME}</span>
            )}
        </p>
    </div>
);

// ---- Dropping a flim in the sack ----------------------------------------
// A pill in the inside bar: type, pick a flim, and its case falls out of
// the sack's mouth onto the pile. A flim TMDB doesn't call a Christmas one
// is only kept once its adder has said why it belongs there, so the first
// answer can come back asking for that instead of storing anything.
const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_RESULTS = 8;
const WHY_MAX = 240;
// Just past the drop keyframes (1.15s), in case animationend never fires.
const DROP_SAFETY_MS = 1300;

const HotteFilmAdder = ({
    existingTmdbIds,
    onAdded,
}: {
    existingTmdbIds: ReadonlySet<number>;
    onAdded: (film: ApiEventFilm) => void;
}) => {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ReadonlyArray<FilmCandidate>>([]);
    const [searching, setSearching] = useState(false);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const [asking, setAsking] = useState<FilmCandidate | null>(null);
    const [why, setWhy] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const whyRef = useRef<HTMLTextAreaElement>(null);
    const listId = "hotte-add-results";
    const whyId = "hotte-add-why";

    const asked = query.trim();
    useEffect(() => {
        if (asked.length < 2) {
            setResults([]);
            setSearching(false);
            return;
        }
        setSearching(true);
        let alive = true;
        const timer = window.setTimeout(() => {
            searchFilms(asked, null)
                .then((list) => {
                    if (!alive) return;
                    setResults(list.slice(0, SEARCH_RESULTS));
                    setActive(0);
                    setSearching(false);
                })
                .catch(() => {
                    if (!alive) return;
                    setResults([]);
                    setSearching(false);
                });
        }, SEARCH_DEBOUNCE_MS);
        return () => {
            alive = false;
            window.clearTimeout(timer);
        };
    }, [asked]);

    // Clicking anywhere else puts the list away (the justification card
    // stays: it is answered or cancelled).
    useEffect(() => {
        if (!open) return;
        const away = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("pointerdown", away);
        return () => document.removeEventListener("pointerdown", away);
    }, [open]);

    useEffect(() => {
        if (asking !== null) whyRef.current?.focus();
    }, [asking]);

    const put = (candidate: FilmCandidate, reason?: string) => {
        setBusy(true);
        setError(null);
        addHotteFilm(candidate.tmdbId, reason)
            .then((result) => {
                if (result.needsJustification) {
                    setAsking(candidate);
                    setOpen(false);
                    return;
                }
                onAdded(result.film);
                setQuery("");
                setResults([]);
                setOpen(false);
                setAsking(null);
                setWhy("");
            })
            .catch((cause: Error) => {
                setError(
                    cause.message === ALREADY_IN_HOTTE
                        ? ALREADY_IN_HOTTE
                        : ADD_FAILED,
                );
            })
            .finally(() => setBusy(false));
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Escape") {
            setOpen(false);
            return;
        }
        if (!open || results.length === 0) return;
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % results.length);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i - 1 + results.length) % results.length);
        } else if (e.key === "Enter") {
            e.preventDefault();
            const pick = results[active];
            if (pick && !existingTmdbIds.has(pick.tmdbId) && !busy) put(pick);
        }
    };

    const listOpen = open && asked.length >= 2;

    return (
        <div className="hotte-add" ref={rootRef}>
            <div className="hotte-add__pill">
                <span className="hotte-add__icon">
                    <AddIcon />
                </span>
                <input
                    className="hotte-add__input"
                    type="search"
                    value={query}
                    placeholder={ADD_PLACEHOLDER}
                    aria-label={ADD_PLACEHOLDER}
                    role="combobox"
                    aria-expanded={listOpen}
                    aria-controls={listId}
                    aria-autocomplete="list"
                    autoComplete="off"
                    onChange={(e) => {
                        setQuery(e.target.value);
                        setOpen(true);
                        setError(null);
                    }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={onKeyDown}
                />
            </div>

            {listOpen && (
                <div className="hotte-add__panel">
                    {searching && results.length === 0 ? (
                        <p className="hotte-add__note mono">{ADD_SEARCHING}</p>
                    ) : results.length === 0 ? (
                        <p className="hotte-add__note mono">{ADD_EMPTY}</p>
                    ) : (
                        <div
                            className="hotte-add__list"
                            id={listId}
                            role="listbox"
                        >
                            {results.map((candidate, i) => {
                                const already = existingTmdbIds.has(
                                    candidate.tmdbId,
                                );
                                return (
                                    <button
                                        key={candidate.tmdbId}
                                        type="button"
                                        role="option"
                                        aria-selected={i === active}
                                        className="hotte-add__hit"
                                        data-active={i === active}
                                        disabled={already || busy}
                                        onMouseEnter={() => setActive(i)}
                                        onClick={() => put(candidate)}
                                    >
                                        <span className="hotte-add__thumb">
                                            {candidate.posterUrl ? (
                                                <img
                                                    src={candidate.posterUrl}
                                                    alt=""
                                                    loading="lazy"
                                                    decoding="async"
                                                />
                                            ) : null}
                                        </span>
                                        <span className="hotte-add__hit-text">
                                            <span className="hotte-add__hit-title">
                                                {candidate.title}
                                            </span>
                                            {candidate.year !== null ? (
                                                <span className="hotte-add__hit-year mono">
                                                    {candidate.year}
                                                </span>
                                            ) : null}
                                        </span>
                                        {already ? (
                                            <span className="hotte-add__badge mono">
                                                {ALREADY_IN_HOTTE}
                                            </span>
                                        ) : null}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {asking !== null && (
                <div className="hotte-add__panel hotte-add__why">
                    <div className="hotte-add__why-film">
                        <span className="hotte-add__thumb">
                            {asking.posterUrl ? (
                                <img
                                    src={asking.posterUrl}
                                    alt=""
                                    decoding="async"
                                />
                            ) : null}
                        </span>
                        <span className="hotte-add__hit-text">
                            <span className="hotte-add__hit-title">
                                {asking.title}
                            </span>
                            {asking.year !== null ? (
                                <span className="hotte-add__hit-year mono">
                                    {asking.year}
                                </span>
                            ) : null}
                        </span>
                    </div>
                    <p className="hotte-add__why-head">{WHY_HEAD}</p>
                    <label className="hotte-add__why-label" htmlFor={whyId}>
                        {WHY_LABEL}
                    </label>
                    <textarea
                        id={whyId}
                        ref={whyRef}
                        className="hotte-add__why-field"
                        rows={3}
                        maxLength={WHY_MAX}
                        value={why}
                        placeholder={WHY_PLACEHOLDER}
                        onChange={(e) => setWhy(e.target.value)}
                    />
                    <div className="hotte-add__why-actions">
                        <button
                            type="button"
                            className="hotte-add__btn"
                            onClick={() => {
                                setAsking(null);
                                setWhy("");
                                setError(null);
                            }}
                        >
                            {WHY_CANCEL}
                        </button>
                        <button
                            type="button"
                            className="hotte-add__btn hotte-add__btn--go"
                            disabled={why.trim() === "" || busy}
                            onClick={() => put(asking, why.trim())}
                        >
                            {WHY_SUBMIT}
                        </button>
                    </div>
                </div>
            )}

            {error !== null && (
                <p className="hotte-add__error mono" role="status">
                    {error}
                </p>
            )}
        </div>
    );
};

// The note its adder left with the flim, if any: the member's own words
// and their name, nothing else. Both views show the same one -- stuck
// inside the 3D case's lid, or on the flat sheet beside the poster.
interface PostIt {
    readonly text: string;
    readonly author: string | null;
}

const postItFor = (
    film: ApiEventFilm,
    people: Readonly<Record<string, ApiPerson>>,
): PostIt | null => {
    const note = film.justification?.trim() ?? "";
    if (note === "") return null;
    return {
        text: note,
        author: film.addedBy ? (people[film.addedBy]?.name ?? null) : null,
    };
};

// Shared by both showcases: background scroll locked while open, focus
// moved to the close button and handed back on close, Escape to shut and
// the arrows to walk the pile.
const useShowcaseShell = (
    closeBtnRef: React.RefObject<HTMLButtonElement | null>,
    total: number,
    index: number,
    onClose: () => void,
    onSelect: (nextIndex: number) => void,
) => {
    useEffect(() => {
        const prevOverflow = document.body.style.overflow;
        const prevActive =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
        document.body.style.overflow = "hidden";
        closeBtnRef.current?.focus();
        return () => {
            document.body.style.overflow = prevOverflow;
            prevActive?.focus();
        };
    }, [closeBtnRef]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowRight") onSelect((index + 1) % total);
            else if (e.key === "ArrowLeft")
                onSelect((index - 1 + total) % total);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [total, index, onClose, onSelect]);
};

// ---- The film's sheet -----------------------------------------------
// The same sheet in both showcases, so the two views can never drift
// apart in what they say about a flim. `postIt` is only passed by the
// flat one: in the ride the note belongs inside the case's lid, where it
// is found by opening the case.
const DvdInfoSheet = ({
    film,
    index,
    total,
    canRemove,
    onRemove,
    onSelect,
    postIt = null,
    seen = null,
}: {
    film: ApiEventFilm;
    index: number;
    total: number;
    canRemove: (film: ApiEventFilm) => boolean;
    onRemove: (tmdbId: number) => void;
    onSelect: (nextIndex: number) => void;
    postIt?: PostIt | null;
    // Only the flat showcase passes it too: in the ride the sheet is
    // tucked in the case's tray, found by opening it.
    seen?: SeenSheetData | null;
}) => {
    const runtime = formatRuntime(film.runtimeMinutes);
    const meta = [
        film.year ? String(film.year) : null,
        runtime,
        film.director,
    ].filter((p): p is string => p != null && p !== "");
    const rating =
        film.rating !== null && film.rating > 0 ? film.rating.toFixed(1) : null;

    return (
        <div className="dvd-info">
            <div className="dvd-info__index">
                <span>DVD</span>{" "}
                <strong>{String(index + 1).padStart(2, "0")}</strong>
                <span className="dvd-info__index-sep"> / </span>
                {String(total).padStart(2, "0")}
            </div>
            <h2 className="dvd-info__title">{film.title}</h2>
            {meta.length > 0 || rating ? (
                <p className="dvd-info__meta">
                    {meta.map((part, i) => (
                        <span key={part}>
                            {i > 0 ? (
                                <span className="dvd-info__dot" aria-hidden>
                                    ·
                                </span>
                            ) : null}
                            {part}
                        </span>
                    ))}
                    {rating ? (
                        <span className="dvd-info__rating">
                            {meta.length > 0 ? (
                                <span className="dvd-info__dot" aria-hidden>
                                    ·
                                </span>
                            ) : null}
                            ★ {rating}
                        </span>
                    ) : null}
                </p>
            ) : null}
            {film.genres.length > 0 ? (
                <ul className="dvd-info__tags" aria-label="Genres">
                    {film.genres.slice(0, 3).map((g) => (
                        <li key={g}>{g}</li>
                    ))}
                </ul>
            ) : null}
            <p className="dvd-info__overview">
                {film.overview ?? "Aucun synopsis disponible pour ce film."}
            </p>
            {postIt ? (
                <div className="hotte-flat-postit">
                    <p className="hotte-flat-postit__text">{postIt.text}</p>
                    {postIt.author !== null ? (
                        <span className="hotte-flat-postit__who">
                            {`— ${postIt.author}`}
                        </span>
                    ) : null}
                </div>
            ) : null}
            {seen ? (
                <SeenSheet data={seen} className="tomb-seen-sheet--flat" />
            ) : null}
            <div className="dvd-info__actions">
                {film.tmdbId !== null && (
                    <a className="dvd-info__link" href={href.film(film.tmdbId)}>
                        Ouvrir la fiche Limblight →
                    </a>
                )}
                {film.tmdbId !== null && canRemove(film) && (
                    <button
                        type="button"
                        className="dvd-info__remove"
                        onClick={() => {
                            if (film.tmdbId !== null) onRemove(film.tmdbId);
                        }}
                    >
                        {REMOVE_LABEL}
                    </button>
                )}
                <div className="dvd-info__nav">
                    <button
                        type="button"
                        className="dvd-nav-btn"
                        onClick={() => onSelect((index - 1 + total) % total)}
                    >
                        ← Précédent
                    </button>
                    <button
                        type="button"
                        className="dvd-nav-btn"
                        onClick={() => onSelect((index + 1) % total)}
                    >
                        Suivant →
                    </button>
                </div>
            </div>
        </div>
    );
};

const DvdShowcaseModal = ({
    films,
    index,
    tombMap,
    onSelect,
    boxControls,
    onClose,
    people,
    seenSheets,
    canRemove,
    onRemove,
}: {
    films: ReadonlyArray<ApiEventFilm>;
    index: number;
    tombMap: ReadonlyMap<string, TombMatch>;
    onSelect: (nextIndex: number) => void;
    boxControls: BoxControls;
    onClose: () => void;
    people: Readonly<Record<string, ApiPerson>>;
    seenSheets: ReadonlyMap<string, SeenSheetData>;
    canRemove: (film: ApiEventFilm) => boolean;
    onRemove: (tmdbId: number) => void;
}) => {
    const film = films[index];
    const closeBtnRef = useRef<HTMLButtonElement>(null);
    useShowcaseShell(closeBtnRef, films.length, index, onClose, onSelect);

    if (!film) return null;

    const match = tombMap.get(film.key);
    const design =
        match?.design ??
        TOMB_CATALOG[hashKey(film.key) % TOMB_CATALOG.length] ??
        TOMB_CATALOG[0];
    // Why its adder says it belongs in a Christmas sack, on a note stuck
    // inside the lid -- found by whoever opens the case.
    const postIt = postItFor(film, people);

    return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: Escape key handled globally above
        <div
            className="dvd-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={film.title}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="dvd-showcase">
                <button
                    ref={closeBtnRef}
                    type="button"
                    className="dvd-showcase__close"
                    aria-label="Remettre le DVD dans la hotte"
                    onClick={onClose}
                >
                    ×
                </button>

                {design ? (
                    <TombDvdCase
                        film={film}
                        design={design}
                        dominantColor={match?.color}
                        filmIndex={index}
                        totalFilms={films.length}
                        boxControls={boxControls}
                        postIt={postIt}
                        seen={seenSheets.get(film.key) ?? null}
                    />
                ) : null}

                <DvdInfoSheet
                    film={film}
                    index={index}
                    total={films.length}
                    canRemove={canRemove}
                    onRemove={onRemove}
                    onSelect={onSelect}
                />
            </div>
        </div>
    );
};

// ---- The flat list's showcase ------------------------------------------
// The same dialog without a single 3D mount: an opaque scrim (no
// backdrop-filter over the page), the poster as a plain framed <img>
// rather than a hinged case, and the note set beside the sheet since
// there is no lid to stick it inside. Keyboard, metadata, removal and
// prev/next are the ride's own, from the pieces above.
const FlatShowcaseModal = ({
    films,
    index,
    onSelect,
    onClose,
    people,
    seenSheets,
    canRemove,
    onRemove,
}: {
    films: ReadonlyArray<ApiEventFilm>;
    index: number;
    onSelect: (nextIndex: number) => void;
    onClose: () => void;
    people: Readonly<Record<string, ApiPerson>>;
    seenSheets: ReadonlyMap<string, SeenSheetData>;
    canRemove: (film: ApiEventFilm) => boolean;
    onRemove: (tmdbId: number) => void;
}) => {
    const film = films[index];
    const closeBtnRef = useRef<HTMLButtonElement>(null);
    useShowcaseShell(closeBtnRef, films.length, index, onClose, onSelect);

    if (!film) return null;

    return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: Escape key handled globally above
        <div
            className="dvd-modal-backdrop dvd-modal-backdrop--flat"
            role="dialog"
            aria-modal="true"
            aria-label={film.title}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="dvd-showcase dvd-showcase--flat">
                <button
                    ref={closeBtnRef}
                    type="button"
                    className="dvd-showcase__close"
                    aria-label="Remettre le DVD dans la hotte"
                    onClick={onClose}
                >
                    ×
                </button>

                <div className="hotte-flat-art">
                    <span className="hotte-flat-art__poster">
                        {film.posterUrl ? (
                            <img src={film.posterUrl} alt="" decoding="async" />
                        ) : (
                            <span
                                className="hotte-flat-art__blank"
                                aria-hidden
                            />
                        )}
                        {seenSheets.has(film.key) ? <SeenSeal /> : null}
                    </span>
                </div>

                <DvdInfoSheet
                    film={film}
                    index={index}
                    total={films.length}
                    canRemove={canRemove}
                    onRemove={onRemove}
                    onSelect={onSelect}
                    postIt={postItFor(film, people)}
                    seen={seenSheets.get(film.key) ?? null}
                />
            </div>
        </div>
    );
};

// Frame decoding happens in workers (frameDecoder.worker.ts), MAX_DECODES of
// them so that many decodes run side by side. Without Worker/OffscreenCanvas
// support, plain createImageBitmap (lazier, but still works).
interface FrameDecoder {
    readonly decode: (blob: Blob, width: number | null) => Promise<ImageBitmap>;
    readonly close: () => void;
}

const makeFrameDecoder = (): FrameDecoder => {
    if (
        typeof Worker === "undefined" ||
        typeof OffscreenCanvas === "undefined"
    ) {
        return {
            decode: (blob, width) =>
                createImageBitmap(
                    blob,
                    width
                        ? { resizeWidth: width, resizeQuality: "medium" }
                        : {},
                ),
            close: () => {},
        };
    }
    const workers = Array.from(
        { length: MAX_DECODES },
        () =>
            new Worker(new URL("./frameDecoder.worker.ts", import.meta.url), {
                type: "module",
            }),
    );
    const waiting = new Map<
        number,
        {
            readonly worker: Worker;
            readonly resolve: (b: ImageBitmap) => void;
            readonly reject: (e: Error) => void;
        }
    >();
    let nextId = 0;
    for (const worker of workers) {
        worker.onmessage = (
            e: MessageEvent<{ id: number; bitmap: ImageBitmap | null }>,
        ) => {
            const { id, bitmap } = e.data;
            const promise = waiting.get(id);
            waiting.delete(id);
            if (!promise) bitmap?.close();
            else if (bitmap) promise.resolve(bitmap);
            else promise.reject(new Error("decode failed"));
        };
        worker.onerror = () => {
            for (const [id, entry] of waiting) {
                if (entry.worker === worker) {
                    waiting.delete(id);
                    entry.reject(new Error("worker error"));
                }
            }
        };
    }
    return {
        decode: (blob, width) => {
            const id = nextId;
            nextId += 1;
            const worker = workers[id % workers.length];
            return new Promise((resolve, reject) => {
                if (!worker) {
                    reject(new Error("no worker"));
                    return;
                }
                waiting.set(id, { worker, resolve, reject });
                worker.postMessage({ id, blob, width });
            });
        },
        close: () => {
            for (const w of workers) w.terminate();
            for (const p of waiting.values()) p.reject(new Error("closed"));
            waiting.clear();
        },
    };
};

const frameIndex = (p: number, count: number) =>
    clamp(Math.round(p * (count - 1)), 0, Math.max(0, count - 1));

// ---- Live snow over the frames ----
//
// The frames are rendered without the drawing's snowflakes; they fall here
// instead. At rest each flake starts exactly where the drawing has it, then
// drifts down (slowly, a little sway) and wraps from the bottom of the
// frame back to the top, so the loop never runs out. Positions are in
// frame-1 pixels and go through the same cover-fit as the frames (or the
// portrait mobile video crop).
const FRAME_W = 1920;
const FRAME_H = 956;

interface SnowCrop {
    readonly width: number;
    readonly height: number;
    readonly cropX0: number;
}

interface Flake {
    readonly x: number;
    readonly y: number;
    readonly rx: number;
    readonly ry: number;
    readonly rot: number; // radians
    readonly speed: number; // frame px / s
    readonly sway: number; // frame px
    readonly swayRate: number; // radians / s
    readonly phase: number;
    readonly alpha: number;
}

const FLAKES: ReadonlyArray<Flake> = SNOW_FLAKES.map(
    ([cx, cy, rx, ry, rot, back], i) => {
        const r = (k: number) => {
            const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
            return v - Math.floor(v);
        };
        // Flakes that were behind the witch fall a bit slower and fainter:
        // farther away.
        const depth = back ? 0.7 : 1;
        return {
            x: cx * SNOW_FRAME1_SCALE,
            y: cy * SNOW_FRAME1_SCALE,
            rx: rx * SNOW_FRAME1_SCALE,
            ry: ry * SNOW_FRAME1_SCALE,
            rot: (rot * Math.PI) / 180,
            speed: (13 + r(1) * 14) * depth,
            sway: 5 + r(2) * 10,
            swayRate: (2 * Math.PI) / (5 + r(3) * 5),
            phase: r(4) * Math.PI * 2,
            alpha: SNOW_OPACITY * (back ? 0.85 : 1),
        };
    },
);

const useSnow = (
    canvasRef: React.RefObject<HTMLCanvasElement | null>,
    active: boolean,
    still: boolean,
    mobileCrop: SnowCrop | null,
) => {
    const elapsedRef = useRef(0);
    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        let rafId = 0;
        let lastTime = 0;
        let width = 0;
        let height = 0;
        const resize = () => {
            const dpr = 1; // soft translucent ellipses: no need for more
            width = Math.max(1, Math.round(canvas.clientWidth * dpr));
            height = Math.max(1, Math.round(canvas.clientHeight * dpr));
            canvas.width = width;
            canvas.height = height;
        };
        const draw = (seconds: number) => {
            // Same cover-fit as frame 1 (desktop canvas or cropped mobile video).
            let s: number;
            let dx: number;
            let dy: number;
            if (mobileCrop) {
                s = Math.max(
                    width / mobileCrop.width,
                    height / mobileCrop.height,
                );
                dx =
                    (width - mobileCrop.width * s) * 0.5 -
                    mobileCrop.cropX0 * s;
                dy = (height - mobileCrop.height * s) * 0.5;
            } else {
                s = Math.max(width / FRAME_W, height / FRAME_H);
                dx = clamp(
                    (width - FRAME_W * s) * focusXAt(0),
                    width - FRAME_W * s,
                    0,
                );
                dy = (height - FRAME_H * s) * 0.5;
            }
            ctx.clearRect(0, 0, width, height);
            ctx.fillStyle = `rgb(${SNOW_FILL})`;
            const margin = 30;
            const span = FRAME_H + margin * 2;
            for (const f of FLAKES) {
                const fall = (f.y + margin + f.speed * seconds) % span;
                const y = fall - margin;
                const x =
                    f.x +
                    f.sway * Math.sin(seconds * f.swayRate + f.phase) -
                    f.sway * Math.sin(f.phase);
                const sx = dx + x * s;
                if (sx < -40 || sx > width + 40) continue;
                ctx.globalAlpha = f.alpha;
                ctx.beginPath();
                ctx.ellipse(
                    sx,
                    dy + y * s,
                    f.rx * s,
                    f.ry * s,
                    f.rot +
                        0.25 * Math.sin(seconds * f.swayRate * 0.5 + f.phase),
                    0,
                    Math.PI * 2,
                );
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        };
        const stop = () => {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
            lastTime = 0;
        };
        const loop = (now: number) => {
            rafId = 0;
            if (!active || document.hidden) return;
            if (lastTime > 0) {
                elapsedRef.current += Math.min(0.1, (now - lastTime) / 1000);
            }
            lastTime = now;
            draw(elapsedRef.current);
            rafId = requestAnimationFrame(loop);
        };
        const start = () => {
            if (still || !active || document.hidden || rafId) return;
            lastTime = 0;
            rafId = requestAnimationFrame(loop);
        };
        const onVisibility = () => {
            if (document.hidden) stop();
            else start();
        };

        resize();
        const ro = new ResizeObserver(() => {
            resize();
            if (still || active) draw(still ? 0 : elapsedRef.current);
        });
        ro.observe(canvas);
        if (still) {
            draw(0);
            return () => ro.disconnect();
        }
        if (active) {
            draw(elapsedRef.current);
            start();
        }
        document.addEventListener("visibilitychange", onVisibility);
        return () => {
            stop();
            document.removeEventListener("visibilitychange", onVisibility);
            ro.disconnect();
        };
    }, [canvasRef, active, still, mobileCrop]);
};

// How far ahead/behind the current frame decoded bitmaps are kept. A decoded
// 1920×956 frame is ~7 MB: all 96 would be ~700 MB, past what browsers keep,
// and a frame re-decoded at draw time is a visible hitch. The rest of the
// sequence stays compressed in memory (~12 MB) until the scroll gets near.
const BITMAP_WINDOW_WIDE = 10;
// Decodes in flight at once. AVIF is heavy to decode and the browser
// decodes on the same worker threads it rasterises with: a burst of 20
// decodes starves the compositor and freezes the page for a second.
const MAX_DECODES = 2;
// Every frame is also kept decoded at this width (~1.8 MB each at 960 px,
// ~175 MB for 96), so a fast scroll always has its exact frame: the
// full-resolution one replaces it once decoded.
const PREVIEW_WIDTH = 960;
// Full-resolution decodes are only started once the scroll has rested
// this long: while it moves, the previews are enough and the decoders stay
// out of the way of the compositor.
const SETTLE_MS = 140;

// Scroll thresholds that change what can be clicked (the rest of the
// scroll-driven look is CSS reading --p, see Event.css).
const HERO_UNTIL = 0.15;
const INSIDE_FROM = 0.8;
const RAIL_WITCH_UNTIL = 0.45;

interface Phase {
    readonly hero: boolean;
    readonly inside: boolean;
    readonly witch: boolean;
}

const phaseAt = (p: number): Phase => ({
    hero: p < HERO_UNTIL,
    inside: p >= INSIDE_FROM,
    witch: p < RAIL_WITCH_UNTIL,
});

const NARROW_QUERY = "(max-width: 760px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type MobileStage = "idle" | "zooming-in" | "inside" | "zooming-out";

export const EventPage = ({
    archive,
    admin = false,
    viewerId = null,
    onChanged,
}: {
    archive: ApiArchive;
    // Which stand-in fills the hotte is a dressing decision, not a
    // visitor's: only an admin gets the picker (and the server only
    // honours ?playlist= for an admin -- ApiServer.ts, eventHotteJson).
    admin?: boolean;
    // Signed in: may drop a flim in the sack, and take back out the ones
    // they put there (an admin, any of them).
    viewerId?: string | null;
    onChanged?: () => void;
}) => {
    const hotteApi = useEventHotte();
    const runwayRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const videoInRef = useRef<HTMLVideoElement>(null);
    const videoOutRef = useRef<HTMLVideoElement>(null);
    const insideImgRef = useRef<HTMLImageElement>(null);
    const hasEnteredRef = useRef(false);

    const [manifest, setManifest] = useState<HotteManifest | null>(null);
    const [manifestMissing, setManifestMissing] = useState(false);
    const [loadedCount, setLoadedCount] = useState(0);
    const [phase, setPhase] = useState<Phase>(() => phaseAt(0));
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
    // The random pick (`pickRandom` below): the shuffle lights one case
    // after another straight in the DOM (`data-picking`), so its dozen
    // beats re-render nothing; only its start and end touch React.
    const [picking, setPicking] = useState(false);
    const pickTimerRef = useRef<number | null>(null);
    const litRef = useRef<Element | null>(null);
    const lastPickRef = useRef<string | null>(null);
    const lightCase = useCallback((key: string | null) => {
        litRef.current?.removeAttribute("data-picking");
        const el =
            key === null
                ? null
                : document.querySelector(
                      `[data-film-key="${CSS.escape(key)}"]`,
                  );
        el?.setAttribute("data-picking", "true");
        litRef.current = el;
    }, []);
    const stopShuffle = useCallback(() => {
        if (pickTimerRef.current !== null)
            window.clearTimeout(pickTimerRef.current);
        pickTimerRef.current = null;
        lightCase(null);
        setPicking(false);
    }, [lightCase]);
    useEffect(() => stopShuffle, [stopShuffle]);
    const [reducedMotion, setReducedMotion] = useState(
        () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    );
    const [narrow, setNarrow] = useState(
        () => window.matchMedia(NARROW_QUERY).matches,
    );
    const [mobileStage, setMobileStage] = useState<MobileStage>("idle");
    const [mobileVideoFailed, setMobileVideoFailed] = useState(false);
    const [snowVisible, setSnowVisible] = useState(true);
    // The ride or the flat list, as this visitor last left it.
    const [mode, setMode] = useState<ViewMode>(readViewMode);
    const flat = mode === "2d";

    const defaultSource = useMemo(() => pickDefaultSagaId(archive), [archive]);
    const artist = useMemo(() => findArtist(archive.people), [archive.people]);
    const [fallbackSource, setFallbackSource] = useState<string>(defaultSource);
    // Flims dropped in (and taken out of) the sack since this page loaded:
    // they ride over the payload so a drop shows at once, with no refetch
    // and no flash of the list rebuilding.
    const [addedFilms, setAddedFilms] = useState<ReadonlyArray<ApiEventFilm>>(
        [],
    );
    const [removedIds, setRemovedIds] = useState<ReadonlySet<number>>(
        () => new Set(),
    );
    // Cases in the air right now (one key each): the class that runs the
    // drop keyframes. Cleared on animationend, with a timer as the net in
    // case the event never lands (a backgrounded tab).
    const [droppingKeys, setDroppingKeys] = useState<ReadonlySet<string>>(
        () => new Set(),
    );
    const dropTimers = useRef<ReadonlyArray<number>>([]);
    useEffect(
        () => () => {
            for (const timer of dropTimers.current) window.clearTimeout(timer);
        },
        [],
    );
    const landed = useCallback((key: string) => {
        setDroppingKeys((prev) => {
            if (!prev.has(key)) return prev;
            const next = new Set(prev);
            next.delete(key);
            return next;
        });
    }, []);

    // Frame data lives in refs: the scroll / video progress loop below never
    // goes through React, so frames cost zero React re-renders.
    const blobsRef = useRef<Array<Blob | null>>([]);
    const bitmapsRef = useRef(new Map<number, ImageBitmap>());
    const previewsRef = useRef<Array<ImageBitmap | null>>([]);
    const pendingRef = useRef(new Set<string>());
    const failedRef = useRef(new Set<string>());
    const lastDrawnRef = useRef<ImageBitmap | null>(null);
    const unmountedRef = useRef(false);
    const decoderRef = useRef<FrameDecoder | null>(null);
    const scrollingRef = useRef(false);
    const wantedFrameRef = useRef(0);
    const directionRef = useRef<1 | -1>(1);
    const targetProgressRef = useRef(0);
    const displayProgressRef = useRef(0);
    const lastProgressRef = useRef(0);
    const lastDrawnFrameRef = useRef(-1);
    const phaseRef = useRef(phase);
    const snowVisibleRef = useRef(true);
    // Elements that fade or move with the camera progress, styled directly
    // (see applyProgress) on both desktop scroll and mobile video playback.
    const heroRef = useRef<HTMLElement>(null);
    const insideRef = useRef<HTMLElement>(null);
    const insideBarRef = useRef<HTMLElement>(null);
    const insideFootRef = useRef<HTMLDivElement>(null);
    const insideEmptyRef = useRef<HTMLDivElement>(null);
    const floorSceneRef = useRef<HTMLDivElement>(null);
    const vignetteRef = useRef<HTMLDivElement>(null);
    const railFillRef = useRef<HTMLDivElement>(null);
    const snowRef = useRef<HTMLCanvasElement>(null);
    const appliedRef = useRef({
        hero: -1,
        floor: -1,
        hud: -1,
        vig: -1,
        fill: -1,
        snow: -1,
    });

    const mobileMode = narrow;
    const mobileModeRef = useRef(mobileMode);
    mobileModeRef.current = mobileMode;
    const isHero = mobileMode ? mobileStage === "idle" : phase.hero;
    const isInside = mobileMode ? mobileStage === "inside" : phase.inside;
    // The snow's requestAnimationFrame loop is the page's one permanent
    // animation, so it stops whenever nothing can see it: behind an open
    // case, in the flat list (where its canvas is never even mounted), and
    // -- in useSnow itself -- with the tab in the background.
    const snowActive = snowVisible && !flat && selectedIndex === null;

    const mobileVideoUrl =
        manifest?.mobileVideo && !mobileVideoFailed
            ? formatAssetUrl(manifest, manifest.mobileVideo)
            : null;
    const mobileVideoOutUrl =
        manifest?.mobileVideoOut && !mobileVideoFailed
            ? formatAssetUrl(manifest, manifest.mobileVideoOut)
            : null;
    const mobilePosterUrl = manifest?.mobilePoster
        ? formatAssetUrl(manifest, manifest.mobilePoster)
        : manifest
          ? formatFrameUrl(manifest, 1)
          : undefined;
    const mobileInsideUrl = manifest?.mobileInside
        ? formatAssetUrl(manifest, manifest.mobileInside)
        : manifest
          ? formatFrameUrl(manifest, manifest.frameCount)
          : undefined;

    const mobileCrop = useMemo<SnowCrop | null>(() => {
        if (!mobileMode || !manifest?.mobileVideo) return null;
        return {
            width: manifest.mobileWidth ?? 540,
            height: manifest.mobileHeight ?? 956,
            cropX0: manifest.mobileCropX0 ?? 662,
        };
    }, [mobileMode, manifest]);

    useSnow(snowRef, snowActive, reducedMotion, mobileCrop);

    // Pre-decode the crisp inside-sack still as soon as its URL is known so
    // it paints on the very first frame when the mobile zoom lands (no decode
    // gap that could expose layers underneath).
    useEffect(() => {
        if (!mobileMode || !mobileInsideUrl) return;
        const img = insideImgRef.current;
        if (!img) return;
        const decode = () => {
            void img.decode?.().catch(() => {});
        };
        if (img.complete) decode();
        else img.addEventListener("load", decode, { once: true });
        return () => img.removeEventListener("load", decode);
    }, [mobileMode, mobileInsideUrl]);

    // Tells the page-level CSS (footer, tab-bar padding, nav-scrim) this page
    // is active, and whether we are inside the sack. See Event.css.
    useEffect(() => {
        const root = document.documentElement;
        root.dataset.hotte = flat ? "flat" : isInside ? "inside" : "outside";
    }, [isInside, flat]);
    useEffect(
        () => () => {
            delete document.documentElement.dataset.hotte;
        },
        [],
    );

    // Switching views: the choice is remembered, any open case goes back in
    // the sack, and the page starts again at the top -- the ride's camera
    // back at the witch, the flat list at its hero band. The camera refs are
    // reset here rather than in the effect below so that the one re-stamps
    // the (just remounted) moving elements at a progress that is already 0.
    const changeMode = useCallback((next: ViewMode) => {
        writeViewMode(next);
        setMode(next);
    }, []);

    const appliedModeRef = useRef(mode);
    useEffect(() => {
        if (appliedModeRef.current === mode) return;
        appliedModeRef.current = mode;
        stopShuffle();
        setSelectedIndex(null);
        setMobileStage("idle");
        targetProgressRef.current = 0;
        displayProgressRef.current = 0;
        lastProgressRef.current = 0;
        window.scrollTo(0, 0);
    }, [mode, stopShuffle]);

    useEffect(() => {
        const mq = window.matchMedia(REDUCED_MOTION_QUERY);
        const onChange = (e: MediaQueryListEvent) =>
            setReducedMotion(e.matches);
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, []);

    useEffect(() => {
        const mq = window.matchMedia(NARROW_QUERY);
        const onChange = (e: MediaQueryListEvent) => setNarrow(e.matches);
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, []);

    useEffect(() => {
        let alive = true;
        fetch(MANIFEST_URL)
            .then((r) => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json() as Promise<HotteManifest>;
            })
            .then((m) => {
                if (!alive) return;
                blobsRef.current = new Array(m.frameCount).fill(null);
                failedRef.current.clear();
                setMobileVideoFailed(false);
                setManifest(m);
            })
            .catch(() => {
                if (alive) setManifestMissing(true);
            });
        return () => {
            alive = false;
        };
    }, []);

    // Paint progress p: the exact frame at full resolution when decoded,
    // else the exact frame at preview resolution (always there once
    // loaded, so a fast scroll never jumps), else the nearest one we have.
    const drawProgress = useCallback((p: number, force = false) => {
        const canvas = canvasRef.current;
        const count = blobsRef.current.length;
        if (!canvas || count === 0) return;
        const fulls = bitmapsRef.current;
        const previews = previewsRef.current;

        const target = clamp(Math.round(p * (count - 1)), 0, count - 1);
        let chosen = -1;
        let bitmap = fulls.get(target) ?? previews[target] ?? undefined;
        if (bitmap) chosen = target;
        for (let dist = 1; dist < count && !bitmap; dist += 1) {
            for (const i of [target - dist, target + dist]) {
                const b = fulls.get(i) ?? previews[i] ?? undefined;
                if (b) {
                    bitmap = b;
                    chosen = i;
                    break;
                }
            }
        }
        if (!bitmap) return;
        if (!force && bitmap === lastDrawnRef.current) return;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const cw = canvas.width;
        const ch = canvas.height;
        const iw = bitmap.width;
        const ih = bitmap.height;
        if (!cw || !ch || !iw || !ih) return;

        // Cover-fit; on narrow viewports the crop follows the sack.
        const scale = Math.max(cw / iw, ch / ih);
        const drawW = iw * scale;
        const drawH = ih * scale;
        const dx = clamp((cw - drawW) * focusXAt(p), cw - drawW, 0);
        const dy = (ch - drawH) * 0.5;
        ctx.drawImage(bitmap, dx, dy, drawW, drawH);
        lastDrawnFrameRef.current = chosen;
        lastDrawnRef.current = bitmap;
    }, []);

    // One decode queue, at most MAX_DECODES in flight, off the main thread
    // (createImageBitmap on a Blob). In order: the frame wanted now at full
    // resolution, then previews of every frame nearest-first (ahead of the
    // scroll before behind), then full resolution around the wanted frame.
    // Full-resolution work only while the scroll rests (SETTLE_MS).
    // Full-resolution bitmaps outside that window are freed.
    const pump = useCallback(() => {
        if (unmountedRef.current || mobileMode || flat) return;
        decoderRef.current ??= makeFrameDecoder();
        const decoder = decoderRef.current;
        const center = wantedFrameRef.current;
        const blobs = blobsRef.current;
        const fulls = bitmapsRef.current;
        const previews = previewsRef.current;
        const pending = pendingRef.current;
        const failed = failedRef.current;
        const reach = BITMAP_WINDOW_WIDE;
        for (const [i, b] of fulls) {
            if (Math.abs(i - center) > reach + 2) {
                b.close();
                fulls.delete(i);
            }
        }
        const dir = directionRef.current;
        const cost = (i: number) =>
            Math.abs(i - center) * ((i - center) * dir >= 0 ? 1 : 2);
        const byCloseness = (list: number[]) =>
            list.sort((a, b) => cost(a) - cost(b));

        while (pending.size < MAX_DECODES) {
            let job: { i: number; full: boolean } | null = null;
            // At rest: no scroll event for SETTLE_MS and the eased picture
            // has caught up with the scroll.
            const resting =
                !scrollingRef.current &&
                Math.abs(
                    targetProgressRef.current - displayProgressRef.current,
                ) < 0.002;
            if (
                resting &&
                blobs[center] &&
                !fulls.has(center) &&
                !pending.has(`f${center}`) &&
                !failed.has(`f${center}`)
            ) {
                job = { i: center, full: true };
            }
            if (!job) {
                const missing: number[] = [];
                for (let i = 0; i < blobs.length; i += 1) {
                    if (
                        blobs[i] &&
                        !previews[i] &&
                        !pending.has(`p${i}`) &&
                        !failed.has(`p${i}`)
                    )
                        missing.push(i);
                }
                const next = byCloseness(missing)[0];
                if (next !== undefined) job = { i: next, full: false };
            }
            if (!job && resting) {
                const missing: number[] = [];
                for (let i = center - reach; i <= center + reach; i += 1) {
                    if (
                        blobs[i] &&
                        !fulls.has(i) &&
                        !pending.has(`f${i}`) &&
                        !failed.has(`f${i}`)
                    )
                        missing.push(i);
                }
                const next = byCloseness(missing)[0];
                if (next !== undefined) job = { i: next, full: true };
            }
            if (!job) return;

            const { i, full } = job;
            const blob = blobs[i];
            if (!blob) return;
            const key = `${full ? "f" : "p"}${i}`;
            pending.add(key);
            decoder
                .decode(blob, full ? null : PREVIEW_WIDTH)
                .then((b) => {
                    pending.delete(key);
                    if (unmountedRef.current) {
                        b.close();
                        return;
                    }
                    const want = wantedFrameRef.current;
                    if (full) {
                        if (Math.abs(i - want) > reach + 2) {
                            b.close();
                        } else {
                            fulls.set(i, b);
                        }
                    } else {
                        previews[i] = b;
                    }
                    // Redraw if this is better than what is on screen: the
                    // exact frame, or a closer one.
                    const drawn = lastDrawnFrameRef.current;
                    if (
                        drawn < 0 ||
                        Math.abs(i - want) < Math.abs(drawn - want) ||
                        (i === drawn && full)
                    ) {
                        drawProgress(displayProgressRef.current, true);
                    }
                    pumpRef.current();
                })
                .catch(() => {
                    pending.delete(key);
                    failed.add(key);
                    pumpRef.current();
                });
        }
    }, [drawProgress, mobileMode, flat]);
    const pumpRef = useRef(pump);
    pumpRef.current = pump;

    // The scroll moved: decode toward the frame it is heading to.
    const syncBitmaps = useCallback(
        (center: number) => {
            const prev = wantedFrameRef.current;
            if (center !== prev) directionRef.current = center > prev ? 1 : -1;
            wantedFrameRef.current = center;
            pump();
        },
        [pump],
    );

    // Desktop only: download the 96 frames (compressed) in an order that gives
    // a usable scrub early. Mobile plays a single small MP4 instead.
    useEffect(() => {
        // Nothing of the frame sequence is fetched for the flat list: it
        // shows a single still instead of the 96 frames.
        if (!manifest || mobileMode || flat) return;
        let cancelled = false;
        const total = manifest.frameCount;
        const seen = new Set<number>();
        const order: number[] = [];
        const push = (idx: number) => {
            if (idx >= 0 && idx < total && !seen.has(idx)) {
                seen.add(idx);
                order.push(idx);
            }
        };
        push(0);
        push(total - 1);
        for (let i = 0; i < total; i += 6) push(i);
        for (let i = 0; i < total; i += 2) push(i);
        for (let i = 0; i < total; i += 1) push(i);

        let cursor = 0;
        let loaded = blobsRef.current.filter(Boolean).length;
        setLoadedCount(loaded);
        const loadOne = async (idx: number) => {
            if (blobsRef.current[idx]) {
                pump();
                return;
            }
            const r = await fetch(formatFrameUrl(manifest, idx + 1)).catch(
                () => null,
            );
            const blob = r?.ok ? await r.blob().catch(() => null) : null;
            if (cancelled || !blob) return;
            blobsRef.current[idx] = blob;
            loaded += 1;
            if (loaded % 8 === 0 || loaded === total) setLoadedCount(loaded);
            pump();
        };
        const worker = async () => {
            while (!cancelled && cursor < order.length) {
                const idx = order[cursor];
                cursor += 1;
                if (idx !== undefined) await loadOne(idx);
            }
        };
        void Promise.all(Array.from({ length: 6 }, () => worker()));
        return () => {
            cancelled = true;
        };
    }, [manifest, mobileMode, flat, pump]);

    useEffect(() => {
        const fulls = bitmapsRef.current;
        const previews = previewsRef.current;
        unmountedRef.current = false;
        return () => {
            unmountedRef.current = true;
            decoderRef.current?.close();
            decoderRef.current = null;
            for (const b of fulls.values()) b.close();
            fulls.clear();
            for (const b of previews) b?.close();
            previews.length = 0;
        };
    }, []);

    // Desktop canvas backing store follows the stage size, up to the frames'
    // native resolution.
    useEffect(() => {
        if (mobileMode || flat) return;
        const stage = stageRef.current;
        const canvas = canvasRef.current;
        if (!stage || !canvas) return;
        const syncSize = () => {
            // No sharper than the frames themselves: past their native size
            // the extra pixels are only upscaling, and filling them costs on
            // every scroll frame (a 1440 px retina screen would be 2880 px).
            const cover = Math.max(
                stage.clientWidth / FRAME_W,
                stage.clientHeight / FRAME_H,
            );
            const dpr = clamp(1 / cover, 1, window.devicePixelRatio || 1);
            const w = Math.max(1, Math.round(stage.clientWidth * dpr));
            const h = Math.max(1, Math.round(stage.clientHeight * dpr));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
                drawProgress(displayProgressRef.current, true);
            }
        };
        syncSize();
        const ro = new ResizeObserver(syncSize);
        ro.observe(stage);
        return () => ro.disconnect();
    }, [drawProgress, mobileMode, flat]);

    // Apply a progress value p in [0, 1] directly to the elements that move
    // with the camera (hero, snow, vignette, 3D DVD floor, and inside HUD).
    // Drives both desktop scroll and 60fps mobile video playback with zero
    // React re-renders.
    const applyProgress = useCallback((p: number, force = false) => {
        const applied = appliedRef.current;
        if (force) {
            applied.hero = -1;
            applied.floor = -1;
            applied.hud = -1;
            applied.vig = -1;
            applied.fill = -1;
            applied.snow = -1;
        }
        lastProgressRef.current = p;

        const hero = Math.round(clamp(1 - p / 0.18, 0, 1) * 1000) / 1000;
        if (hero !== applied.hero) {
            applied.hero = hero;
            const el = heroRef.current;
            if (el) {
                el.style.opacity = String(hero);
                el.style.transform = `translateY(${((1 - hero) * 24).toFixed(1)}px)`;
                el.style.visibility = hero > 0 ? "visible" : "hidden";
            }
        }

        const vig =
            Math.round((0.25 + smoothstep((p - 0.36) / 0.52) * 0.75) * 1000) /
            1000;
        if (vig !== applied.vig) {
            applied.vig = vig;
            vignetteRef.current?.style.setProperty("opacity", String(vig));
        }

        // Camera-locked 3D DVD floor emergence: starts right as the camera
        // crosses the sack lip (~52%) and zooms/centers/tilts in lockstep
        // with the circular linen floor until landing (~94%).
        const floorKey = Math.round(clamp((p - 0.5) / 0.44, 0, 1) * 1000);
        if (floorKey !== applied.floor) {
            applied.floor = floorKey;
            const floorEl = floorSceneRef.current;
            if (floorEl) {
                const zoom = easeOutCubic((p - 0.5) / 0.44);
                const alpha = smoothstep((p - 0.52) / 0.24);
                const isMob = mobileModeRef.current;
                const scaleMin = isMob ? 0.46 : 0.54;
                const txMax = isMob ? 12 : 4;
                const tyMax = isMob ? 5 : 2;
                const scale = scaleMin + (1 - scaleMin) * zoom;
                const tx = (1 - zoom) * txMax;
                const ty = (1 - zoom) * tyMax;
                const tilt = 47 + (1 - zoom) * 12;
                floorEl.style.opacity = alpha.toFixed(3);
                floorEl.style.transform = `translate3d(${tx.toFixed(2)}%, ${ty.toFixed(2)}%, 0) scale(${scale.toFixed(4)})`;
                floorEl.style.setProperty(
                    "--floor-tilt",
                    `${tilt.toFixed(2)}deg`,
                );
            }
        }

        // UI chrome (header bar, footer, empty state) glides in gently once
        // the camera finishes landing so it stays distinct from the 3D pile.
        const hud = Math.round(smoothstep((p - 0.74) / 0.2) * 1000) / 1000;
        if (hud !== applied.hud) {
            applied.hud = hud;
            const bar = insideBarRef.current;
            if (bar) {
                bar.style.opacity = String(hud);
                bar.style.transform = `translateY(${((1 - hud) * -14).toFixed(1)}px)`;
            }
            const foot = insideFootRef.current;
            if (foot) {
                foot.style.opacity = String(hud);
                foot.style.transform = `translateY(${((1 - hud) * 14).toFixed(1)}px)`;
            }
            const empty = insideEmptyRef.current;
            if (empty) {
                empty.style.opacity = String(hud);
                empty.style.transform = `translateY(${((1 - hud) * 18).toFixed(1)}px)`;
            }
        }

        // The snow streams past toward the sack and fades as the camera
        // closes in.
        const snow = Math.round(clamp(1 - p / 0.4, 0, 1) * 1000) / 1000;
        if (snow !== applied.snow) {
            applied.snow = snow;
            const active = snow > 0;
            if (active !== snowVisibleRef.current) {
                snowVisibleRef.current = active;
                setSnowVisible(active);
            }
            const el = snowRef.current;
            if (el) {
                el.style.opacity = String(snow);
                el.style.transform = `scale(${(1 + (1 - snow) * 1.6).toFixed(3)})`;
            }
        }
        const fill = Math.round(p * 200) / 200;
        if (fill !== applied.fill) {
            applied.fill = fill;
            railFillRef.current?.style.setProperty(
                "transform",
                `scaleY(${fill})`,
            );
        }
        const next = phaseAt(p);
        const prev = phaseRef.current;
        if (
            next.hero !== prev.hero ||
            next.inside !== prev.inside ||
            next.witch !== prev.witch
        ) {
            phaseRef.current = next;
            setPhase(next);
        }
    }, []);

    // Desktop scroll -> eased progress -> canvas + CSS, on animation frames.
    useEffect(() => {
        if (reducedMotion || mobileMode || flat) return;
        const computeScrollProgress = () => {
            const runway = runwayRef.current;
            if (!runway) return 0;
            const rect = runway.getBoundingClientRect();
            const scrollable = Math.max(
                1,
                runway.offsetHeight - window.innerHeight,
            );
            return clamp(-rect.top / scrollable, 0, 1);
        };

        let settleTimer = 0;
        let rafId = 0;
        const tick = () => {
            rafId = 0;
            const target = targetProgressRef.current;
            const cur = displayProgressRef.current;
            const diff = target - cur;
            const next = Math.abs(diff) < 0.0005 ? target : cur + diff * 0.18;
            displayProgressRef.current = next;
            drawProgress(next);
            applyProgress(next);
            if (next !== target) rafId = requestAnimationFrame(tick);
            // Caught up: the sharp frames can be decoded now (if the scroll
            // has also rested).
            else pumpRef.current();
        };
        const onScroll = () => {
            targetProgressRef.current = computeScrollProgress();
            // Full-resolution decodes wait until the scroll rests (see pump).
            scrollingRef.current = true;
            window.clearTimeout(settleTimer);
            settleTimer = window.setTimeout(() => {
                scrollingRef.current = false;
                pumpRef.current();
            }, SETTLE_MS);
            // Decode toward where the scroll is going, not where the eased
            // picture still is.
            syncBitmaps(
                frameIndex(targetProgressRef.current, blobsRef.current.length),
            );
            if (!rafId) rafId = requestAnimationFrame(tick);
        };
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll, { passive: true });
        return () => {
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("resize", onScroll);
            if (rafId) cancelAnimationFrame(rafId);
            window.clearTimeout(settleTimer);
        };
    }, [
        drawProgress,
        applyProgress,
        syncBitmaps,
        reducedMotion,
        mobileMode,
        flat,
    ]);

    // Sync layout progress when switching between mobile and desktop modes,
    // and when coming back from the flat list (the moving elements have just
    // remounted, and the refs above were reset to 0).
    useEffect(() => {
        if (flat) return;
        if (mobileMode) {
            window.scrollTo(0, 0);
            if (mobileStage === "idle") applyProgress(0, true);
            else if (mobileStage === "inside") applyProgress(1, true);
        } else {
            applyProgress(displayProgressRef.current, true);
        }
    }, [flat, mobileMode, mobileStage, applyProgress]);

    // 60fps progress loop while a mobile zoom video is playing, so the 3D DVD
    // floor zooms, tilts, and emerges in exact lockstep with the baked video
    // (and recedes identically in reverse on exit).
    useEffect(() => {
        if (!mobileMode || flat) return;
        if (mobileStage !== "zooming-in" && mobileStage !== "zooming-out") {
            return;
        }
        let rafId = 0;
        const tick = () => {
            rafId = 0;
            if (mobileStage === "zooming-in") {
                const v = videoInRef.current;
                if (v && v.duration > 0) {
                    const p = clamp(v.currentTime / v.duration, 0, 1);
                    applyProgress(p);
                    if (p >= 0.94 || v.ended) {
                        applyProgress(1);
                        setMobileStage("inside");
                        return;
                    }
                }
            } else {
                const v = videoOutRef.current;
                if (v && v.duration > 0) {
                    const frac = clamp(v.currentTime / v.duration, 0, 1);
                    applyProgress(1 - frac);
                    if (frac >= 0.95 || v.ended) {
                        applyProgress(0);
                        setMobileStage("idle");
                        return;
                    }
                }
            }
            rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
        return () => {
            if (rafId) cancelAnimationFrame(rafId);
        };
    }, [flat, mobileMode, mobileStage, applyProgress]);

    const jumpTo = (p: number) => {
        targetProgressRef.current = p;
        displayProgressRef.current = p;
        syncBitmaps(frameIndex(p, blobsRef.current.length));
        drawProgress(p, true);
        applyProgress(p);
    };

    // Quietly rewind finished videos ONLY after their layer is completely
    // hidden behind an opaque still, so frame 0 can never flash.
    useEffect(() => {
        if (!mobileMode) return;
        if (mobileStage === "inside") {
            const id = window.setTimeout(() => {
                const v = videoInRef.current;
                if (v) {
                    v.pause();
                    v.currentTime = 0;
                }
            }, 520);
            return () => window.clearTimeout(id);
        }
        if (mobileStage === "idle") {
            const id = window.setTimeout(() => {
                for (const v of [videoOutRef.current, videoInRef.current]) {
                    if (v) {
                        v.pause();
                        if (v.currentTime > 0.02) v.currentTime = 0;
                    }
                }
            }, 460);
            return () => window.clearTimeout(id);
        }
    }, [mobileMode, mobileStage]);

    const handleMobileEnter = () => {
        const video = videoInRef.current;
        if (reducedMotion || !mobileVideoUrl || !video) {
            hasEnteredRef.current = true;
            applyProgress(1, true);
            setMobileStage("inside");
            return;
        }
        // First visit gets the full 2.67s zoom; repeat visits dive in briskly.
        video.playbackRate = hasEnteredRef.current ? 1.75 : 1;
        hasEnteredRef.current = true;
        if (video.currentTime > 0.05) video.currentTime = 0;
        applyProgress(0, true);
        setMobileStage("zooming-in");
        void video.play().catch(() => {
            applyProgress(1, true);
            setMobileStage("inside");
        });
    };

    const handleMobileExit = () => {
        setSelectedIndex(null);
        const video = videoOutRef.current;
        if (reducedMotion || !mobileVideoOutUrl || !video) {
            applyProgress(0, true);
            setMobileStage("idle");
            return;
        }
        if (video.currentTime > 0.05) video.currentTime = 0;
        applyProgress(1, true);
        setMobileStage("zooming-out");
        void video.play().catch(() => {
            applyProgress(0, true);
            setMobileStage("idle");
        });
    };

    const handleVideoInEnded = () => {
        if (mobileStage === "zooming-in") {
            applyProgress(1);
            setMobileStage("inside");
        }
    };

    const handleVideoOutEnded = () => {
        if (mobileStage === "zooming-out") {
            applyProgress(0);
            setMobileStage("idle");
        }
    };

    const handleVideoError = () => {
        setMobileVideoFailed(true);
        if (mobileStage === "zooming-in") {
            applyProgress(1, true);
            setMobileStage("inside");
        } else if (mobileStage === "zooming-out") {
            applyProgress(0, true);
            setMobileStage("idle");
        }
    };

    const scrollToEnd = (toInside: boolean) => {
        if (mobileMode) {
            if (toInside) handleMobileEnter();
            else handleMobileExit();
            return;
        }
        if (reducedMotion) {
            jumpTo(toInside ? 1 : 0);
            return;
        }
        const runway = runwayRef.current;
        if (!runway) return;
        const top = runway.offsetTop;
        const scrollable = Math.max(
            0,
            runway.offsetHeight - window.innerHeight,
        );
        window.scrollTo({
            top: toInside ? top + scrollable : top,
            behavior: "smooth",
        });
    };

    // Films: the live Plex playlist when configured, plus whatever members
    // dropped in the sack themselves; else an Effectbot saga (or recent
    // séances) as a stand-in.
    const hotteFilms = useMemo(() => {
        const base = hotteApi.state === "ready" ? hotteApi.data.films : [];
        const kept = base.filter(
            (f) => f.tmdbId === null || !removedIds.has(f.tmdbId),
        );
        const fresh = addedFilms.filter(
            (f) =>
                !(f.tmdbId !== null && removedIds.has(f.tmdbId)) &&
                !kept.some((k) => k.tmdbId === f.tmdbId),
        );
        return [...kept, ...fresh];
    }, [hotteApi, addedFilms, removedIds]);

    const hotteSource =
        hotteApi.state === "ready" ? hotteApi.data.source : "fallback";
    const playlistTitle =
        hotteApi.state === "ready" ? hotteApi.data.playlistTitle : null;
    // A sack with something in it always wins over the stand-in -- the
    // first flim a member drops in replaces the saga.
    const usingHotte =
        hotteFilms.length > 0 &&
        (hotteSource !== "fallback" || addedFilms.length > 0);
    const usingPlex = usingHotte && hotteSource === "plex";

    const { films, sourceLabel } = useMemo(() => {
        if (usingHotte) {
            return {
                films: hotteFilms,
                sourceLabel: usingPlex
                    ? (playlistTitle ?? "Playlist Plex")
                    : HOTTE_TITLE,
            };
        }
        if (fallbackSource !== "__recent__") {
            const saga = archive.sagas.find((s) => s.id === fallbackSource);
            if (saga) {
                const list = saga.films
                    .map((f) => archive.films[String(f.tmdbId)])
                    .filter((f): f is ApiFilm => Boolean(f))
                    .map(toEventFilm);
                if (list.length > 0) {
                    return {
                        films: list,
                        sourceLabel: `Saga · ${saga.name}`,
                    };
                }
            }
        }
        const seenIds = new Set<number>();
        const recent: ApiEventFilm[] = [];
        for (const s of archive.sessions) {
            if (s.tmdbId === null || seenIds.has(s.tmdbId)) continue;
            const f = archive.films[String(s.tmdbId)];
            if (!f?.posterUrl) continue;
            seenIds.add(s.tmdbId);
            recent.push(toEventFilm(f));
            if (recent.length >= 12) break;
        }
        return { films: recent, sourceLabel: "Séances récentes" };
    }, [
        usingHotte,
        usingPlex,
        hotteFilms,
        playlistTitle,
        fallbackSource,
        archive,
    ]);

    // Seen during the event (hotteSeen.ts): each flim's sheet -- the
    // day(s) and the names -- keyed like the floor. A flim with none
    // wears no seal.
    const seenByTmdb = useMemo(
        () => hotteSeenByTmdb(archive.sessions),
        [archive.sessions],
    );
    const seenSheets = useMemo(() => {
        const out = new Map<string, SeenSheetData>();
        for (const film of films) {
            if (film.tmdbId === null) continue;
            const viewers = seenByTmdb.get(film.tmdbId);
            if (viewers === undefined || viewers.length === 0) continue;
            const days: string[] = [];
            const named: Array<SeenSheetData["viewers"][number]> = [];
            for (const v of viewers) {
                const day = seenDay(v.watchedAt);
                if (!days.includes(day)) days.push(day);
                const name = archive.people[v.personId]?.name;
                if (name) named.push({ id: v.personId, name, day });
            }
            out.set(film.key, { days, viewers: named });
        }
        return out as ReadonlyMap<string, SeenSheetData>;
    }, [films, seenByTmdb, archive.people]);

    // The random pick: an unseen flim first (pickHotteIndex), drawn after a
    // short shuffle across the cases that slows down onto it, then opened
    // like any case. Read through a ref at the end so a flim dropped in or
    // taken out mid-shuffle can't open the wrong case.
    const filmsRef = useRef(films);
    filmsRef.current = films;
    const pickRandom = () => {
        if (picking) return;
        const keys = films.map((f) => f.key);
        const pick = pickHotteIndex(
            keys,
            new Set(seenSheets.keys()),
            lastPickRef.current,
        );
        if (pick === null) return;
        const pickKey = keys[pick] as string;
        lastPickRef.current = pickKey;
        const open = () => {
            const i = filmsRef.current.findIndex((f) => f.key === pickKey);
            if (i >= 0) setSelectedIndex(i);
        };
        if (reducedMotion) {
            open();
            return;
        }
        const beats = shuffleBeats(
            keys.length,
            pick,
            clamp(keys.length * 2, 6, 14),
        );
        setPicking(true);
        let s = 0;
        const step = () => {
            const beat = beats[s];
            if (beat === undefined) {
                pickTimerRef.current = null;
                lightCase(null);
                setPicking(false);
                open();
                return;
            }
            lightCase(keys[beat.index] ?? null);
            s += 1;
            pickTimerRef.current = window.setTimeout(
                step,
                s === beats.length ? beat.ms + PICK_HOLD_MS : beat.ms,
            );
        };
        step();
    };

    // What is really in the sack, so the picker can refuse a second copy.
    // Not `films`: the saga stand-in is not in the sack, and any of its
    // flims may still be dropped in.
    const existingTmdbIds = useMemo(() => {
        const ids = new Set<number>();
        for (const film of hotteFilms)
            if (film.tmdbId !== null) ids.add(film.tmdbId);
        return ids;
    }, [hotteFilms]);

    const handleAdded = useCallback(
        (film: ApiEventFilm) => {
            if (film.tmdbId !== null) {
                const id = film.tmdbId;
                setRemovedIds((prev) => {
                    if (!prev.has(id)) return prev;
                    const next = new Set(prev);
                    next.delete(id);
                    return next;
                });
            }
            setAddedFilms((prev) =>
                prev.some((f) => f.key === film.key) ? prev : [...prev, film],
            );
            setDroppingKeys((prev) => new Set(prev).add(film.key));
            const timer = window.setTimeout(
                () => landed(film.key),
                DROP_SAFETY_MS,
            );
            dropTimers.current = [...dropTimers.current, timer];
            onChanged?.();
        },
        [landed, onChanged],
    );

    const handleRemove = useCallback(
        (tmdbId: number) => {
            setSelectedIndex(null);
            removeHotteFilm(tmdbId)
                .then(() => {
                    setAddedFilms((prev) =>
                        prev.filter((f) => f.tmdbId !== tmdbId),
                    );
                    setRemovedIds((prev) => new Set(prev).add(tmdbId));
                    onChanged?.();
                })
                .catch(() => {
                    // It stays in the sack; nothing was taken out.
                });
        },
        [onChanged],
    );

    const canRemove = useCallback(
        (film: ApiEventFilm) =>
            typeof film.addedBy === "string" &&
            film.addedBy !== "" &&
            (admin || film.addedBy === viewerId),
        [admin, viewerId],
    );

    // Each film gets the case design closest to its poster's dominant
    // colour, and the edit menu swaps it for another; the chosen box
    // dresses both the case on the floor and the one in the modal.
    //
    // The server decides and stores that box (`event_hotte_boxes`), so it
    // is the same case in every browser, every tab and for every member.
    // Only a film it has no box for -- the stand-in saga, the demo site --
    // is handed to the sampling hook, so for a real sack not one poster
    // pixel is read in the browser: no CORS-cache race, no Firefox
    // getImageData() noise, and the right case on the very first paint.
    // The flat list draws no case, so it asks for no colours at all.
    const unlockedFilms = useMemo(
        () => films.filter((film) => film.boxIndex == null),
        [films],
    );
    const colorMatches = useFilmTombMap(flat ? NO_FILMS : unlockedFilms);
    const [histories, setHistories] = useState<
        Readonly<Record<string, BoxHistory>>
    >({});
    // A box a member changed this session, as the server stored it: it
    // keeps `Boîtier par défaut` right after closing and reopening the
    // case, without refetching the whole sack.
    const [savedBoxes, setSavedBoxes] = useState<
        Readonly<Record<string, number>>
    >({});

    const serverBoxOf = useCallback(
        (film: ApiEventFilm): number | null =>
            savedBoxes[film.key] ?? film.boxIndex ?? null,
        [savedBoxes],
    );

    const tombMap = useMemo(() => {
        const map = new Map<string, TombMatch>();
        for (const film of films) {
            const matched = colorMatches.get(film.key);
            // This session's choice first (an instant swap while it
            // saves, and what the back/forward steps walk), then the box
            // the server locked, then the browser's own match.
            const index =
                histories[film.key]?.current ??
                savedBoxes[film.key] ??
                film.boxIndex ??
                undefined;
            const design =
                index === undefined ? undefined : TOMB_BY_INDEX.get(index);
            if (design === undefined) {
                if (matched !== undefined) map.set(film.key, matched);
                continue;
            }
            map.set(film.key, {
                design,
                color: matched?.color ?? lockedBoxColor(film, design),
                distance: matched?.distance ?? 0,
            });
        }
        return map;
    }, [films, colorMatches, histories, savedBoxes]);

    // A member's choice is stored for everybody, not just for their tab.
    // `undefined` is the matched default, which the server stores by
    // clearing the override. A film with no server box (the stand-in
    // saga), or a viewer who isn't signed in, keeps it local.
    const persistBox = useCallback(
        (film: ApiEventFilm, next: number | undefined) => {
            const target = film.defaultBoxIndex;
            if (viewerId === null || target == null) return;
            // Shown at once -- stepping back onto the default has no
            // history entry of its own to render from -- then confirmed
            // by whatever the server ended up storing.
            setSavedBoxes((prev) => ({ ...prev, [film.key]: next ?? target }));
            setHotteFilmBox(film.key, next ?? null)
                .then((res) => {
                    setSavedBoxes((prev) => ({
                        ...prev,
                        [film.key]: res.boxIndex,
                    }));
                })
                .catch(() => {
                    // The box stays as chosen here; nothing was stored.
                });
        },
        [viewerId],
    );

    const stepBox = useCallback(
        (film: ApiEventFilm, step: (h: BoxHistory) => BoxHistory) => {
            const current = histories[film.key] ?? EMPTY_HISTORY;
            const next = step(current);
            if (next === current) return;
            setHistories((prev) => ({ ...prev, [film.key]: next }));
            persistBox(film, next.current);
        },
        [histories, persistBox],
    );

    // "Boîtier par défaut" also clears a stored override that this
    // session never touched, so it always puts the matched box back.
    const resetBox = useCallback(
        (film: ApiEventFilm) => {
            const current = histories[film.key] ?? EMPTY_HISTORY;
            const next = historyReset(current);
            if (next !== current) {
                setHistories((prev) => ({ ...prev, [film.key]: next }));
            }
            persistBox(film, undefined);
        },
        [histories, persistBox],
    );

    // A new box is drawn from the designs no other film is wearing, so a
    // reroll reads as a different case rather than a near-duplicate.
    const rerollDesign = useCallback(
        (film: ApiEventFilm) => {
            const current = tombMap.get(film.key)?.design.index;
            const taken = new Set<number>();
            for (const f of films) {
                const idx = tombMap.get(f.key)?.design.index;
                if (f.key !== film.key && idx !== undefined) taken.add(idx);
            }
            const others = TOMB_CATALOG.filter((d) => d.index !== current);
            const fresh = others.filter((d) => !taken.has(d.index));
            const pool = fresh.length > 0 ? fresh : others;
            const pick = pool[Math.floor(Math.random() * pool.length)];
            if (!pick) return;
            stepBox(film, (h) => historyPush(h, pick.index));
        },
        [films, tombMap, stepBox],
    );

    useEffect(() => {
        if (selectedIndex !== null && pickTimerRef.current !== null)
            stopShuffle();
    }, [selectedIndex, stopShuffle]);

    const selectedFilm =
        selectedIndex === null ? undefined : films[selectedIndex];
    const boxControls = useMemo<BoxControls>(() => {
        const film = selectedFilm;
        const h =
            (film === undefined ? undefined : histories[film.key]) ??
            EMPTY_HISTORY;
        const noop = () => {};
        const storedBox = film === undefined ? null : serverBoxOf(film);
        const storedDefault = film?.defaultBoxIndex ?? null;
        return {
            reroll: film === undefined ? noop : () => rerollDesign(film),
            back: film === undefined ? noop : () => stepBox(film, historyBack),
            forward:
                film === undefined ? noop : () => stepBox(film, historyForward),
            reset: film === undefined ? noop : () => resetBox(film),
            canGoBack: h.past.length > 0,
            canGoForward: h.future.length > 0,
            canReset:
                h.current !== undefined ||
                (storedBox !== null &&
                    storedDefault !== null &&
                    storedBox !== storedDefault),
        };
    }, [selectedFilm, histories, serverBoxOf, rerollDesign, stepBox, resetBox]);
    const hasFilms = films.length > 0;

    // Re-stamp camera progress whenever the floor or empty placeholder swaps
    // in (e.g. async Plex load completing while already inside the sack).
    useEffect(() => {
        void hasFilms;
        applyProgress(lastProgressRef.current, true);
    }, [hasFilms, applyProgress]);

    const floor = useMemo(
        () => floorShapeFor(narrow ? FLOOR_NARROW : FLOOR_WIDE, films.length),
        [narrow, films.length],
    );
    const spots = useMemo(() => scatterLayout(films, floor), [films, floor]);
    const maxLevel = useMemo(
        () => spots.reduce((hi, s) => Math.max(hi, s.level), 0),
        [spots],
    );

    const loadPct =
        manifest && manifest.frameCount > 0
            ? Math.round((loadedCount / manifest.frameCount) * 100)
            : 0;

    // The flat list's hero still. Both of these already exist in the render
    // the ride scrubs (manifest.json): frame 1 is the ride's own first
    // frame at 1920x956, and mobilePoster is that same frame pre-cropped to
    // 540x956 for a portrait screen. One request either way, and the
    // desktop crop (--hotte-flat-focus in Event.css) is FOCUS_KEYS' own
    // 72% so the flat hero frames the witch exactly as the ride does.
    const flatHeroUrl = manifest
        ? narrow && manifest.mobilePoster
            ? formatAssetUrl(manifest, manifest.mobilePoster)
            : formatFrameUrl(manifest, 1)
        : undefined;

    const scrollToFlatList = () => {
        document.getElementById(FLAT_LIST_ID)?.scrollIntoView({
            behavior: reducedMotion ? "auto" : "smooth",
            block: "start",
        });
    };

    // The bar's two halves, shared by the ride's inside bar and the flat
    // list's: the same kicker, the same title, the same picker and the same
    // admin-only Aperçu select, written once.
    const insideHeading = (
        <div className="hotte-inside__heading">
            <span className="hotte-inside__kicker mono">
                Édition 2026 · Dans la hotte · {films.length} DVD
            </span>
            <h2 className="hotte-inside__title">{sourceLabel}</h2>
        </div>
    );

    const canPick = films.length > 1;
    const insideControls =
        viewerId !== null || (admin && !usingHotte) || canPick ? (
            <div className="hotte-inside__controls">
                {viewerId !== null && (
                    <HotteFilmAdder
                        existingTmdbIds={existingTmdbIds}
                        onAdded={handleAdded}
                    />
                )}
                {canPick && (
                    <button
                        type="button"
                        className="hotte-pick mono"
                        aria-label={PICK_ARIA}
                        title={PICK_ARIA}
                        aria-disabled={picking}
                        data-picking={picking}
                        onClick={pickRandom}
                    >
                        <DiceIcon />
                        <span>{PICK_LABEL}</span>
                    </button>
                )}
                {admin && !usingHotte && (
                    <label className="hotte-source-pill mono">
                        <span>Aperçu :</span>
                        <select
                            className="hotte-source-select"
                            value={fallbackSource}
                            onChange={(e) => {
                                setSelectedIndex(null);
                                setFallbackSource(e.target.value);
                            }}
                        >
                            {archive.sagas
                                .filter((s) => s.films.length > 0)
                                .map((s) => (
                                    <option key={s.id} value={s.id}>
                                        Saga · {s.name} ({s.films.length})
                                    </option>
                                ))}
                            <option value="__recent__">Séances récentes</option>
                        </select>
                    </label>
                )}
            </div>
        ) : null;

    // ---- The flat list ---------------------------------------------
    // An ordinary document: a hero band with the artwork still, then the
    // sack as a grid of posters. No runway, no sticky stage, no snow
    // canvas, no perspective and no backdrop-filter anywhere in it.
    if (flat) {
        return (
            <main className="hotte-page hotte-page--2d">
                <HotteViewToggle mode={mode} onChange={changeMode} />

                <section className="hotte-2d-hero">
                    {flatHeroUrl ? (
                        <img
                            className="hotte-2d-hero__art"
                            src={flatHeroUrl}
                            alt=""
                            decoding="async"
                        />
                    ) : (
                        <div className="hotte-fallback-bg" aria-hidden />
                    )}
                    <div className="hotte-2d-hero__scrim" aria-hidden />
                    <div className="hotte-2d-hero__inner">
                        <HotteHeroCopy artist={artist} linked />
                        <div className="hotte-hero__actions">
                            <button
                                type="button"
                                className="hotte-enter-btn"
                                onClick={scrollToFlatList}
                            >
                                Entrer dans la hotte ↓
                            </button>
                        </div>
                    </div>
                </section>

                <section className="hotte-2d-sack" id={FLAT_LIST_ID}>
                    <header className="hotte-inside__bar hotte-inside__bar--flat">
                        {insideHeading}
                        {insideControls}
                    </header>

                    {films.length === 0 ? (
                        <div className="hotte-inside__empty hotte-inside__empty--flat">
                            La hotte est encore vide pour l&apos;instant.
                        </div>
                    ) : (
                        <ul className="hotte-2d-grid">
                            {films.map((film, i) => {
                                const dropping = droppingKeys.has(film.key);
                                return (
                                    <li key={film.key}>
                                        <button
                                            type="button"
                                            className={
                                                dropping
                                                    ? "hotte-2d-card hotte-2d-card--dropping"
                                                    : "hotte-2d-card"
                                            }
                                            onAnimationEnd={(e) => {
                                                if (
                                                    e.target === e.currentTarget
                                                )
                                                    landed(film.key);
                                            }}
                                            onClick={() => setSelectedIndex(i)}
                                            aria-label={`Sortir le DVD ${film.title}${film.year ? ` (${film.year})` : ""}`}
                                            data-film-key={film.key}
                                            data-seen={seenSheets.has(film.key)}
                                        >
                                            <span className="hotte-2d-card__poster">
                                                {film.posterUrl ? (
                                                    <img
                                                        src={film.posterUrl}
                                                        alt=""
                                                        loading="lazy"
                                                        decoding="async"
                                                    />
                                                ) : null}
                                                {/* A folded yellow corner,
                                                    drawn in CSS and carrying
                                                    no words of its own: this
                                                    flim came with a note, and
                                                    the note is read by opening
                                                    it. */}
                                                {film.justification ? (
                                                    <span
                                                        className="hotte-2d-card__note"
                                                        aria-hidden
                                                    />
                                                ) : null}
                                                {seenSheets.has(film.key) ? (
                                                    <SeenSeal className="hotte-2d-card__seal" />
                                                ) : null}
                                            </span>
                                            <span className="hotte-2d-card__caption">
                                                <span className="hotte-2d-card__title">
                                                    {film.title}
                                                </span>
                                                {film.year ? (
                                                    <span className="hotte-2d-card__year mono">
                                                        {film.year}
                                                    </span>
                                                ) : null}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                {selectedIndex !== null && (
                    <FlatShowcaseModal
                        films={films}
                        index={selectedIndex}
                        onSelect={setSelectedIndex}
                        onClose={() => setSelectedIndex(null)}
                        people={archive.people}
                        seenSheets={seenSheets}
                        canRemove={canRemove}
                        onRemove={handleRemove}
                    />
                )}
            </main>
        );
    }

    return (
        <main
            className={`hotte-page${mobileMode ? " hotte-page--mobile" : ""}`}
            data-mobile-stage={mobileMode ? mobileStage : undefined}
        >
            <HotteViewToggle mode={mode} onChange={changeMode} />
            <div
                className={`hotte-runway${mobileMode ? " hotte-runway--static" : ""}`}
                ref={runwayRef}
            >
                <div className="hotte-stage" ref={stageRef}>
                    {manifestMissing ? (
                        <div className="hotte-fallback-bg" aria-hidden />
                    ) : mobileMode ? (
                        <>
                            {mobilePosterUrl ? (
                                <img
                                    className="hotte-still hotte-still--outside"
                                    src={mobilePosterUrl}
                                    alt=""
                                />
                            ) : (
                                <div
                                    className="hotte-fallback-bg"
                                    aria-hidden
                                />
                            )}
                            {mobileVideoUrl && (
                                <video
                                    ref={videoInRef}
                                    className="hotte-video hotte-video--in"
                                    src={mobileVideoUrl}
                                    playsInline
                                    muted
                                    preload="auto"
                                    disablePictureInPicture
                                    onEnded={handleVideoInEnded}
                                    onError={handleVideoError}
                                />
                            )}
                            {mobileVideoOutUrl && (
                                <video
                                    ref={videoOutRef}
                                    className="hotte-video hotte-video--out"
                                    src={mobileVideoOutUrl}
                                    playsInline
                                    muted
                                    preload="auto"
                                    disablePictureInPicture
                                    onEnded={handleVideoOutEnded}
                                    onError={handleVideoError}
                                />
                            )}
                            {mobileInsideUrl && (
                                <img
                                    ref={insideImgRef}
                                    className="hotte-still hotte-still--inside"
                                    src={mobileInsideUrl}
                                    loading="eager"
                                    alt=""
                                />
                            )}
                        </>
                    ) : (
                        <canvas className="hotte-canvas" ref={canvasRef} />
                    )}

                    <canvas className="hotte-snow" ref={snowRef} aria-hidden />

                    <div
                        className="hotte-vignette"
                        ref={vignetteRef}
                        aria-hidden
                    />

                    <section
                        className="hotte-hero"
                        ref={heroRef}
                        style={{ pointerEvents: isHero ? "auto" : "none" }}
                        aria-hidden={!isHero}
                    >
                        <HotteHeroCopy artist={artist} linked={isHero} />

                        <div className="hotte-hero__actions">
                            <button
                                type="button"
                                className="hotte-enter-btn"
                                onClick={() => scrollToEnd(true)}
                            >
                                {mobileMode
                                    ? "Entrer dans la hotte →"
                                    : "Entrer dans la hotte ↓"}
                            </button>
                            {!reducedMotion && !mobileMode && (
                                <span className="hotte-scroll-hint mono">
                                    Scrollez doucement ↓
                                </span>
                            )}
                        </div>
                    </section>

                    <section
                        className="hotte-inside"
                        ref={insideRef}
                        style={{
                            pointerEvents: isInside ? "auto" : "none",
                        }}
                        aria-hidden={!isInside}
                    >
                        <header
                            className="hotte-inside__bar"
                            ref={insideBarRef}
                        >
                            {insideHeading}
                            {insideControls}
                        </header>

                        {films.length === 0 ? (
                            <div
                                className="hotte-inside__empty"
                                ref={insideEmptyRef}
                            >
                                La hotte est encore vide pour l&apos;instant.
                            </div>
                        ) : (
                            <div
                                className="dvd-floor-scene"
                                ref={floorSceneRef}
                            >
                                <div
                                    className="dvd-floor"
                                    style={
                                        {
                                            "--floor-h": floor.heightRatio,
                                            "--case-w": floor.caseWidth,
                                            "--case-ratio": CASE_RATIO,
                                            "--max-level": maxLevel,
                                        } as CSSProperties
                                    }
                                >
                                    {films.map((film, i) => {
                                        const spot = spots[i];
                                        if (!spot) return null;
                                        const match = tombMap.get(film.key);
                                        const dropping = droppingKeys.has(
                                            film.key,
                                        );
                                        return (
                                            <button
                                                key={film.key}
                                                type="button"
                                                className={
                                                    dropping
                                                        ? "dvd-flat dvd-flat--dropping"
                                                        : "dvd-flat"
                                                }
                                                onAnimationEnd={(e) => {
                                                    if (
                                                        e.target ===
                                                        e.currentTarget
                                                    )
                                                        landed(film.key);
                                                }}
                                                data-material={
                                                    match?.design.shellMaterial
                                                }
                                                data-accent={
                                                    match?.design.frontAccent
                                                }
                                                data-film-key={film.key}
                                                data-seen={seenSheets.has(
                                                    film.key,
                                                )}
                                                style={caseStyleFor(
                                                    film,
                                                    spot,
                                                    match,
                                                )}
                                                onClick={() =>
                                                    setSelectedIndex(i)
                                                }
                                                aria-label={`Sortir le DVD ${film.title}${film.year ? ` (${film.year})` : ""}`}
                                            >
                                                <span
                                                    className="dvd-flat__shadow"
                                                    aria-hidden
                                                />
                                                {dropping ? (
                                                    <span
                                                        className="dvd-flat__impact"
                                                        aria-hidden
                                                    />
                                                ) : null}
                                                <span
                                                    className={
                                                        match
                                                            ? "dvd-flat__face dvd-flat__top tomb-lid-front"
                                                            : "dvd-flat__face dvd-flat__top"
                                                    }
                                                    aria-hidden
                                                >
                                                    {match ? (
                                                        <TombFrontCover
                                                            film={film}
                                                            design={
                                                                match.design
                                                            }
                                                            decorative
                                                            seen={seenSheets.has(
                                                                film.key,
                                                            )}
                                                        />
                                                    ) : film.posterUrl ? (
                                                        <img
                                                            src={film.posterUrl}
                                                            alt=""
                                                            decoding="async"
                                                        />
                                                    ) : (
                                                        <span className="dvd-flat__nocover">
                                                            {film.title}
                                                        </span>
                                                    )}
                                                    {!match &&
                                                    seenSheets.has(film.key) ? (
                                                        <SeenSeal />
                                                    ) : null}
                                                </span>
                                                <span
                                                    className="dvd-flat__face dvd-flat__spine"
                                                    aria-hidden
                                                >
                                                    <span className="dvd-flat__badge">
                                                        {String(i + 1).padStart(
                                                            2,
                                                            "0",
                                                        )}
                                                    </span>
                                                    <span className="dvd-flat__title">
                                                        {film.title}
                                                    </span>
                                                </span>
                                                <span
                                                    className="dvd-flat__face dvd-flat__side dvd-flat__side--left"
                                                    aria-hidden
                                                />
                                                <span
                                                    className="dvd-flat__face dvd-flat__side dvd-flat__side--right"
                                                    aria-hidden
                                                />
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div
                            className="hotte-inside__foot mono"
                            ref={insideFootRef}
                        >
                            <span>
                                {mobileMode
                                    ? "Touchez un DVD pour le sortir"
                                    : "Cliquez sur un DVD pour le sortir de la hotte"}
                            </span>
                            {reducedMotion || mobileMode ? (
                                <button
                                    type="button"
                                    className="hotte-rail__btn"
                                    onClick={() => scrollToEnd(false)}
                                >
                                    ↑ Retour à la sorcière
                                </button>
                            ) : (
                                " · Remontez pour ressortir du sac"
                            )}
                        </div>
                    </section>

                    {!reducedMotion && !mobileMode && (
                        <nav
                            className="hotte-rail"
                            aria-label="Navigation dans la hotte"
                        >
                            <button
                                type="button"
                                className="hotte-rail__btn"
                                data-active={phase.witch}
                                onClick={() => scrollToEnd(false)}
                            >
                                Sorcière
                            </button>
                            <div className="hotte-rail__track" aria-hidden>
                                <div
                                    className="hotte-rail__fill"
                                    ref={railFillRef}
                                />
                            </div>
                            <button
                                type="button"
                                className="hotte-rail__btn"
                                data-active={phase.inside}
                                onClick={() => scrollToEnd(true)}
                            >
                                Hotte
                            </button>
                        </nav>
                    )}

                    {!mobileMode &&
                        manifest &&
                        loadedCount < manifest.frameCount && (
                            <div className="hotte-loader mono" role="status">
                                <span>Chargement {loadPct}%</span>
                                <span className="hotte-loader__bar" aria-hidden>
                                    <span
                                        className="hotte-loader__fill"
                                        style={{ width: `${loadPct}%` }}
                                    />
                                </span>
                            </div>
                        )}
                </div>
            </div>

            {selectedIndex !== null && (
                <DvdShowcaseModal
                    films={films}
                    index={selectedIndex}
                    tombMap={tombMap}
                    onSelect={setSelectedIndex}
                    boxControls={boxControls}
                    onClose={() => setSelectedIndex(null)}
                    people={archive.people}
                    seenSheets={seenSheets}
                    canRemove={canRemove}
                    onRemove={handleRemove}
                />
            )}
        </main>
    );
};
