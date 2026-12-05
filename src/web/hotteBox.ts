// The DVD box a Hotte film wears, decided by colour maths.
//
// Pure, zero-dependency and shared on purpose: the server picks (and locks
// in SurrealDB, `event_hotte_boxes`) the box for every film it hands the
// page, and the page keeps the very same maths for the films no server box
// covers (the stand-in saga, the demo site). One copy of the maths means
// the box a member sees can't depend on which side computed it -- which is
// exactly what went wrong while every browser matched its own colours:
// a CORS-cached poster read as pixels in one tab and as a tainted canvas
// in the next, and Firefox's anti-fingerprinting noise on getImageData()
// drifted the match between two loads of the same page.
//
// Everything here must stay plain TypeScript with no imports at all
// (src/invariants.test.ts enforces the web/src -> src/web boundary).

export interface HotteRgb {
    readonly r: number;
    readonly g: number;
    readonly b: number;
}

export interface HotteOklab {
    readonly L: number;
    readonly a: number;
    readonly b: number;
}

/** A film's sampled poster colour (or its deterministic stand-in). */
export interface HotteColor extends HotteRgb {
    readonly hex: string;
    readonly source: "poster" | "fallback";
}

/** One box of the Tomb Index, by its number and its anchor colour. */
export interface HotteBoxAnchor {
    readonly index: number;
    readonly targetHex: string;
}

/**
 * The 50 Tomb Index anchors, in catalog order.
 *
 * This table is `TOMB_CATALOG`'s `{ index, targetHex }` and nothing else;
 * web/src/pages/dvdTomb/posterColor.test.ts fails the build if the two
 * ever drift apart. It lives here rather than being imported because
 * web/src/ is the browser's half of the app and the server may not reach
 * into it.
 */
export const HOTTE_BOX_ANCHORS: ReadonlyArray<HotteBoxAnchor> = [
    { index: 1, targetHex: "#e6281e" },
    { index: 2, targetHex: "#7d141d" },
    { index: 3, targetHex: "#c81e45" },
    { index: 4, targetHex: "#9c3a24" },
    { index: 5, targetHex: "#521526" },
    { index: 6, targetHex: "#f0741e" },
    { index: 7, targetHex: "#c86228" },
    { index: 8, targetHex: "#d4a238" },
    { index: 9, targetHex: "#b5802c" },
    { index: 10, targetHex: "#b8563c" },
    { index: 11, targetHex: "#d9f224" },
    { index: 12, targetHex: "#e8c928" },
    { index: 13, targetHex: "#b7df2a" },
    { index: 14, targetHex: "#dfd09b" },
    { index: 15, targetHex: "#a88e24" },
    { index: 16, targetHex: "#289652" },
    { index: 17, targetHex: "#2ce864" },
    { index: 18, targetHex: "#174d33" },
    { index: 19, targetHex: "#7cd9b4" },
    { index: 20, targetHex: "#6f8c70" },
    { index: 21, targetHex: "#596628" },
    { index: 22, targetHex: "#14c8dc" },
    { index: 23, targetHex: "#145966" },
    { index: 24, targetHex: "#7ec8d9" },
    { index: 25, targetHex: "#1ca89e" },
    { index: 26, targetHex: "#4ca696" },
    { index: 27, targetHex: "#3b78f5" },
    { index: 28, targetHex: "#1e42c8" },
    { index: 29, targetHex: "#13234d" },
    { index: 30, targetHex: "#4c6b8c" },
    { index: 31, targetHex: "#2f2d7d" },
    { index: 32, targetHex: "#385c78" },
    { index: 33, targetHex: "#5e3c78" },
    { index: 34, targetHex: "#8a2be2" },
    { index: 35, targetHex: "#4a1d4f" },
    { index: 36, targetHex: "#9c7fd1" },
    { index: 37, targetHex: "#783878" },
    { index: 38, targetHex: "#df208a" },
    { index: 39, targetHex: "#ba6c7d" },
    { index: 40, targetHex: "#e87a64" },
    { index: 41, targetHex: "#c824b8" },
    { index: 42, targetHex: "#9c6c8c" },
    { index: 43, targetHex: "#111216" },
    { index: 44, targetHex: "#e8e6df" },
    { index: 45, targetHex: "#8e97a4" },
    { index: 46, targetHex: "#343230" },
    { index: 47, targetHex: "#8f7a5e" },
    { index: 48, targetHex: "#3b271c" },
    { index: 49, targetHex: "#bfc6cf" },
    { index: 50, targetHex: "#232933" },
];

