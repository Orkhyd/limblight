// Members' text on the site, lightly formatted: ~~like this~~ strikes a
// passage through, as on Discord, a YouTube link is a video to play in
// place, a link to a GIF a GIF to show, and {Election} or {{Election}} names a flim, linked to its page. Picking a flim from the suggestions while
// typing writes {Election (1999)}: the year settles which one, and the
// text still reads well wherever it isn't drawn. Pure, so it's testable;
// RichText.tsx draws it.

export type RichPart =
    | { readonly kind: "text"; readonly text: string }
    | { readonly kind: "strike"; readonly text: string }
    | {
          readonly kind: "film";
          // what's shown: the title as written, without its year
          readonly text: string;
          readonly year: number | null;
      }
    | {
          readonly kind: "youtube";
          // the link as typed, for where no player can be drawn
          readonly text: string;
          readonly id: string;
          // where to start, in seconds (?t=1m30s, ?start=90)
          readonly start: number;
      }
    | {
          readonly kind: "gif";
          // the link as typed, for where no image can be drawn
          readonly text: string;
          // the image's address (a Giphy page's is rebuilt from its id)
          readonly src: string;
      };

// A GIF's image address from a link to it, or null for any other text:
// an https link whose path ends in .gif (query kept: Discord's signed
// links need theirs), or a Giphy page, giphy.com/gifs/slug-ID, which is
// rebuilt into its image from the id. A tenor.com/view page isn't
// either: its image can't be found without Tenor's API. The page never
// loads the address itself: GifEmbed asks the site's own /api/gif for
// it, which does the fetching (src/web/gifProxy.ts).
export const parseGif = (link: string): string | null => {
    let url: URL;
    try {
        url = new URL(link);
    } catch {
        return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase();
    if (host === "giphy.com" || host === "www.giphy.com") {
        // /gifs/some-words-ID, or /gifs/ID
        const parts = url.pathname.split("/").filter((x) => x !== "");
        if (parts[0] !== "gifs" || parts.length !== 2) return null;
        const id = parts[1]?.split("-").pop();
        return id !== undefined && /^[A-Za-z0-9]{6,30}$/.test(id)
            ? `https://media.giphy.com/media/${id}/giphy.gif`
            : null;
    }
    // the server only fetches https
    if (url.protocol !== "https:" || !/\.gif$/i.test(url.pathname)) return null;
    return url.href;
};

// Where the page loads a GIF from: the site's own proxy, never the GIF's
// host (the CSP wouldn't allow it either).
export const gifProxyPath = (src: string) =>
    `/api/gif?url=${encodeURIComponent(src)}`;

// A YouTube link's video, or null for any other text. Only the usual
// shapes: watch?v=, youtu.be/, /shorts/, /embed/, /live/. The id is
// always 11 characters of [A-Za-z0-9_-], which is all the player URL ever
// gets, so nothing typed reaches it unchecked.
export const parseYouTube = (
    link: string,
): { readonly id: string; readonly start: number } | null => {
    let url: URL;
    try {
        url = new URL(link);
    } catch {
        return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
    let id: string | null = null;
    if (host === "youtu.be") {
        id = url.pathname.split("/")[1] ?? null;
    } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
        const [, kind, second] = url.pathname.split("/");
        if (kind === "watch") id = url.searchParams.get("v");
        else if (kind === "shorts" || kind === "embed" || kind === "live")
            id = second ?? null;
    }
    if (id === null || !/^[\w-]{11}$/.test(id)) return null;
    const time =
        url.searchParams.get("t") ?? url.searchParams.get("start") ?? "";
    return { id, start: parseStart(time) };
};

// "90", "90s", "1m30s", "1h2m3s" -> seconds; anything else 0.
const parseStart = (time: string) => {
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time);
    if (!m || time === "") return 0;
    return (
        Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
    );
};

// A link, up to the next space. Punctuation closing a sentence or a
// parenthesis isn't part of it: "(voir https://youtu.be/x)."
const LINK = /https?:\/\/[^\s<>]+/g;
const TRAILING = /[.,;:!?)\]'"»]+$/;

// A ticket links to the full comment. Keep its rich-text markup intact
// and reserve at most one image, even for a whole list of attachments.
const TICKET_LINK =
    /(?:https?:\/\/|\bwww\.|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/)[^\s<>]+/gi;

export const ticketContent = (
    comment: string,
): { text: string; gif: string | null } => {
    let gif: string | null = null;
    const stripped = comment.replace(TICKET_LINK, (raw) => {
        const link = raw.replace(TRAILING, "");
        gif ??= parseGif(link);
        return raw.slice(link.length);
    });
    if (stripped === comment) return { text: comment.trim(), gif };
    const text = stripped
        .replace(/<\s*>/g, "")
        .replace(/\[([^\]]+)\]\(\s*\)/g, "$1")
        .replace(/\(\s*\)|\[\s*\]/g, "")
        .replace(/\s+([.,])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
    return { text: /^[.,;:!?…]+$/.test(text) ? "" : text, gif };
};

