import { useEffect, useRef } from "react";
import {
    type SwipeMode,
    startsAtEdge,
    swipeCommitted,
    swipeMode,
} from "../../src/web/swipe";

// Swipe navigation for a detail page, on touch screens (the installed app
// above all, which has no back button and no keyboard). Mounted on a page
// whose <main> carries `page--swipe`: a horizontal drag there calls one of
// the handlers.
//
// What makes it feel like turning a page rather than a jump: the page
// tracks the finger one-to-one (rubber-banding where there's nothing to go
// to), writes its position once per frame, slides out the way it was
// thrown when the swipe goes through, and the next page comes in from the
// other side (see swipeEntrance) instead of the usual rise.
//
// The rules (what counts as horizontal, how far) are in src/web/swipe.ts.
// What this adds is where a swipe may start: not on a form field, an open
// panel or the nav, not on something that scrolls sideways itself, and not
// within a few pixels of a screen edge -- that's the system's own back
// gesture.
const BLOCKED =
    "input, textarea, select, [contenteditable='true'], .panel, [role='dialog'], .nav, .dock";

const OUT_MS = 180;

const scrollsSideways = (start: Element | null): boolean => {
    for (let el = start; el && el !== document.body; el = el.parentElement) {
        const overflowX = getComputedStyle(el).overflowX;
        if (
            (overflowX === "auto" || overflowX === "scroll") &&
            el.scrollWidth > el.clientWidth
        ) {
            return true;
        }
    }
    return false;
};

// A key pressed while typing belongs to the field: an arrow there moves the
// caret, it doesn't go to another page.
export const isTypingTarget = (target: EventTarget | null) =>
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable);

// Which side the next page should come in from, set just before navigating
// (by a swipe, or the arrow keys) and read by the page that mounts next.
// Read on mount, cleared after it -- StrictMode mounts twice in dev.
export type Entrance = "from-left" | "from-right";
let entrance: { side: Entrance; at: number } | null = null;
export const setEntrance = (side: Entrance) => {
    entrance = { side, at: Date.now() };
};
export const readEntrance = (): Entrance | null =>
    entrance && Date.now() - entrance.at < 1000 ? entrance.side : null;
export const clearEntrance = () => {
    entrance = null;
};

interface Handlers {
    // A finger moving right: the previous item (like ←).
    readonly onSwipeRight?: () => void;
    // A finger moving left: the next one (like →).
    readonly onSwipeLeft?: () => void;
}

