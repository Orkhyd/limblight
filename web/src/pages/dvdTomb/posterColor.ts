import { useEffect, useMemo, useState } from "react";
import {
    dominantColorFromPixels,
    fallbackColorForKey,
    type HotteRgb,
    hotteColor,
    matchBoxForColor,
    POSTER_EDGE_INSET,
    POSTER_SAMPLE_HEIGHT,
    POSTER_SAMPLE_WIDTH,
    rankBoxesForColor,
} from "../../../../src/web/hotteBox";
import type { ApiEventFilm } from "../../api";
import { TOMB_BY_INDEX, TOMB_CATALOG } from "./tombCatalog";
import type { PosterColorInfo, TombMatch } from "./types";

// Browser-side poster colour extraction, on top of the colour maths the
// server shares with it (src/web/hotteBox.ts): conversion, the OKLab
// distance, the pixel analysis, the deterministic fallback and the box
// pick all live there, so a box this file lands on is the same box the
// server would have locked.
//
// This path only runs for films the server has no box for -- the stand-in
// saga and the demo site. Every film in a real sack arrives with its
// `boxIndex` already decided (Event.tsx hands those to nothing here), so
// no canvas is touched for them at all.

// ---------------------------------------------------------------------------
// Poster extraction (browser only)
// ---------------------------------------------------------------------------

const LOAD_TIMEOUT_MS = 6000;

const resultCache = new Map<string, PosterColorInfo>();
const inFlight = new Map<string, Promise<PosterColorInfo>>();

/** Synchronous peek at an already-extracted poster color. */
export const peekPosterColor = (
    posterUrl: string | null | undefined,
): PosterColorInfo | undefined =>
    posterUrl ? resultCache.get(posterUrl) : undefined;

const canExtract = (): boolean =>
    typeof document !== "undefined" && typeof Image !== "undefined";

const loadImage = (url: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = import.meta.env.MODE === "demo" ? null : "anonymous";
        img.decoding = "async";
        const done = (): void => {
            clearTimeout(timer);
            img.onload = null;
            img.onerror = null;
        };
        const timer = setTimeout(() => {
            done();
            img.src = "";
            reject(new Error("poster load timeout"));
        }, LOAD_TIMEOUT_MS);
        img.onload = () => {
            done();
            resolve(img);
        };
        img.onerror = () => {
            done();
            reject(new Error("poster load failed"));
        };
        img.src = url;
    });

const isSecurityError = (e: unknown): boolean =>
    typeof e === "object" &&
    e !== null &&
    "name" in e &&
    (e as { name?: unknown }).name === "SecurityError";

const extractFromUrl = async (url: string): Promise<HotteRgb | null> => {
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = POSTER_SAMPLE_WIDTH;
    canvas.height = POSTER_SAMPLE_HEIGHT;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    if (nw <= 0 || nh <= 0) return null;
    ctx.drawImage(
        img,
        nw * POSTER_EDGE_INSET,
        nh * POSTER_EDGE_INSET,
        nw * (1 - 2 * POSTER_EDGE_INSET),
        nh * (1 - 2 * POSTER_EDGE_INSET),
        0,
        0,
        POSTER_SAMPLE_WIDTH,
        POSTER_SAMPLE_HEIGHT,
    );
    try {
        return dominantColorFromPixels(
            ctx.getImageData(0, 0, POSTER_SAMPLE_WIDTH, POSTER_SAMPLE_HEIGHT)
                .data,
        );
    } catch (e) {
        // Tainted canvas (no CORS headers on the poster host).
        if (isSecurityError(e)) return null;
        throw e;
    }
};

/**
 * Dominant color of a poster, cached per URL and deduplicated while in
 * flight. Never rejects: any failure (no DOM, load error, 6s timeout,
 * tainted canvas) resolves to fallbackColorForKey(fallbackKey).
 */
