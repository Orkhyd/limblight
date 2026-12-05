import type { BrDiskJob } from "../brdisk";

export interface DiscEncodeFile {
    name: string;
    bytes: number;
    href: string;
}
export interface DiscEncodeView {
    id: string;
    tmdbId: number;
    title: string;
    state: string;
    stage: string;
    release: string;
    note: string | null;
    manual: boolean;
    updatedAt: string;
    progress: number | null;
    etaSeconds: number | null;
    detail: string | null;
    telemetryAt: string | null;
    feature: DiscEncodeFile | null;
    extras: DiscEncodeFile[];
}
export const discRunKey = (job: BrDiskJob) =>
    `${job.tmdbId}-${job.progressAt.getTime()}`;
export const recordedDiscRuns = (
    current: ReadonlyArray<BrDiskJob>,
    history: ReadonlyArray<BrDiskJob>,
) => {
    const runs = new Map<string, BrDiskJob>();
    for (const job of [...history, ...current]) runs.set(discRunKey(job), job);
    return [...runs.values()]
        .sort((first, second) => second.at.getTime() - first.at.getTime())
        .slice(0, 500);
};
export const parseByteRange = (
    header: string | null,
    size: number,
): { start: number; end: number } | null => {
    if (!header) return null;
    const match = /^bytes=(\d*)-(\d*)$/.exec(header);
    if (!match || (!match[1] && !match[2]) || size <= 0)
        throw new RangeError("Invalid byte range");
    const suffix = match[1] === "";
    const first = Number(match[1]);
    const last = Number(match[2]);
    const start = suffix ? Math.max(0, size - last) : first;
    const end = suffix || match[2] === "" ? size - 1 : Math.min(last, size - 1);
    if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start >= size ||
        end < start ||
        (suffix && last <= 0)
    )
        throw new RangeError("Invalid byte range");
    return { start, end };
};
