// The year currently scrolled into on the Séances page, shown in the empty
// left slot of the Programme nav once the inline year heading leaves view.
// Kept free of React imports so root `bun test` can import it directly.
let current: number | null = null;
const listeners = new Set<() => void>();

export const setNavYear = (year: number | null) => {
    if (year === current) return;
    current = year;
    for (const listener of listeners) listener();
};

export const subscribeNavYear = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const getNavYear = (): number | null => current;

export interface YearRoll {
    readonly year: number | null;
    readonly visible: boolean;
    readonly shown: number | null;
    readonly prev: number | null;
    readonly dir: 1 | -1;
    readonly step: number;
}

export const initialYearRoll = (year: number | null): YearRoll => ({
    year,
    visible: year !== null,
    shown: year,
    prev: null,
    dir: 1,
    step: 0,
});

export const nextYearRoll = (roll: YearRoll, year: number | null): YearRoll => {
    if (year === roll.year) return roll;
    if (year === null) {
        // Keep the last year mounted so CSS can fade/slide it back down.
        return { ...roll, year: null, visible: false, prev: null };
    }
    if (!roll.visible || roll.shown === null) {
        // Fresh reveal from hidden: enter as a single unit with no digit roll.
        return {
            year,
            visible: true,
            shown: year,
            prev: null,
            dir: 1,
            step: roll.step,
        };
    }
    return {
        year,
        visible: true,
        shown: year,
        prev: roll.shown,
        // Years are listed newest-first: scrolling down moves to an older year
        // (dir = 1, digits roll upward); scrolling up moves to a newer year.
        dir: year < roll.shown ? 1 : -1,
        step: roll.step + 1,
    };
};
