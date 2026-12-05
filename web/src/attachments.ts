// A YouTube video or a GIF pasted into a comment box doesn't stay in the
// text as a long link: it becomes a chip under the box, removable in a
// click (MentionTextarea). What's stored and sent is still plain text,
// the links at the end, one per line, which is what RichText draws as a
// player or an image. Pure, so it's testable.

import { parseGif, parseYouTube } from "./richText";

// The links in pasted text when it is nothing but video or GIF links
// (one, or several apart by spaces or lines), else none: a paste with
// words around its link stays as typed.
export const pastedEmbeds = (pasted: string): ReadonlyArray<string> => {
    const tokens = pasted.trim().split(/\s+/);
    if (tokens.length === 0 || tokens[0] === "") return [];
    const all = tokens.every(
        (t) =>
            /^https?:\/\/\S+$/.test(t) &&
            (parseYouTube(t) !== null || parseGif(t) !== null),
    );
    return all ? [...new Set(tokens)] : [];
};

export const embedKind = (link: string): "youtube" | "gif" =>
    parseYouTube(link) !== null ? "youtube" : "gif";

const tailOf = (links: ReadonlyArray<string>) => links.join("\n");

// The text sent: what's typed, then the attached links, one per line.
export const composeAttached = (
    text: string,
    links: ReadonlyArray<string>,
): string =>
    links.length === 0
        ? text
        : text === ""
          ? tailOf(links)
          : `${text}\n${tailOf(links)}`;

// The inverse: the typed text out of what's stored, or null when the
// value no longer ends with the attached links (the form changed it, e.g.
// emptied after sending), and the chips are stale.
export const typedText = (
    value: string,
    links: ReadonlyArray<string>,
): string | null => {
    if (links.length === 0) return value;
    const tail = tailOf(links);
    if (value === tail) return "";
    if (value.endsWith(`\n${tail}`)) return value.slice(0, -(tail.length + 1));
    return null;
};

// How many characters the attached links take from a comment's limit.
export const attachedLength = (links: ReadonlyArray<string>): number =>
    links.length === 0 ? 0 : tailOf(links).length + 1;

// The inverse of composeAttached for a text written elsewhere (a saved
// comment coming back into the box): the video and GIF links alone on the
// last lines become chips, the rest stays typed. Only lines that are
// exactly one such link, so composeAttached gives the same text back;
// a link in the middle of the text stays where it is.
export const trailingEmbeds = (value: string): ReadonlyArray<string> => {
    const lines = value.split("\n");
    const links: Array<string> = [];
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i] ?? "";
        const found = pastedEmbeds(line);
        if (found.length !== 1 || found[0] !== line) break;
        links.unshift(line);
    }
    return links;
};
