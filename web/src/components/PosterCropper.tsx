import { useEffect, useRef, useState } from "react";
import {
    centered,
    clampFraming,
    type Framing,
    MAX_ZOOM,
    sourceRect,
    zoomAt,
} from "../crop";

// Framing an image as a poster (2:3) on the subject: drag to slide it,
// pinch, wheel or the slider to zoom. The result is drawn at OUT_WIDTH
// and handed back as a JPEG data URL. The math is in crop.ts.

const FRAME = { width: 240, height: 360 };
const OUT_WIDTH = 300;

export const PosterCropper = ({
    src,
    busy,
    onDone,
    onCancel,
    onError,
}: {
    // a data URL (same origin as far as the canvas goes)
    src: string;
    busy?: boolean;
    onDone: (dataUrl: string) => void;
    onCancel: () => void;
    // the image wouldn't load
    onError: () => void;
}) => {
    const [image, setImage] = useState<HTMLImageElement | null>(null);
    // "Valider" only answers a while after the image is up: on a phone, a
    // late click from the tap that opened the cropper could land on it.
    const [ready, setReady] = useState(false);
    const [framing, setFraming] = useState<Framing>({ zoom: 1, x: 0, y: 0 });
    const pointers = useRef(new Map<number, { x: number; y: number }>());
    const pinch = useRef<{ distance: number; zoom: number } | null>(null);
    const frameRef = useRef<HTMLDivElement>(null);
    // the latest onError, without reloading the image when it changes
    const failed = useRef(onError);
    failed.current = onError;

    useEffect(() => {
        const img = new Image();
        img.onload = () => {
            setImage(img);
            setTimeout(() => setReady(true), 500);
            setFraming(
                centered(
                    { width: img.naturalWidth, height: img.naturalHeight },
                    FRAME,
                ),
            );
        };
        img.onerror = () => failed.current();
        img.src = src;
    }, [src]);

    const size = image
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : null;
    const local = (e: { clientX: number; clientY: number }) => {
        const r = frameRef.current?.getBoundingClientRect();
        return r
            ? {
                  x: ((e.clientX - r.left) / r.width) * FRAME.width,
                  y: ((e.clientY - r.top) / r.height) * FRAME.height,
              }
            : { x: FRAME.width / 2, y: FRAME.height / 2 };
    };

    const onPointerDown = (e: React.PointerEvent) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            if (a && b)
                pinch.current = {
                    distance: Math.hypot(a.x - b.x, a.y - b.y),
                    zoom: framing.zoom,
                };
        }
    };
    const onPointerMove = (e: React.PointerEvent) => {
        const last = pointers.current.get(e.pointerId);
        if (!last || !size) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const r = frameRef.current?.getBoundingClientRect();
        const k = r ? FRAME.width / r.width : 1;
        if (pointers.current.size === 2 && pinch.current) {
            const [a, b] = [...pointers.current.values()];
            if (!a || !b) return;
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            const mid = local({
                clientX: (a.x + b.x) / 2,
                clientY: (a.y + b.y) / 2,
            });
            setFraming((f) =>
                zoomAt(
                    size,
                    FRAME,
                    f,
                    (pinch.current?.zoom ?? 1) *
                        (d / (pinch.current?.distance ?? d)),
                    mid,
                ),
            );
            return;
        }
        setFraming((f) =>
            clampFraming(size, FRAME, {
                ...f,
                x: f.x + (e.clientX - last.x) * k,
                y: f.y + (e.clientY - last.y) * k,
            }),
        );
    };
    const onPointerUp = (e: React.PointerEvent) => {
        pointers.current.delete(e.pointerId);
        if (pointers.current.size < 2) pinch.current = null;
    };

    // The wheel zooms; a passive React listener can't stop the page
    // scrolling, so it's attached by hand.
    useEffect(() => {
        const el = frameRef.current;
        if (!el || !size) return;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const at = local(e);
            setFraming((f) =>
                zoomAt(size, FRAME, f, f.zoom * Math.exp(-e.deltaY / 400), at),
            );
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    });

    const done = () => {
        if (!image || !size) return;
        const r = sourceRect(size, FRAME, framing);
        const canvas = document.createElement("canvas");
        canvas.width = OUT_WIDTH;
        canvas.height = Math.round(OUT_WIDTH * 1.5);
        canvas
            .getContext("2d")
            ?.drawImage(
                image,
                r.x,
                r.y,
                r.width,
                r.height,
                0,
                0,
                canvas.width,
                canvas.height,
            );
        onDone(canvas.toDataURL("image/jpeg", 0.85));
    };

    const scale = size
        ? Math.max(FRAME.width / size.width, FRAME.height / size.height) *
          framing.zoom
        : 1;

    return (
        <div className="cropper">
            <div
                ref={frameRef}
                className="cropper__frame"
                style={{ width: FRAME.width, height: FRAME.height }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
            >
                {image && size ? (
                    <img
                        src={src}
                        alt=""
                        draggable={false}
                        style={{
                            width: size.width * scale,
                            height: size.height * scale,
                            transform: `translate3d(${framing.x}px, ${framing.y}px, 0)`,
                        }}
                    />
                ) : (
                    <div className="loader" />
                )}
            </div>
            <input
                type="range"
                className="cropper__zoom"
                min={1}
                max={MAX_ZOOM}
                step={0.01}
                value={framing.zoom}
                aria-label="Zoom"
                onChange={(e) =>
                    size &&
                    setFraming((f) =>
                        zoomAt(size, FRAME, f, Number(e.target.value), {
                            x: FRAME.width / 2,
                            y: FRAME.height / 2,
                        }),
                    )
                }
            />
            <p className="mono muted cropper__hint">
                Glisse pour cadrer, pince ou molette pour zoomer.
            </p>
            <div className="share__buttons">
                <button
                    type="button"
                    className="action action--primary"
                    disabled={!image || !ready || busy}
                    onClick={done}
                >
                    {busy ? "…" : "Valider le cadrage"}
                </button>
                <button type="button" className="action" onClick={onCancel}>
                    Retour
                </button>
            </div>
        </div>
    );
};
