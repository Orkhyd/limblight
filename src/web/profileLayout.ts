// How a member arranges their profile (docs/features/profiles.md): the
// big bricks in the order they chose, and what they turned off -- big
// bricks and the fixed bits of the header alike. Pure; stored as
// `layout` on profiles.

// The big horizontal bricks, in their default order. A brick added later
// takes its default place for everyone who already arranged theirs.
export const PROFILE_BRICKS = [
    "style",
    "duels",
    "films",
    "shows",
    "countries",
    "divergent",
    "taste",
    "pinned",
] as const;
export type ProfileBrick = (typeof PROFILE_BRICKS)[number];

// The header's bits: they stay where they are, but can be turned off.
export const PROFILE_FIXED = [
    "sentence",
    "home",
    "binge",
    "altar",
    "facts",
] as const;
export type ProfileFixed = (typeof PROFILE_FIXED)[number];

export interface ProfileLayout {
    readonly order: ReadonlyArray<ProfileBrick>;
    readonly hidden: ReadonlyArray<ProfileBrick | ProfileFixed>;
}

export const DEFAULT_LAYOUT: ProfileLayout = {
    order: PROFILE_BRICKS,
    hidden: [],
};

const isBrick = (v: unknown): v is ProfileBrick =>
    (PROFILE_BRICKS as ReadonlyArray<unknown>).includes(v);
const isFixed = (v: unknown): v is ProfileFixed =>
    (PROFILE_FIXED as ReadonlyArray<unknown>).includes(v);

// Whatever was stored (or sent), as a full layout: unknown names dropped,
// each brick once, and the bricks it doesn't mention back at their
// default place -- after the brick that precedes them by default.
export const normalizeLayout = (raw: unknown): ProfileLayout => {
    const o =
        typeof raw === "object" && raw !== null
            ? (raw as Record<string, unknown>)
            : {};
    const order: Array<ProfileBrick> = [
        ...new Set(Array.isArray(o.order) ? o.order.filter(isBrick) : []),
    ];
    PROFILE_BRICKS.forEach((brick, i) => {
        if (order.includes(brick)) return;
        const before = PROFILE_BRICKS.slice(0, i)
            .reverse()
            .find((b) => order.includes(b));
        order.splice(
            before === undefined ? 0 : order.indexOf(before) + 1,
            0,
            brick,
        );
    });
    const hidden = [
        ...new Set(
            Array.isArray(o.hidden)
                ? o.hidden.filter(
                      (v): v is ProfileBrick | ProfileFixed =>
                          isBrick(v) || isFixed(v),
                  )
                : [],
        ),
    ];
    return { order, hidden };
};

// The brick `id` moved to where `over` is (a drag dropped on it).
export const moveBrick = (
    order: ReadonlyArray<ProfileBrick>,
    id: ProfileBrick,
    over: ProfileBrick,
): ReadonlyArray<ProfileBrick> => {
    const from = order.indexOf(id);
    const to = order.indexOf(over);
    if (from < 0 || to < 0 || from === to) return order;
    const next = [...order];
    next.splice(from, 1);
    next.splice(to, 0, id);
    return next;
};