/** Lowest and highest box number a stored override may name. */
export const HOTTE_BOX_MIN_INDEX = 1;
export const HOTTE_BOX_MAX_INDEX = HOTTE_BOX_ANCHORS.length;

export const isHotteBoxIndex = (value: unknown): value is number =>
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= HOTTE_BOX_MIN_INDEX &&
    value <= HOTTE_BOX_MAX_INDEX;

// ---------------------------------------------------------------------------
// Colour conversion
// ---------------------------------------------------------------------------

const clampByte = (n: number): number =>
    Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)));

export const hexToRgb = (hex: string): HotteRgb => {
    let h = hex.trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(h)) {
        h = h
            .split("")
            .map((c) => c + c)
            .join("");
    }
    if (!/^[0-9a-f]{6}$/i.test(h)) return { r: 0, g: 0, b: 0 };
    const n = Number.parseInt(h, 16);
    return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
};

export const rgbToHex = (r: number, g: number, b: number): string =>
    `#${[r, g, b]
        .map((c) => clampByte(c).toString(16).padStart(2, "0"))
        .join("")}`;

const srgbToLinear = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** Björn Ottosson's sRGB → linear sRGB → LMS → OKLab. */
export const rgbToOklab = (r: number, g: number, b: number): HotteOklab => {
    const lr = srgbToLinear(r);
    const lg = srgbToLinear(g);
    const lb = srgbToLinear(b);

    const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
    const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
    const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

    const l_ = Math.cbrt(l);
    const m_ = Math.cbrt(m);
    const s_ = Math.cbrt(s);

    return {
        L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
        a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
        b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
    };
};

const chromaOf = (c: HotteOklab): number => Math.hypot(c.a, c.b);

/** Poster chroma above which it counts as "colored" for matching. */
const POSTER_CHROMATIC_THRESHOLD = 0.045;
/** Boxes below this chroma are treated as gray/charcoal for chromatic posters. */
const BOX_ACHROMATIC_PENALTY_THRESHOLD = 0.025;
/** Boxes up to this chroma are favored for achromatic posters. */
const BOX_ACHROMATIC_FAVOR_THRESHOLD = 0.035;
const CHROMA_WEIGHT = 1.45;

/**
 * Perceptual distance from a poster color (c1) to a box anchor (c2).
 * Asymmetric on purpose: chromatic posters stress hue/chroma agreement and
 * avoid collapsing onto near-gray boxes; achromatic posters lean toward the
 * neutral ones (Vanta, Obsidian, Charcoal, Titanium, Alabaster…).
 */
export const oklabDistance = (c1: HotteOklab, c2: HotteOklab): number => {
    const dL = c1.L - c2.L;
    const da = c1.a - c2.a;
    const db = c1.b - c2.b;
    const C1 = chromaOf(c1);
    const C2 = chromaOf(c2);

    if (C1 > POSTER_CHROMATIC_THRESHOLD) {
        const wa = da * CHROMA_WEIGHT;
        const wb = db * CHROMA_WEIGHT;
        let d = Math.sqrt(dL * dL + wa * wa + wb * wb);
        if (C2 < BOX_ACHROMATIC_PENALTY_THRESHOLD) {
            // Grows with how colorful the poster is, capped so it stays "slight".
            d += 0.02 + Math.min(0.04, (C1 - POSTER_CHROMATIC_THRESHOLD) * 0.4);
        }
        return d;
    }

    const d = Math.sqrt(dL * dL + da * da + db * db);
    return C2 <= BOX_ACHROMATIC_FAVOR_THRESHOLD ? d * 0.85 : d + 0.01;
};

// ---------------------------------------------------------------------------
// Deterministic fallback
// ---------------------------------------------------------------------------

/** 32-bit FNV-1a. */
export const hotteHash = (input: string): number => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
};

export const hotteColor = (
    r: number,
    g: number,
    b: number,
    source: HotteColor["source"],
): HotteColor => {
    const rr = clampByte(r);
    const gg = clampByte(g);
    const bb = clampByte(b);
    return { hex: rgbToHex(rr, gg, bb), r: rr, g: gg, b: bb, source };
};