export const useSwipeNav = (handlers: Handlers) => {
    const current = useRef(handlers);
    current.current = handlers;

    useEffect(() => {
        const reduced = window.matchMedia(
            "(prefers-reduced-motion: reduce)",
        ).matches;
        let gesture: {
            x: number;
            y: number;
            at: number;
            mode: SwipeMode;
        } | null = null;
        let page: HTMLElement | null = null;
        // Where the page should be drawn, applied on the next frame.
        let pending: { x: number; opacity: number } | null = null;
        let frame = 0;
        // Sliding out after a swipe went through: nothing else until the
        // next page is up.
        let leaving = false;

        const draw = () => {
            frame = 0;
            if (!page || !pending) return;
            page.style.transform = `translate3d(${pending.x}px, 0, 0)`;
            page.style.opacity = String(pending.opacity);
        };
        const schedule = (x: number, opacity: number) => {
            pending = { x, opacity };
            if (!frame) frame = requestAnimationFrame(draw);
        };

        // Puts the page back, easing if it had been pulled.
        const release = (animate: boolean) => {
            cancelAnimationFrame(frame);
            frame = 0;
            pending = null;
            const el = page;
            page = null;
            if (!el) return;
            el.style.transition = animate
                ? "transform 0.28s var(--ease), opacity 0.28s var(--ease)"
                : "";
            el.style.transform = "";
            el.style.opacity = "";
            el.style.willChange = "";
            if (animate) setTimeout(() => (el.style.transition = ""), 300);
        };

        const onStart = (e: TouchEvent) => {
            gesture = null;
            if (leaving) return;
            const touch = e.touches[0];
            const target = e.target instanceof Element ? e.target : null;
            const main = target?.closest<HTMLElement>(".page--swipe");
            if (
                e.touches.length !== 1 ||
                !touch ||
                !main ||
                target?.closest(BLOCKED) ||
                scrollsSideways(target) ||
                startsAtEdge(touch.clientX, window.innerWidth)
            ) {
                return;
            }
            gesture = {
                x: touch.clientX,
                y: touch.clientY,
                at: performance.now(),
                mode: "undecided",
            };
            page = main;
        };

        const onMove = (e: TouchEvent) => {
            const touch = e.touches[0];
            if (!gesture || !touch || e.touches.length !== 1) return;
            const dx = touch.clientX - gesture.x;
            const dy = touch.clientY - gesture.y;
            if (gesture.mode === "undecided") {
                gesture.mode = swipeMode(dx, dy);
                if (gesture.mode === "horizontal" && page && !reduced) {
                    // Take over from the entrance animation, if it's still
                    // running: an animation beats inline styles.
                    page.style.animation = "none";
                    page.style.willChange = "transform, opacity";
                }
            }
            if (gesture.mode !== "horizontal" || !page || reduced) return;
            const somewhere =
                dx > 0
                    ? current.current.onSwipeRight
                    : current.current.onSwipeLeft;
            // One-to-one where there's somewhere to go; a rubber band,
            // stiffening as it stretches, where there isn't.
            const x = somewhere
                ? dx
                : Math.sign(dx) * 40 * Math.log1p(Math.abs(dx) / 40);
            schedule(x, 1 - Math.min(Math.abs(x) / window.innerWidth, 0.5));
        };

        const onEnd = (e: TouchEvent) => {
            const g = gesture;
            const touch = e.changedTouches[0];
            gesture = null;
            if (g?.mode !== "horizontal" || !touch) {
                release(false);
                return;
            }
            const dx = touch.clientX - g.x;
            const handler =
                dx > 0
                    ? current.current.onSwipeRight
                    : current.current.onSwipeLeft;
            if (!handler || !swipeCommitted(dx, performance.now() - g.at)) {
                release(true);
                return;
            }
            // Thrown right, the next page comes from the left, and so on.
            setEntrance(dx > 0 ? "from-left" : "from-right");
            const el = page;
            if (!el || reduced) {
                release(false);
                handler();
                return;
            }
            leaving = true;
            cancelAnimationFrame(frame);
            frame = 0;
            el.style.transition = `transform ${OUT_MS}ms ease-in, opacity ${OUT_MS}ms ease-in`;
            el.style.transform = `translate3d(${Math.sign(dx) * window.innerWidth}px, 0, 0)`;
            el.style.opacity = "0";
            setTimeout(() => {
                leaving = false;
                handler();
            }, OUT_MS);
        };

        const onCancel = () => {
            gesture = null;
            if (!leaving) release(true);
        };

        // The browser's own sideways overscroll (history swipes) must not
        // fight ours while this page is up.
        const root = document.documentElement;
        const previous = root.style.overscrollBehaviorX;
        root.style.overscrollBehaviorX = "contain";

        window.addEventListener("touchstart", onStart, { passive: true });
        window.addEventListener("touchmove", onMove, { passive: true });
        window.addEventListener("touchend", onEnd, { passive: true });
        window.addEventListener("touchcancel", onCancel, { passive: true });
        return () => {
            window.removeEventListener("touchstart", onStart);
            window.removeEventListener("touchmove", onMove);
            window.removeEventListener("touchend", onEnd);
            window.removeEventListener("touchcancel", onCancel);
            root.style.overscrollBehaviorX = previous;
            cancelAnimationFrame(frame);
        };
    }, []);
};