export const extractPosterDominantColor = (
    posterUrl: string | null | undefined,
    fallbackKey: string,
): Promise<PosterColorInfo> => {
    if (!posterUrl || !canExtract()) {
        return Promise.resolve(fallbackColorForKey(fallbackKey));
    }
    const cached = resultCache.get(posterUrl);
    if (cached) return Promise.resolve(cached);
    const pending = inFlight.get(posterUrl);
    if (pending) return pending;

    const task = extractFromUrl(posterUrl)
        .then((rgb) => (rgb ? hotteColor(rgb.r, rgb.g, rgb.b, "poster") : null))
        .catch(() => null)
        .then((info) => {
            const result = info ?? fallbackColorForKey(fallbackKey);
            resultCache.set(posterUrl, result);
            inFlight.delete(posterUrl);
            return result;
        });
    inFlight.set(posterUrl, task);
    return task;
};

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

/** The box `color` earns for `filmKey`, as a full TombMatch. */
export const matchTombDesign = (
    color: PosterColorInfo,
    filmKey: string,
    usedIndices?: ReadonlySet<number>,
): TombMatch => {
    const index = matchBoxForColor(color, filmKey, usedIndices);
    const design = TOMB_BY_INDEX.get(index) ?? TOMB_CATALOG[0];
    if (design === undefined) {
        throw new Error("Tomb catalog is empty");
    }
    const distance =
        rankBoxesForColor(color).find((r) => r.index === index)?.distance ?? 0;
    return { design, color, distance };
};

/**
 * Collision-free assignment for a sack: films whose best match is most
 * confident pick first, so a strong match is never stolen by a weak one.
 */
export const assignFilmTombs = (
    films: ReadonlyArray<Pick<ApiEventFilm, "key">>,
    colors: ReadonlyArray<PosterColorInfo>,
): ReadonlyMap<string, TombMatch> => {
    const entries = films.flatMap((film, i) => {
        const color = colors[i];
        if (color === undefined) return [];
        const best = rankBoxesForColor(color)[0];
        return [{ key: film.key, color, best: best?.distance ?? 0 }];
    });
    entries.sort(
        (x, y) =>
            x.best - y.best || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0),
    );
    const used = new Set<number>();
    const map = new Map<string, TombMatch>();
    for (const { key, color } of entries) {
        if (map.has(key)) continue;
        const match = matchTombDesign(color, key, used);
        used.add(match.design.index);
        map.set(key, match);
    }
    return map;
};

// ---------------------------------------------------------------------------
// React hook
// ---------------------------------------------------------------------------

const filmsSignature = (films: ReadonlyArray<ApiEventFilm>): string =>
    films.map((f) => `${f.key}\u0000${f.posterUrl ?? ""}`).join("\u0001");

const immediateColor = (film: ApiEventFilm): PosterColorInfo =>
    peekPosterColor(film.posterUrl) ?? fallbackColorForKey(film.key);

/**
 * film.key → TombMatch. Renders immediately with cached/fallback colors,
 * then swaps in poster-derived matches once every poster is analyzed.
 */
export const useFilmTombMap = (
    films: ReadonlyArray<ApiEventFilm>,
): ReadonlyMap<string, TombMatch> => {
    const signature = filmsSignature(films);
    const initial = useMemo(
        () => assignFilmTombs(films, films.map(immediateColor)),
        [films],
    );
    const [resolved, setResolved] = useState<{
        readonly signature: string;
        readonly map: ReadonlyMap<string, TombMatch>;
    } | null>(null);

    useEffect(() => {
        const needsWork = films.some(
            (f) => f.posterUrl && peekPosterColor(f.posterUrl) === undefined,
        );
        if (!needsWork || !canExtract()) return;
        let alive = true;
        const sig = filmsSignature(films);
        Promise.all(
            films.map((f) => extractPosterDominantColor(f.posterUrl, f.key)),
        )
            .then((colors) => {
                if (!alive) return;
                setResolved({
                    signature: sig,
                    map: assignFilmTombs(films, colors),
                });
            })
            .catch(() => {
                // extractPosterDominantColor never rejects; keep the initial map.
            });
        return () => {
            alive = false;
        };
    }, [films]);

    return resolved !== null && resolved.signature === signature
        ? resolved.map
        : initial;
};