const withEmbeds = (text: string): Array<RichPart> => {
    const parts: Array<RichPart> = [];
    let at = 0;
    for (const match of text.matchAll(LINK)) {
        const link = match[0].replace(TRAILING, "");
        const video = parseYouTube(link);
        const gif = video === null ? parseGif(link) : null;
        if (video === null && gif === null) continue;
        const start = match.index ?? 0;
        if (start > at)
            parts.push({ kind: "text", text: text.slice(at, start) });
        parts.push(
            video !== null
                ? { kind: "youtube", text: link, ...video }
                : { kind: "gif", text: link, src: gif ?? "" },
        );
        at = start + link.length;
    }
    if (at < text.length) parts.push({ kind: "text", text: text.slice(at) });
    return parts;
};

// Doubled tildes around something that doesn't start or end with a space
// ("~~ x ~~" stays as typed, like Discord's), across lines too.
const STRIKE = /~~(?=\S)([\s\S]*?\S)~~/g;

// Single or doubled braces around a title on one line. Doubled first, so
// {{x}} isn't read as {x} inside stray braces.
const FILM = /\{\{([^{}\n]{1,120})\}\}|\{([^{}\n]{1,120})\}/g;
const WITH_YEAR = /^(.*\S)\s*\((\d{4})\)$/;

export const parseFilmMention = (
    inside: string,
): { readonly title: string; readonly year: number | null } | null => {
    const trimmed = inside.trim();
    const dated = WITH_YEAR.exec(trimmed);
    const title = (dated?.[1] ?? trimmed).trim();
    // a title has a letter or a digit: "{ }" or "{:-)}" aren't flims
    if (!/[\p{L}\p{N}]/u.test(title)) return null;
    return { title, year: dated ? Number(dated[2]) : null };
};

const withFilms = (text: string): Array<RichPart> => {
    const parts: Array<RichPart> = [];
    let at = 0;
    for (const match of text.matchAll(FILM)) {
        const mention = parseFilmMention(match[1] ?? match[2] ?? "");
        if (mention === null) continue;
        const start = match.index ?? 0;
        if (start > at) parts.push(...withEmbeds(text.slice(at, start)));
        parts.push({ kind: "film", text: mention.title, year: mention.year });
        at = start + match[0].length;
    }
    if (at < text.length) parts.push(...withEmbeds(text.slice(at)));
    return parts;
};

export const parseRich = (text: string): ReadonlyArray<RichPart> => {
    const parts: Array<RichPart> = [];
    let at = 0;
    for (const match of text.matchAll(STRIKE)) {
        const start = match.index ?? 0;
        if (start > at) parts.push(...withFilms(text.slice(at, start)));
        parts.push({ kind: "strike", text: match[1] ?? "" });
        at = start + match[0].length;
    }
    if (at < text.length) parts.push(...withFilms(text.slice(at)));
    return parts;
};

// Nothing but GIFs and videos (and the spaces between them): no words to
// put in quotes.
export const embedsOnly = (text: string) => {
    const parts = parseRich(text);
    return (
        parts.some((p) => p.kind === "gif" || p.kind === "youtube") &&
        parts.every(
            (p) =>
                p.kind === "gif" ||
                p.kind === "youtube" ||
                (p.kind === "text" && p.text.trim() === ""),
        )
    );
};

// The words of a text without its GIFs and videos: blank when it's
// nothing but them.
export const textWithoutEmbeds = (text: string) =>
    parseRich(text)
        .filter((p) => p.kind !== "gif" && p.kind !== "youtube")
        .map((p) => p.text)
        .join("")
        .trim();

// The same text where nothing can be drawn (a tooltip): tildes and braces
// dropped.
export const plainRich = (text: string) =>
    parseRich(text)
        .map((p) => p.text)
        .join("");

// While typing: the mention being written just before the caret, an
// opening brace (or two) and the start of a title, and where it starts.
// Null once it's closed, or when there's no title yet to look for.
export const mentionAt = (
    text: string,
    caret: number,
): { readonly start: number; readonly query: string } | null => {
    const before = text.slice(0, caret);
    const open = /\{\{?([^{}\n]{0,60})$/.exec(before);
    if (!open) return null;
    const query = (open[1] ?? "").trim();
    if (query.length < 2) return null;
    return { start: open.index, query };
};

// The text once a flim is picked: the mention being typed becomes
// {Title (year)}, a closing brace typed ahead of time included, and the
// caret goes after it.
export const insertMention = (
    text: string,
    caret: number,
    start: number,
    film: { readonly title: string; readonly year: number | null },
): { readonly text: string; readonly caret: number } => {
    const token = `{${film.title}${film.year !== null ? ` (${film.year})` : ""}}`;
    const rest = text.slice(caret).replace(/^\}{1,2}/, "");
    const before = text.slice(0, start);
    return { text: before + token + rest, caret: before.length + token.length };
};