/** A curated, deterministic color for films without a usable poster. */
export const fallbackColorForKey = (key: string): HotteColor => {
    const hash = hotteHash(key);
    const anchor =
        HOTTE_BOX_ANCHORS[hash % Math.max(1, HOTTE_BOX_ANCHORS.length)];
    if (anchor !== undefined) {
        const { r, g, b } = hexToRgb(anchor.targetHex);
        return hotteColor(r, g, b, "fallback");
    }
    // Table unavailable: a muted color from the hash itself.
    const hue = (hash % 360) / 360;
    const k = (n: number): number => (n + hue * 12) % 12;
    const f = (n: number): number =>
        0.5 - 0.3 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return hotteColor(f(0) * 255, f(8) * 255, f(4) * 255, "fallback");
};

// ---------------------------------------------------------------------------
// Pixel analysis
// ---------------------------------------------------------------------------

/** The sampling grid both sides read a poster through. */
export const POSTER_SAMPLE_WIDTH = 32;
export const POSTER_SAMPLE_HEIGHT = 48;
/** Skip 8% on each edge: studio frames, letterboxing, borders. */
export const POSTER_EDGE_INSET = 0.08;
/** RGBA bytes one full sample weighs. */
export const POSTER_SAMPLE_BYTES =
    POSTER_SAMPLE_WIDTH * POSTER_SAMPLE_HEIGHT * 4;

const MIN_ALPHA = 200;
const NEUTRAL_CHROMA = 0.035;
/** At or above this neutral-pixel fraction the poster is treated as monochrome. */
const MONOCHROME_FRACTION = 0.84;

const HUE_BINS = 12;
const SAT_BINS = 3;
const VAL_BINS = 3;
const NEUTRAL_BINS = 4;
const CHROMATIC_BUCKETS = HUE_BINS * SAT_BINS * VAL_BINS;
const TOTAL_BUCKETS = CHROMATIC_BUCKETS + NEUTRAL_BINS;

const chromaBin = (chroma: number): number =>
    chroma < 0.08 ? 0 : chroma < 0.14 ? 1 : 2;
const valueBin = (L: number): number => (L < 0.4 ? 0 : L < 0.7 ? 1 : 2);
const neutralBin = (L: number): number =>
    Math.min(NEUTRAL_BINS - 1, Math.floor(Math.max(0, L) * NEUTRAL_BINS));

const bucketFor = (lab: HotteOklab, chroma: number): number => {
    if (chroma < NEUTRAL_CHROMA) return CHROMATIC_BUCKETS + neutralBin(lab.L);
    const hue = Math.atan2(lab.b, lab.a); // -π..π
    const hueBin =
        Math.floor(((hue + Math.PI) / (2 * Math.PI)) * HUE_BINS) % HUE_BINS;
    return (hueBin * SAT_BINS + chromaBin(chroma)) * VAL_BINS + valueBin(lab.L);
};

