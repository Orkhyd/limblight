// Signing in with Plex, for people with access to the Plex server who
// aren't on the Discord: they get the Demandes page and nothing else
// (docs/features/website.md). Plex's PIN flow: the server asks plex.tv
// for a PIN, sends the browser to app.plex.tv with it, and once Plex
// sends the browser back, trades the PIN for the account's token.

// A guest's id everywhere the site keys on a person (sessions, request
// rows): never a Discord snowflake, so a guest can't pass for a member.
const PLEX_GUEST_PREFIX = "plex:";

export const plexGuestId = (plexAccountId: number): string =>
    `${PLEX_GUEST_PREFIX}${plexAccountId}`;

export const isPlexGuest = (id: string): boolean =>
    id.startsWith(PLEX_GUEST_PREFIX);

// The Plex account id behind a guest id, null for anyone else.
export const plexAccountOf = (id: string): number | null => {
    if (!isPlexGuest(id)) return null;
    const n = Number(id.slice(PLEX_GUEST_PREFIX.length));
    return Number.isSafeInteger(n) && n > 0 ? n : null;
};

// What plex.tv wants to know about the app asking. The client id only has
// to stay the same between the PIN's creation and its check.
export const PLEX_PRODUCT = "Limblight";
export const PLEX_CLIENT_ID = "limblight-web";

export const plexHeaders = (token?: string): Record<string, string> => ({
    Accept: "application/json",
    "X-Plex-Product": PLEX_PRODUCT,
    "X-Plex-Client-Identifier": PLEX_CLIENT_ID,
    ...(token === undefined ? {} : { "X-Plex-Token": token }),
});

// Where the browser goes to sign in; Plex sends it back to forwardUrl.
export const plexAuthUrl = (code: string, forwardUrl: string): string =>
    `https://app.plex.tv/auth#?${new URLSearchParams({
        clientID: PLEX_CLIENT_ID,
        code,
        forwardUrl,
        "context[device][product]": PLEX_PRODUCT,
    }).toString()}`;

export interface PlexAccount {
    readonly id: number;
    readonly name: string;
    readonly avatarUrl: string | null;
}

// plex.tv/api/v2/user's answer, null when it isn't one.
export const parsePlexAccount = (body: unknown): PlexAccount | null => {
    if (typeof body !== "object" || body === null) return null;
    const b = body as Record<string, unknown>;
    if (typeof b.id !== "number" || !Number.isSafeInteger(b.id) || b.id <= 0)
        return null;
    const name = [b.friendlyName, b.title, b.username].find(
        (v): v is string => typeof v === "string" && v.trim().length > 0,
    );
    return {
        id: b.id,
        name: name?.trim() ?? `Plex ${b.id}`,
        avatarUrl:
            typeof b.thumb === "string" && b.thumb.startsWith("https://")
                ? b.thumb
                : null,
    };
};

// Holds the PIN id between leaving for app.plex.tv and
// coming back. Longer than Discord's: a Plex sign-in can mean typing a
// password, or creating an account.
export const PLEX_PIN_COOKIE = "eb_plex";
export const PLEX_PIN_TTL_SECONDS = 15 * 60;

// The hub for people who aren't on the Discord: its own home, then the
// Demandes once signed in. The archive's footer links to it.
export const PLEX_HUB_PATH = "/plex";
