import {
    dominantColorFromPixels,
    type HotteRgb,
    POSTER_EDGE_INSET,
    POSTER_SAMPLE_HEIGHT,
    POSTER_SAMPLE_WIDTH,
} from "../../src/web/hotteBox";

const isSecurityError = (e: unknown): boolean =>
    typeof e === "object" &&
    e !== null &&
    "name" in e &&
    (e as { name?: unknown }).name === "SecurityError";

const posterPixels = (img: HTMLImageElement) => {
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
        return ctx.getImageData(0, 0, POSTER_SAMPLE_WIDTH, POSTER_SAMPLE_HEIGHT)
            .data;
    } catch (e) {
        // Tainted canvas (no CORS headers on the poster host).
        if (isSecurityError(e)) return null;
        throw e;
    }
};

export const samplePoster = (img: HTMLImageElement): HotteRgb | null => {
    const pixels = posterPixels(img);
    return pixels && dominantColorFromPixels(pixels);
};

// For reflected light, pick up the ink on a white poster or the colour
// in a dark scene. Keep a monochrome print neutral if only a few pixels
// have colour (compression noise, a tiny distributor logo, etc.).
export const posterLight = (img: HTMLImageElement): string | null => {
    const pixels = posterPixels(img);
    if (!pixels) return null;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i] ?? 0;
        const g = pixels[i + 1] ?? 0;
        const b = pixels[i + 2] ?? 0;
        if (Math.max(r, g, b) - Math.min(r, g, b) < 44) {
            pixels[i + 3] = 0;
        } else {
            count++;
        }
    }
    const rgb =
        count >= POSTER_SAMPLE_WIDTH * POSTER_SAMPLE_HEIGHT * 0.03
            ? dominantColorFromPixels(pixels)
            : null;
    return rgb ? `rgb(${rgb.r} ${rgb.g} ${rgb.b})` : "#888";
};
