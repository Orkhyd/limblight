import type { ApiSession } from "../api";

// Who saw which flim during the event (docs/features/event-hotte.md,
// "Seen during the event"). Read off the archive the page already holds --
// the same per-viewer archive the séances pages use -- so a solo shows up
// only for its own owner, exactly as it does everywhere else on the site,
// and there is no second fetch.

/** December 2026, Paris time: the sack is open for the whole month. */
export const HOTTE_SEEN_WINDOW = {
    from: Date.parse("2026-12-01T00:00:00+01:00"),
    until: Date.parse("2027-01-01T00:00:00+01:00"),
} as const;

export interface HotteSeenViewer {
    readonly personId: string;
    /** Their first viewing of it inside the window. */
    readonly watchedAt: string;
}

export const inHotteWindow = (
    iso: string,
    window: {
        readonly from: number;
        readonly until: number;
    } = HOTTE_SEEN_WINDOW,
): boolean => {
    const t = Date.parse(iso);
    return t >= window.from && t < window.until;
};

/**
 * True when a séance belongs to Hotte 2026: its film is in the sack and
 * the séance (or one of its sittings) falls in the December 2026 window.
 * A rewatch from another year does not wear the tag; an unfinished December
 * séance does, since it is already underway for the event.
 */
export const isHotteSession = (
    session: Pick<ApiSession, "tmdbId" | "watchedAt" | "sittings">,
    hotteIds: ReadonlySet<number>,
    window: {
        readonly from: number;
        readonly until: number;
    } = HOTTE_SEEN_WINDOW,
): boolean =>
    session.tmdbId !== null &&
    hotteIds.has(session.tmdbId) &&
    (inHotteWindow(session.watchedAt, window) ||
        session.sittings.some((at) => inHotteWindow(at, window)));

/**
 * tmdbId -> everyone who saw that flim inside the window, earliest first.
 * A séance counts for everyone credited on it, unless it was stopped
 * before the end and not picked back up (`finished === false`); a "vu à
 * part" counts on its own date. A person seen twice is listed once, at
 * their first viewing.
 */
export const hotteSeenByTmdb = (
    sessions: ReadonlyArray<ApiSession>,
    window: {
        readonly from: number;
        readonly until: number;
    } = HOTTE_SEEN_WINDOW,
): ReadonlyMap<number, ReadonlyArray<HotteSeenViewer>> => {
    const byFilm = new Map<number, Map<string, string>>();
    const note = (tmdbId: number, personId: string, at: string) => {
        let people = byFilm.get(tmdbId);
        if (people === undefined) {
            people = new Map();
            byFilm.set(tmdbId, people);
        }
        const prev = people.get(personId);
        if (prev === undefined || Date.parse(at) < Date.parse(prev)) {
            people.set(personId, at);
        }
    };
    for (const session of sessions) {
        if (session.tmdbId === null) continue;
        if (
            session.finished !== false &&
            inHotteWindow(session.watchedAt, window)
        ) {
            for (const id of session.viewerIds) {
                note(session.tmdbId, id, session.watchedAt);
            }
        }
        for (const apart of session.apart) {
            if (inHotteWindow(apart.watchedAt, window)) {
                note(session.tmdbId, apart.personId, apart.watchedAt);
            }
        }
    }
    const out = new Map<number, ReadonlyArray<HotteSeenViewer>>();
    for (const [tmdbId, people] of byFilm) {
        out.set(
            tmdbId,
            [...people]
                .map(([personId, watchedAt]) => ({ personId, watchedAt }))
                .sort(
                    (a, b) =>
                        Date.parse(a.watchedAt) - Date.parse(b.watchedAt) ||
                        a.personId.localeCompare(b.personId),
                ),
        );
    }
    return out;
};

const DAY = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Paris",
});

/** "12·12": the day of a viewing, Paris time, as the case prints it. */
export const seenDay = (iso: string): string => {
    const parts = DAY.formatToParts(new Date(iso));
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    return `${day}·${month}`;
};
