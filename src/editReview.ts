// A French release that is another edit of the film (docs/features/
// french-audio-mux.md, "Montage différent"): kept for an admin to look at on
// the site's #/encodages, and muxed piece by piece once its parts are placed.
// Pure: the parts the alignment proposes, how an admin's plan is checked, the
// time on the release that a time of the film shows, the ffmpeg graph that
// lays the French audio out, and whether the finished file agrees with it.

export interface EditFit {
    // film time, in seconds, where the 120 s window starts
    readonly at: number;
    readonly offsetSeconds: number;
    readonly r: number;
}

// A stretch of the film whose French audio comes from the release with one
// offset: release time = (film time - offset) * speed. Between two parts, the
// film plays with `fill` instead: a scene the French edit doesn't have.
export interface EditSegment {
    readonly start: number;
    readonly end: number;
    readonly offset: number;
}

export type EditFill = "vo" | "silence";

export interface EditReview {
    readonly fits: ReadonlyArray<EditFit>;
    // how much faster the release plays than the film (PAL: 25/24)
    readonly speed: number;
    readonly refDuration: number;
    readonly candDuration: number;
    // the film's frame rate: one step of the arrows
    readonly fps: number;
    readonly proposed: ReadonlyArray<EditSegment>;
    // what an admin sent; null until then
    readonly plan: ReadonlyArray<EditSegment> | null;
    readonly fill: EditFill;
    // review-ref.mp4 and review-cand.mp4 were made in the job's folder
    readonly preview: boolean;
}

export const WINDOW_SECONDS = 120;
const TOLERANCE_SECONDS = 0.1;
export const MAX_SEGMENTS = 200;
// A part shorter than a frame or two is a slip of the hand.
const MIN_SEGMENT_SECONDS = 0.04;

const median = (values: ReadonlyArray<number>) =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

// Rounded to the millisecond: ffmpeg is given these as text.
const ms = (seconds: number) => Math.round(seconds * 1000) / 1000;

// Runs of windows with one offset. A lone window between two that agree is a
// quiet passage, not a cut, and goes with them. Each cut is put where the
// first window of the new offset starts; when the film has more there than
// the release (the offset grows), the difference is left uncovered right
// after the cut, so the release's audio carries on without a jump.
export const proposeSegments = (
    fits: ReadonlyArray<EditFit>,
    refDuration: number,
): ReadonlyArray<EditSegment> => {
    if (fits.length === 0) return [];
    let groups: Array<Array<EditFit>> = [];
    for (const fit of fits) {
        const last = groups.at(-1);
        const offset = last ? median(last.map((f) => f.offsetSeconds)) : null;
        if (
            last &&
            offset !== null &&
            Math.abs(fit.offsetSeconds - offset) <= TOLERANCE_SECONDS
        ) {
            last.push(fit);
        } else {
            groups.push([fit]);
        }
    }
    const offsetOf = (group: ReadonlyArray<EditFit>) =>
        median(group.map((f) => f.offsetSeconds));
    // Strays between two that agree first: an end window only looks lone
    // until its neighbour's stray has gone back where it belongs.
    let merged = true;
    while (merged && groups.length > 2) {
        merged = false;
        for (let i = 1; i < groups.length - 1; i += 1) {
            const group = groups[i] as Array<EditFit>;
            const before = groups[i - 1] as Array<EditFit>;
            const after = groups[i + 1] as Array<EditFit>;
            if (
                group.length === 1 &&
                Math.abs(offsetOf(before) - offsetOf(after)) <=
                    TOLERANCE_SECONDS
            ) {
                groups = [
                    ...groups.slice(0, i - 1),
                    [...before, ...group, ...after],
                    ...groups.slice(i + 2),
                ];
                merged = true;
                break;
            }
        }
    }
    // A stray at either end belongs to its only neighbour.
    if (groups.length > 1 && (groups[0] as Array<EditFit>).length === 1) {
        const [first, second, ...rest] = groups as [
            Array<EditFit>,
            Array<EditFit>,
        ];
        groups = [[...first, ...second], ...rest];
    }
    if (groups.length > 1 && (groups.at(-1) as Array<EditFit>).length === 1) {
        const last = groups.pop() as Array<EditFit>;
        (groups.at(-1) as Array<EditFit>).push(...last);
    }
    const segments: Array<EditSegment> = [];
    groups.forEach((group, i) => {
        const offset = ms(offsetOf(group));
        const previous = segments.at(-1);
        const cut = i === 0 ? 0 : (group[0] as EditFit).at;
        const missing = previous ? Math.max(0, offset - previous.offset) : 0;
        if (previous) segments[segments.length - 1] = { ...previous, end: cut };
        segments.push({
            start: ms(Math.min(cut + missing, refDuration)),
            end: ms(refDuration),
            offset,
        });
    });
    return segments.filter((s) => s.end - s.start >= MIN_SEGMENT_SECONDS);
};

// What came from the site, made safe to hand to ffmpeg: numbers, in order,
// apart, inside the film. Null when it isn't a plan.
export const parsePlan = (
    raw: unknown,
    refDuration: number,
): ReadonlyArray<EditSegment> | null => {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SEGMENTS)
        return null;
    const segments: Array<EditSegment> = [];
    for (const item of raw) {
        if (typeof item !== "object" || item === null) return null;
        const { start, end, offset } = item as Record<string, unknown>;
        if (
            typeof start !== "number" ||
            typeof end !== "number" ||
            typeof offset !== "number" ||
            ![start, end, offset].every(Number.isFinite)
        )
            return null;
        segments.push({
            start: ms(Math.max(0, start)),
            end: ms(Math.min(refDuration, end)),
            offset: ms(offset),
        });
    }
    segments.sort((a, b) => a.start - b.start);
    for (const [i, s] of segments.entries()) {
        if (s.end - s.start < MIN_SEGMENT_SECONDS) return null;
        if (Math.abs(s.offset) > refDuration) return null;
        const next = segments[i + 1];
        if (next && next.start < s.end - 0.001) return null;
    }
    return segments;
};

