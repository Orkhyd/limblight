import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { posterLight } from "../samplePoster";

const rowSelector = ".programme-years a.row[data-poster]";

// Sample the small, already visible poster, even on devices without hover.
const archiveLighting = (light: HTMLElement) => {
    const colors = new Map<string, string>();
    let active: HTMLImageElement | null = null;
    let timer = 0;
    return (image: HTMLImageElement | null) => {
        if (image === active) return;
        active = image;
        window.clearTimeout(timer);
        if (!image) {
            light.dataset.lit = "false";
            return;
        }
        timer = window.setTimeout(async () => {
            const url = image.src;
            let tint = colors.get(url);
            if (!tint) {
                try {
                    await image.decode();
                    if (image !== active || url !== image.src) return;
                    tint = posterLight(image) ?? undefined;
                    if (tint) colors.set(url, tint);
                } catch {
                    // A broken thumbnail should leave the archive neutral.
                    if (image !== active) return;
                }
            }
            if (tint) light.style.setProperty("--poster-tint", tint);
            light.dataset.lit = String(!!tint);
        }, 90);
    };
};

export const PosterPreview = () => {
    const lightRef = useRef<HTMLDivElement>(null);
    const ref = useRef<HTMLDivElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const preview = ref.current;
        const card = cardRef.current;
        if (!preview || !card || !lightRef.current) return;
        const illuminate = archiveLighting(lightRef.current);
        const touch = matchMedia("(hover: none) and (pointer: coarse)");
        const motion = matchMedia("(prefers-reduced-motion: no-preference)");
        let x = -1;
        let y = -1;
        let tilt = 0;
        let frame = 0;
        let timer = 0;
        let settle = 0;
        let requested: string | undefined;

        const update = () => {
            frame = 0;
            // Re-test the stationary pointer when the rows scroll beneath it.
            const row =
                x < 0
                    ? null
                    : document
                          .elementFromPoint(x, y)
                          ?.closest<HTMLElement>(rowSelector);
            const subject =
                row ??
                (touch.matches
                    ? document
                          .elementFromPoint(innerWidth / 2, innerHeight * 0.52)
                          ?.closest(rowSelector)
                    : document.activeElement?.closest(
                          `${rowSelector}:focus-visible`,
                      ));
            illuminate(
                subject?.querySelector<HTMLImageElement>(
                    ".programme-thumb img",
                ) ?? null,
            );
            const url = row?.dataset.poster;
            if (url) {
                const { offsetWidth: w, offsetHeight: h } = preview;
                const left = x + w + 36 > innerWidth && x > w + 36;
                const px = Math.max(
                    12,
                    Math.min(left ? x - w - 24 : x + 24, innerWidth - w - 12),
                );
                const py = Math.max(
                    12,
                    Math.min(y - h / 2, innerHeight - h - 12),
                );
                preview.style.left = `${px}px`;
                preview.style.top = `${py}px`;
                preview.style.transformOrigin = `${x - px}px ${y - py}px`;
                card.style.setProperty("--r", `${tilt}deg`);
            }
            if (requested === url) return;
            requested = url;
            window.clearTimeout(timer);
            if (!url) {
                preview.dataset.open = "false";
                return;
            }
            // Let rapid scrolling settle before downloading the large poster.
            timer = window.setTimeout(async () => {
                const image = new Image();
                image.alt = "";
                image.src = url;
                try {
                    await image.decode();
                } catch {
                    if (requested === url) preview.dataset.open = "false";
                    return;
                }
                if (requested !== url) return;
                const previous = card.lastElementChild;
                const wipe =
                    previous &&
                    preview.dataset.open === "true" &&
                    motion.matches;
                if (wipe) {
                    // Keep the previous poster underneath until the wipe finishes.
                    card.replaceChildren(previous, image);
                    const animation = image.animate(
                        [
                            {
                                clipPath:
                                    "polygon(-55% 0, -55% 0, 0 100%, -55% 100%)",
                            },
                            {
                                clipPath:
                                    "polygon(-55% 0, 100% 0, 155% 100%, -55% 100%)",
                            },
                        ],
                        { duration: 230, easing: "cubic-bezier(.4,0,.2,1)" },
                    );
                    animation.onfinish = () => previous.remove();
                } else {
                    card.replaceChildren(image);
                }
                preview.dataset.open = "true";
            }, 45);
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };
        const move = (event: PointerEvent) => {
            const isMouse = event.pointerType === "mouse";
            x = isMouse ? event.clientX : -1;
            y = event.clientY;
            tilt =
                isMouse && motion.matches
                    ? Math.max(-8, Math.min(8, (event.movementX || 0) * 0.4))
                    : 0;
            window.clearTimeout(settle);
            if (tilt !== 0) {
                settle = window.setTimeout(() => {
                    tilt = 0;
                    card.style.setProperty("--r", "0deg");
                }, 120);
            }
            schedule();
        };
        const leave = () => {
            x = -1;
            tilt = 0;
            window.clearTimeout(settle);
            schedule();
        };
        schedule();
        window.addEventListener("focusin", schedule);
        window.addEventListener("focusout", schedule);
        window.addEventListener("scroll", schedule);
        window.addEventListener("resize", schedule);
        window.addEventListener("pointermove", move);
        window.addEventListener("blur", leave);
        document.documentElement.addEventListener("pointerleave", leave);
        return () => {
            illuminate(null);
            window.removeEventListener("focusin", schedule);
            window.removeEventListener("focusout", schedule);
            window.removeEventListener("scroll", schedule);
            window.removeEventListener("resize", schedule);
            window.removeEventListener("pointermove", move);
            window.removeEventListener("blur", leave);
            document.documentElement.removeEventListener("pointerleave", leave);
            requested = undefined;
            cancelAnimationFrame(frame);
            window.clearTimeout(timer);
            window.clearTimeout(settle);
        };
    }, []);
    return (
        <>
            <div className="archive-light-track" aria-hidden="true">
                <div className="archive-light" ref={lightRef} />
            </div>
            {createPortal(
                <div className="poster-preview" ref={ref} aria-hidden="true">
                    <div className="poster-preview__card" ref={cardRef} />
                </div>,
                document.body,
            )}
        </>
    );
};
