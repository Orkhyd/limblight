import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { PART_PX } from "../../../src/web/live";
import "./CheckBurst.css";

type Point = { x: number; y: number };
type Hit = Point & { id: number };

const pose = (x: number, y: number, angle: number, scale: number) =>
    `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})`;

// The hands pull apart before changing layers, then come together
// upright with the back of the green hand facing the viewer.
function clap(stage: HTMLDivElement, hit: Hit) {
    const animations: Animation[] = [];
    for (const glove of stage.querySelectorAll<HTMLElement>(".check-glove")) {
        const side = glove.classList.contains("check-back") ? -1 : 1;
        const frame = (
            offset: number,
            radius: number,
            dy: number,
            angle: number,
            scale: number,
            easing: string,
            opacity = 1,
        ) => ({
            offset,
            opacity,
            easing,
            transform: pose(
                hit.x + side * radius,
                hit.y + dy,
                side * angle,
                scale,
            ),
        });
        const ease = "cubic-bezier(.2,.8,.25,1)";
        const current = getComputedStyle(glove);
        const start =
            Number(current.opacity) > 0.02
                ? {
                      offset: 0,
                      transform: current.transform,
                      opacity: current.opacity,
                      easing: ease,
                  }
                : frame(0, 22, -30, -42, 0.78, ease, 0);
        if (side < 0) {
            animations.push(
                glove.animate([{ zIndex: 2 }, { zIndex: 2 }], {
                    delay: 100,
                    duration: 690,
                }),
            );
        }
        animations.push(
            glove.animate(
                [
                    start,
                    frame(
                        0.15,
                        82,
                        -16,
                        43,
                        0.89,
                        "cubic-bezier(.58,.02,.78,.28)",
                    ),
                    frame(0.27, 11, -66, 4, 1.72, ease),
                    frame(0.34, 10, -60, 0, 1.48, ease),
                    frame(0.45, 11, -63, 1, 1.6, ease),
                    frame(0.69, 11, -62, 1, 1.55, "cubic-bezier(.5,0,.7,.5)"),
                    frame(0.83, 9, -38, -40, 0.94, ease),
                    frame(0.91, 13, -39, -45, 0.89, "ease-in"),
                    frame(1, 12, -16, -45, 0.55, "linear", 0),
                ],
                { duration: 900 },
            ),
        );
    }
    return () => {
        for (const animation of animations) animation.cancel();
    };
}

export const CheckBurst = ({ target, hit }: { target?: Point; hit?: Hit }) => {
    const stage = useRef<HTMLDivElement>(null);
    const mouse = useRef<Point | null>(null);
    const left = useRef<HTMLDivElement>(null);
    const right = useRef<HTMLDivElement>(null);
    const waitingForRelease = useRef(false);
    const x = target?.x;
    const y = target?.y;

    const follow = useCallback(() => {
        const a = left.current;
        const b = right.current;
        const origin = stage.current;
        const pointer = mouse.current;
        if (!a || !b || !origin) return;
        if (!pointer || x === undefined || y === undefined) {
            a.style.opacity = b.style.opacity = "0";
            return;
        }
        const rect = origin.getBoundingClientRect();
        const dx = pointer.x - rect.left - x;
        const dy = pointer.y - rect.top - y;
        const distance = Math.hypot(dx, dy);
        if (distance > PART_PX) waitingForRelease.current = false;
        if (hit || waitingForRelease.current) {
            a.style.opacity = b.style.opacity = "0";
            return;
        }
        const reach = Math.min(1, Math.max(0, (180 - distance) / 105));
        // Guide the hands towards the same height on diagonal approaches.
        const align = Math.min(1, Math.max(0, (95 - distance) / 65));
        const spacing = Math.max(14, Math.abs(dx) / 2);
        const lift = 20 + 19 * reach;
        const tilt = 16 + 29 * reach;
        const scale = 0.32 + 0.55 * reach;
        const midX = x + dx / 2;
        const midY = y + dy / 2 - lift;
        const slope = (-dy * (1 - align) * dx) / (4 * spacing);
        // The first visible frame starts over the cursors, never at the page origin.
        origin.toggleAttribute(
            "data-following",
            Number(a.style.opacity) > 0 && reach > 0,
        );
        a.style.opacity = b.style.opacity = String(reach);
        if (!reach) return;
        a.style.transform = pose(midX - spacing, midY + slope, tilt, scale);
        b.style.transform = pose(midX + spacing, midY - slope, -tilt, scale);
    }, [x, y, hit]);

    useLayoutEffect(() => {
        const el = stage.current;
        if (hit) waitingForRelease.current = true;
        if (
            el &&
            hit &&
            !matchMedia("(prefers-reduced-motion: reduce)").matches
        )
            return clap(el, hit);
    }, [hit]);

    // The peer can move even while the local pointer is still.
    const update = useRef(follow);
    useLayoutEffect(() => {
        update.current = follow;
        follow();
    }, [follow]);
    useEffect(() => {
        const move = (e: PointerEvent) => {
            mouse.current =
                e.pointerType === "mouse"
                    ? { x: e.clientX, y: e.clientY }
                    : null;
            update.current();
        };
        const leave = () => {
            mouse.current = null;
            update.current();
        };
        const scroll = () => update.current();
        window.addEventListener("pointermove", move);
        document.documentElement.addEventListener("pointerleave", leave);
        window.addEventListener("blur", leave);
        window.addEventListener("scroll", scroll);
        return () => {
            window.removeEventListener("pointermove", move);
            document.documentElement.removeEventListener("pointerleave", leave);
            window.removeEventListener("blur", leave);
            window.removeEventListener("scroll", scroll);
        };
    }, []);

    return (
        <div ref={stage} className="check-stage" aria-hidden="true">
            <div ref={left} className="check-glove check-back" />
            <div ref={right} className="check-glove check-palm" />
            {hit && (
                <div
                    key={hit.id}
                    className="check-impact"
                    style={{ left: hit.x, top: hit.y - 62 }}
                >
                    {[-62, -24, 24, 62].map((angle) => (
                        <i
                            key={angle}
                            className="check-tick"
                            style={{ rotate: `${angle}deg` }}
                        />
                    ))}
                    {Array.from({ length: 6 }, (_, i) => (
                        <i
                            key={String(i)}
                            className="check-star"
                            style={{ rotate: `${i * 60 + 15}deg` }}
                        />
                    ))}
                    <strong>Check !</strong>
                </div>
            )}
        </div>
    );
};
