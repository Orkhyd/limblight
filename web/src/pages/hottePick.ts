// The sack's random pick ("Au hasard", Event.tsx): which flim comes out,
// and the rhythm of the shuffle that lands on it. Pure, so it is tested
// without a page (hottePick.test.ts).

/**
 * Index of the flim to draw. Unseen flims first (the point is to choose
 * tonight's film); once every one has been seen, the whole sack again.
 * The flim drawn last time is left out of that pool whenever the pool has
 * anything else, so a second press doesn't answer the same thing twice.
 */
export const pickHotteIndex = (
    keys: ReadonlyArray<string>,
    seen: ReadonlySet<string>,
    lastKey: string | null,
    random: () => number = Math.random,
): number | null => {
    if (keys.length === 0) return null;
    const all = keys.map((_, i) => i);
    const unseen = all.filter((i) => !seen.has(keys[i] as string));
    const base = unseen.length > 0 ? unseen : all;
    const fresh = base.filter((i) => keys[i] !== lastKey);
    const pool = fresh.length > 0 ? fresh : base;
    const at = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    return pool[at] ?? null;
};

/**
 * The shuffle's beats: every index the highlight visits, the pick last,
 * and how long each one stays lit (ms), slowing down like a wheel
 * running out of spin. Consecutive beats never light the same case.
 */
export const shuffleBeats = (
    count: number,
    pick: number,
    steps = 12,
    random: () => number = Math.random,
): ReadonlyArray<{ readonly index: number; readonly ms: number }> => {
    if (count <= 1 || steps <= 1) return [{ index: pick, ms: 0 }];
    // Built backwards from the pick, so each beat only has to differ from
    // the one after it -- which also keeps the pick from lighting just
    // before it lands (the wheel would seem to stop one beat early).
    const order: number[] = [pick];
    for (let s = 1; s < steps; s++) {
        const next = order[0] as number;
        const at = Math.floor(random() * (count - 1));
        const index = Math.min(count - 2, at);
        order.unshift(index >= next ? index + 1 : index);
    }
    return order.map((index, s) => {
        const t = s / (steps - 1);
        return { index, ms: Math.round(55 + 230 * t * t) };
    });
};
