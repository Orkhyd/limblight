// Framing an image in a poster-shaped (2:3) window: the image covers the
// frame at zoom 1, can be zoomed in up to MAX_ZOOM, and slid around but
// never off an edge. Pure, so the cropper (components/PosterCropper.tsx)
// is only pointer handling.

export const FRAME_RATIO = 2 / 3;
export const MAX_ZOOM = 5;

export interface Framing {
    // zoom over "just covers the frame", 1..MAX_ZOOM
    readonly zoom: number;
    // the image's top-left corner, in frame pixels (≤ 0)
    readonly x: number;
    readonly y: number;
}

interface Size {
    readonly width: number;
    readonly height: number;
}

const coverScale = (image: Size, frame: Size) =>
    Math.max(frame.width / image.width, frame.height / image.height);

export const scaleOf = (image: Size, frame: Size, zoom: number) =>
    coverScale(image, frame) * zoom;

// Keeps the frame covered: the image never slides past an edge.
export const clampFraming = (image: Size, frame: Size, f: Framing): Framing => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, f.zoom));
    const s = scaleOf(image, frame, zoom);
    const minX = frame.width - image.width * s;
    const minY = frame.height - image.height * s;
    return {
        zoom,
        x: Math.min(0, Math.max(minX, f.x)),
        y: Math.min(0, Math.max(minY, f.y)),
    };
};

export const centered = (image: Size, frame: Size): Framing => {
    const s = scaleOf(image, frame, 1);
    return {
        zoom: 1,
        x: (frame.width - image.width * s) / 2,
        y: (frame.height - image.height * s) / 2,
    };
};

// Zooming keeps the point under `at` (frame pixels) where it is.
export const zoomAt = (
    image: Size,
    frame: Size,
    f: Framing,
    zoom: number,
    at: { readonly x: number; readonly y: number },
): Framing => {
    const before = scaleOf(image, frame, f.zoom);
    const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
    const after = scaleOf(image, frame, z);
    const k = after / before;
    return clampFraming(image, frame, {
        zoom: z,
        x: at.x - (at.x - f.x) * k,
        y: at.y - (at.y - f.y) * k,
    });
};

// The part of the image inside the frame, in image pixels.
export const sourceRect = (image: Size, frame: Size, f: Framing) => {
    const s = scaleOf(image, frame, f.zoom);
    return {
        x: -f.x / s,
        y: -f.y / s,
        width: frame.width / s,
        height: frame.height / s,
    };
};