// The release's time for a time of the film, or null where the film plays
// without it (between parts, or past either end of the release).
export const candidateTime = (
    segments: ReadonlyArray<EditSegment>,
    filmTime: number,
    speed: number,
    candDuration = Number.POSITIVE_INFINITY,
): number | null => {
    const segment = segments.find(
        (s) => filmTime >= s.start && filmTime < s.end,
    );
    if (!segment) return null;
    const t = (filmTime - segment.offset) * speed;
    return t >= 0 && t <= candDuration ? t : null;
};

export interface Piece {
    readonly from: number;
    readonly to: number;
    // null: the fill, not the release
    readonly offset: number | null;
}

// The whole film, cut into what the release covers and what it doesn't.
export const piecesOf = (
    segments: ReadonlyArray<EditSegment>,
    refDuration: number,
    candDuration: number,
    speed: number,
): ReadonlyArray<Piece> => {
    const pieces: Array<Piece> = [];
    let at = 0;
    const fill = (to: number) => {
        if (to - at > 0.0005) pieces.push({ from: at, to, offset: null });
        at = Math.max(at, to);
    };
    for (const s of segments) {
        // where the release has audio for this part: 0 <= release time <= its end
        const from = Math.max(s.start, s.offset, at);
        const to = Math.min(
            s.end,
            s.offset + candDuration / speed,
            refDuration,
        );
        if (to - from <= 0.0005) continue;
        fill(from);
        pieces.push({ from: ms(from), to: ms(to), offset: s.offset });
        at = to;
    }
    fill(refDuration);
    return pieces.map((p) => ({ ...p, from: ms(p.from), to: ms(p.to) }));
};

// The French track laid out on the film's time, as one filter graph: input 0
// is the film, input 1 the release. Every piece goes to 48 kHz stereo so they
// can be joined, then the whole is encoded once.
export const planFilter = (options: {
    readonly segments: ReadonlyArray<EditSegment>;
    readonly refDuration: number;
    readonly candDuration: number;
    readonly speed: number;
    readonly french: number;
    readonly reference: number;
    readonly fill: EditFill;
}): string => {
    const { segments, refDuration, candDuration, speed } = options;
    const pieces = piecesOf(segments, refDuration, candDuration, speed);
    const tail = "aresample=48000,aformat=channel_layouts=stereo";
    const tempo = speed === 1 ? "" : `,atempo=${(1 / speed).toFixed(6)}`;
    const chains = pieces.map((p, i) => {
        if (p.offset !== null) {
            const start = ms((p.from - p.offset) * speed);
            const end = ms((p.to - p.offset) * speed);
            return `[1:a:${options.french}]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS${tempo},${tail}[p${i}]`;
        }
        return options.fill === "vo"
            ? `[0:a:${options.reference}]atrim=start=${p.from}:end=${p.to},asetpts=PTS-STARTPTS,${tail}[p${i}]`
            : `anullsrc=r=48000:cl=stereo,atrim=duration=${ms(p.to - p.from)}[p${i}]`;
    });
    // ffmpeg can't read one input pad twice: a film track used for more than
    // one gap is split first.
    const voUses = pieces.filter((p) => p.offset === null).length;
    const frUses = pieces.filter((p) => p.offset !== null).length;
    const splits: Array<string> = [];
    let graph = chains;
    const split = (input: string, label: string, uses: number) => {
        if (uses < 2) return;
        splits.push(
            `${input}asplit=${uses}${Array.from({ length: uses }, (_, i) => `[${label}${i}]`).join("")}`,
        );
        let n = 0;
        graph = graph.map((chain) =>
            chain.startsWith(input)
                ? `[${label}${n++}]${chain.slice(input.length)}`
                : chain,
        );
    };
    split(`[1:a:${options.french}]`, "fr", frUses);
    if (options.fill === "vo")
        split(`[0:a:${options.reference}]`, "vo", voUses);
    return [
        ...splits,
        ...graph,
        `${pieces.map((_, i) => `[p${i}]`).join("")}concat=n=${pieces.length}:v=0:a=1[vf]`,
    ].join(";");
};

// Whether the finished track sits where the plan says: every window that lies
// wholly inside one part must measure that part's offset, but for quiet
// passages. Windows across a cut or a fill say nothing.
export const planAgrees = (
    fits: ReadonlyArray<EditFit>,
    segments: ReadonlyArray<EditSegment>,
): {
    readonly checked: number;
    readonly agreeing: number;
    readonly ok: boolean;
} => {
    const inside = fits.flatMap((fit) => {
        const segment = segments.find(
            (s) => fit.at >= s.start && fit.at + WINDOW_SECONDS <= s.end,
        );
        return segment ? [{ fit, segment }] : [];
    });
    const agreeing = inside.filter(
        ({ fit, segment }) =>
            Math.abs(fit.offsetSeconds - segment.offset) <= TOLERANCE_SECONDS,
    ).length;
    return {
        checked: inside.length,
        agreeing,
        ok: inside.length > 0 && agreeing / inside.length >= 0.8,
    };
};
