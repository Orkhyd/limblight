// Decodes one frame of the event page's zoom sequence (Event.tsx) into a
// bitmap whose pixels really exist. createImageBitmap(blob) alone is lazy in
// Chrome: the AVIF is decoded again on every draw, and with 96 frames the
// decode cache keeps evicting them -- each scroll frame then waited on a
// ~40-80 ms decode. Drawing into an OffscreenCanvas forces the decode here,
// off the main thread, and transferToImageBitmap hands back the pixels.

interface Request {
    readonly id: number;
    readonly blob: Blob;
    readonly width: number | null; // resize to this width, or keep native
}

const scope = self as unknown as {
    onmessage: ((e: MessageEvent<Request>) => void) | null;
    postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;

scope.onmessage = async (e) => {
    const { id, blob, width } = e.data;
    try {
        const source = await createImageBitmap(
            blob,
            width ? { resizeWidth: width, resizeQuality: "medium" } : {},
        );
        if (!canvas) {
            canvas = new OffscreenCanvas(source.width, source.height);
            ctx = canvas.getContext("2d");
        } else if (
            canvas.width !== source.width ||
            canvas.height !== source.height
        ) {
            canvas.width = source.width;
            canvas.height = source.height;
        }
        if (!ctx) throw new Error("no 2d context");
        ctx.drawImage(source, 0, 0);
        source.close();
        const bitmap = canvas.transferToImageBitmap();
        scope.postMessage({ id, bitmap }, [bitmap]);
    } catch {
        scope.postMessage({ id, bitmap: null });
    }
};