/** Pure pixel analysis over RGBA bytes; null when nothing is opaque enough. */
export const dominantColorFromPixels = (
    data: ArrayLike<number>,
): HotteRgb | null => {
    const counts = new Float64Array(TOTAL_BUCKETS);
    const sumR = new Float64Array(TOTAL_BUCKETS);
    const sumG = new Float64Array(TOTAL_BUCKETS);
    const sumB = new Float64Array(TOTAL_BUCKETS);
    let sampled = 0;
    let neutral = 0;
    let sumL = 0;

    for (let i = 0; i + 3 < data.length; i += 4) {
        const alpha = data[i + 3] ?? 0;
        if (alpha < MIN_ALPHA) continue;
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        const lab = rgbToOklab(r, g, b);
        const chroma = chromaOf(lab);
        sampled++;
        sumL += lab.L;
        if (chroma < NEUTRAL_CHROMA) neutral++;
        const bucket = bucketFor(lab, chroma);
        counts[bucket] = (counts[bucket] ?? 0) + 1;
        sumR[bucket] = (sumR[bucket] ?? 0) + r;
        sumG[bucket] = (sumG[bucket] ?? 0) + g;
        sumB[bucket] = (sumB[bucket] ?? 0) + b;
    }

    if (sampled === 0) return null;

    const average = (bucket: number): HotteRgb => {
        const n = counts[bucket] ?? 1;
        return {
            r: (sumR[bucket] ?? 0) / n,
            g: (sumG[bucket] ?? 0) / n,
            b: (sumB[bucket] ?? 0) / n,
        };
    };

    // Monochrome / noir / white posters: the most populated neutral bucket.
    if (neutral / sampled >= MONOCHROME_FRACTION) {
        let best = -1;
        let bestCount = 0;
        for (let k = CHROMATIC_BUCKETS; k < TOTAL_BUCKETS; k++) {
            const n = counts[k] ?? 0;
            if (n > bestCount) {
                bestCount = n;
                best = k;
            }
        }
        return best >= 0 ? average(best) : null;
    }

    // Chromatic posters: chroma-boosted mass, with near-black/near-white
    // margins damped unless the whole poster lives there.
    const meanL = sumL / sampled;
    const dampDark = meanL >= 0.22;
    const dampBright = meanL <= 0.88;
    let best = -1;
    let bestScore = 0;
    for (let k = 0; k < TOTAL_BUCKETS; k++) {
        const n = counts[k] ?? 0;
        if (n === 0) continue;
        const avg = average(k);
        const lab = rgbToOklab(avg.r, avg.g, avg.b);
        const chroma = chromaOf(lab);
        let lightnessWeight = 1;
        if (dampDark && lab.L < 0.14) {
            lightnessWeight = 0.35 + (lab.L / 0.14) * 0.45;
        } else if (dampBright && lab.L > 0.94) {
            lightnessWeight = 0.4 + ((1 - Math.min(1, lab.L)) / 0.06) * 0.4;
        }
        const score = n * (0.28 + chroma ** 1.35 * 3.8) * lightnessWeight;
        if (score > bestScore) {
            bestScore = score;
            best = k;
        }
    }
    return best >= 0 ? average(best) : null;
};

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

export interface HotteBoxRanking extends HotteBoxAnchor {
    readonly distance: number;
}

let anchorLab: ReadonlyArray<{
    readonly anchor: HotteBoxAnchor;
    readonly lab: HotteOklab;
}> | null = null;

const getAnchorLab = (): NonNullable<typeof anchorLab> => {
    if (anchorLab === null) {
        anchorLab = HOTTE_BOX_ANCHORS.map((anchor) => {
            const { r, g, b } = hexToRgb(anchor.targetHex);
            return { anchor, lab: rgbToOklab(r, g, b) };
        });
    }
    return anchorLab;
};

/** Every box sorted by perceptual distance to `color`, closest first. */
export const rankBoxesForColor = (
    color: HotteRgb,
): ReadonlyArray<HotteBoxRanking> => {
    const lab = rgbToOklab(color.r, color.g, color.b);
    return getAnchorLab()
        .map(({ anchor, lab: boxLab }) => ({
            index: anchor.index,
            targetHex: anchor.targetHex,
            distance: oklabDistance(lab, boxLab),
        }))
        .sort((x, y) => x.distance - y.distance || x.index - y.index);
};

/** Distances closer than this are a tie, broken by the film key hash. */
const TIE_EPSILON = 0.002;

/**
 * The box number for `color`: the closest one not already in
 * `usedIndices` (the closest overall once all 50 are worn, i.e. more films
 * than designs), so up to 50 films in a sack each get a unique specimen.
 * Deterministic for a given (color, filmKey, usedIndices).
 */
export const matchBoxForColor = (
    color: HotteRgb,
    filmKey: string,
    usedIndices?: ReadonlySet<number>,
): number => {
    const ranked = rankBoxesForColor(color);
    const unused = usedIndices
        ? ranked.filter((m) => !usedIndices.has(m.index))
        : ranked;
    const pool = unused.length > 0 ? unused : ranked;
    const first = pool[0];
    if (first === undefined) {
        throw new Error("Hotte box table is empty");
    }
    let tied = 1;
    while (tied < pool.length) {
        const next = pool[tied];
        if (next === undefined || next.distance - first.distance >= TIE_EPSILON)
            break;
        tied++;
    }
    return (pool[hotteHash(filmKey) % tied] ?? first).index;
};
