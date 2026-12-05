// Pings: calling a member's attention to a page of the site ("tu l'as
// vu, coche-le"). Stored, then shown in their inbox and live on their
// open tabs -- never by Discord DM. Pure: ApiServer stores and delivers, this
// checks. docs/features/website.md.

export const PING_NOTE_MAX = 200;
export const PING_LABEL_MAX = 120;
export const PING_TO_MAX = 10;
// The same page, to the same person, from the same sender: once per this.
export const PING_COOLDOWN_MS = 10 * 60 * 1000;
const ROUTE_MAX = 200;

export interface PingRow {
    readonly id: string;
    readonly from: string;
    readonly to: string;
    // the page: a hash route, "#/s/..."
    readonly route: string;
    // what the page is, as the sender's page named it
    readonly label: string;
    readonly note: string | null;
    readonly at: Date;
}

export interface PingInput {
    readonly to: ReadonlyArray<string>;
    readonly route: string;
    readonly label: string;
    readonly note: string | null;
}

const clean = (v: unknown, max: number) =>
    typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

// The body of POST /api/ping, checked; null when unusable. Recipients are
// deduplicated and never the sender.
export const parsePing = (
    body: unknown,
    senderId: string,
): PingInput | null => {
    if (typeof body !== "object" || body === null) return null;
    const o = body as Record<string, unknown>;
    if (!Array.isArray(o.to)) return null;
    const to = [
        ...new Set(
            o.to.filter(
                (id): id is string =>
                    typeof id === "string" && /^\d{5,25}$/.test(id),
            ),
        ),
    ].filter((id) => id !== senderId);
    if (to.length === 0 || to.length > PING_TO_MAX) return null;
    if (
        typeof o.route !== "string" ||
        !o.route.startsWith("#/") ||
        o.route.length > ROUTE_MAX ||
        /\s/.test(o.route)
    )
        return null;
    const label = clean(o.label, PING_LABEL_MAX);
    if (label.length === 0) return null;
    const note = clean(o.note, PING_NOTE_MAX);
    return { to, route: o.route, label, note: note.length > 0 ? note : null };
};

// Whom of `to` this ping may still reach: not someone the sender already
// pinged about this page within the cooldown.
export const pingable = (
    input: Pick<PingInput, "to" | "route">,
    senderId: string,
    recent: ReadonlyArray<Pick<PingRow, "from" | "to" | "route" | "at">>,
    now: Date,
): ReadonlyArray<string> =>
    input.to.filter(
        (to) =>
            !recent.some(
                (p) =>
                    p.from === senderId &&
                    p.to === to &&
                    p.route === input.route &&
                    now.getTime() - p.at.getTime() < PING_COOLDOWN_MS,
            ),
    );
