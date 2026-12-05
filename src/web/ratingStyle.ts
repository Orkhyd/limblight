// "Sa note en un mot" (docs/features/profiles.md): how someone rates,
// summed up in one word, from their public ratings next to everyone's.
// Pure; the page writes the word (French, gendered).

export type RatingStyleKey =
    | "ruthless"
    | "unpredictable"
    | "harsh"
    | "generous"
    | "enthusiast"
    | "steady"
    | "measured";

// Fewer ratings than this: too early to say.
export const MIN_RATINGS_FOR_STYLE = 10;

export interface RatingStyle {
    readonly key: RatingStyleKey;
    // How many ratings of 1, 2, ... 10 (index 0 is 1).
    readonly histogram: ReadonlyArray<number>;
    readonly mean: number;
    // Everyone's public ratings' mean, to compare with.
    readonly groupMean: number;
    // Standard deviation of their ratings.
    readonly spread: number;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

// The first rule that fits, in this order: a lot of very low ratings, a
// lot of 10s, all over the place, clearly below or above the group,
// always about the same, and otherwise measured. Thresholds set on the
// group's real ratings (2026-10-29: everyone spreads ~2 points, the
// group's mean is ~7), so that the five regulars don't all read alike.
export const ratingStyle = (
    ratings: ReadonlyArray<number>,
    groupMean: number,
): RatingStyle | null => {
    if (ratings.length < MIN_RATINGS_FOR_STYLE) return null;
    const histogram = Array.from({ length: 10 }, () => 0);
    for (const r of ratings) {
        const i = Math.min(10, Math.max(1, Math.round(r))) - 1;
        histogram[i] = (histogram[i] ?? 0) + 1;
    }
    const n = ratings.length;
    const mean = ratings.reduce((a, b) => a + b, 0) / n;
    const spread = Math.sqrt(
        ratings.reduce((a, r) => a + (r - mean) ** 2, 0) / n,
    );
    const share = (from: number, to: number) =>
        histogram.slice(from - 1, to).reduce((a, b) => a + b, 0) / n;
    const key: RatingStyleKey =
        share(1, 4) >= 0.25
            ? "ruthless"
            : share(10, 10) >= 0.2
              ? "enthusiast"
              : spread >= 2.4
                ? "unpredictable"
                : mean <= groupMean - 0.5
                  ? "harsh"
                  : mean >= groupMean + 0.45
                    ? "generous"
                    : spread <= 1.3
                      ? "steady"
                      : "measured";
    return {
        key,
        histogram,
        mean: round1(mean),
        groupMean: round1(groupMean),
        spread: round1(spread),
    };
};
