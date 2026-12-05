// The rules for swipe navigation on a detail page (web/src/swipe.ts feeds
// them touch events): left to the system when a touch starts at a screen
// edge, vertical when the finger mostly goes up or down (that's scrolling),
// a swipe only if it goes far enough or fast enough.
export const SWIPE = {
    // A touch starting this close (px) to either edge is the system's own
    // back gesture (Android, iOS): never fought over.
    edge: 24,
    // Movement before telling which way a drag goes.
    slop: 12,
    // Horizontal must beat vertical by this factor, or it's a scroll.
    dominance: 1.5,
    // Far enough to count on its own...
    commit: 72,
    // ...or a flick: shorter, but quick.
    flick: 40,
    flickSpeed: 0.45, // px per ms
} as const;

export type SwipeMode = "undecided" | "horizontal" | "ignored";

export const startsAtEdge = (x: number, width: number) =>
    x < SWIPE.edge || x > width - SWIPE.edge;

export const swipeMode = (dx: number, dy: number): SwipeMode => {
    if (Math.abs(dx) < SWIPE.slop && Math.abs(dy) < SWIPE.slop) {
        return "undecided";
    }
    return Math.abs(dx) > Math.abs(dy) * SWIPE.dominance
        ? "horizontal"
        : "ignored";
};

// A horizontal drag that has ended: does it count as a swipe?
export const swipeCommitted = (dx: number, ms: number): boolean => {
    const distance = Math.abs(dx);
    return (
        distance >= SWIPE.commit ||
        (distance >= SWIPE.flick &&
            distance / Math.max(ms, 1) >= SWIPE.flickSpeed)
    );
};
