import { useEffect, useRef } from "react";
import { annotate } from "rough-notation";
import { parseRich } from "../richText";
import { FilmMention } from "./FilmMention";
import { GifEmbed } from "./GifEmbed";
import { YouTubeEmbed } from "./YouTubeEmbed";

// A passage struck through by hand: rough-notation draws a scrawled line,
// gone over three times, over the words. Its drawing goes right after the
// <s>, so the wrapper is positioned: the line then stays with the text
// in a scrolling row (the home page's comment pulls). rough-notation
// redraws on resize by itself.
const Strike = ({ text }: { text: string }) => {
    const ref = useRef<HTMLElement>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const color = getComputedStyle(document.documentElement)
            .getPropertyValue("--accent")
            .trim();
        const mark = annotate(el, {
            type: "strike-through",
            color: color || "#d7f75b",
            strokeWidth: 2,
            iterations: 3,
            multiline: true,
            animationDuration: 700,
            animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
        mark.show();
        return () => mark.remove();
    }, []);
    return (
        <span className="strike-wrap">
            <s ref={ref} className="strike">
                {text}
            </s>
        </span>
    );
};

// A member's text (comment, reply, tagline...): ~~barré~~ drawn through,
// {un flim} linked to its page. `inLink` when the whole text is already
// inside a link, which can't hold another. `embeds` plays a YouTube link
// and shows a GIF in place (comments and replies); elsewhere they stay a
// plain link's text.
export const RichText = ({
    text,
    inLink = false,
    embeds = false,
    withoutEmbeds = false,
}: {
    text: string;
    inLink?: boolean;
    embeds?: boolean;
    // the GIFs and videos left out, drawn apart by RichEmbeds (a feed
    // item: its text is a link, they can't be in one)
    withoutEmbeds?: boolean;
}) => (
    <>
        {parseRich(text).map((part, i) =>
            part.kind === "strike" ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed text
                <Strike key={i} text={part.text} />
            ) : part.kind === "film" ? (
                <FilmMention
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed text
                    key={i}
                    title={part.text}
                    year={part.year}
                    inLink={inLink}
                />
            ) : (part.kind === "youtube" || part.kind === "gif") &&
              withoutEmbeds ? null : part.kind === "youtube" &&
              embeds &&
              !inLink ? (
                <YouTubeEmbed
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed text
                    key={i}
                    id={part.id}
                    start={part.start}
                    url={part.text}
                />
            ) : part.kind === "gif" && embeds && !inLink ? (
                <GifEmbed
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed text
                    key={i}
                    src={part.src}
                    url={part.text}
                />
            ) : (
                part.text
            ),
        )}
    </>
);

// Just the GIFs and videos of a text, one after the other -- RichText's
// withoutEmbeds counterpart.
export const RichEmbeds = ({ text }: { text: string }) => {
    const parts = parseRich(text).filter(
        (p) => p.kind === "gif" || p.kind === "youtube",
    );
    if (parts.length === 0) return null;
    return (
        <div className="rich-embeds">
            {parts.map((part, i) =>
                part.kind === "youtube" ? (
                    <YouTubeEmbed
                        // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed text
                        key={i}
                        id={part.id}
                        start={part.start}
                        url={part.text}
                    />
                ) : part.kind === "gif" ? (
                    <GifEmbed
                        // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed text
                        key={i}
                        src={part.src}
                        url={part.text}
                    />
                ) : null,
            )}
        </div>
    );
};
