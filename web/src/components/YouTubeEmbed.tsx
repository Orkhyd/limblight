import { useState } from "react";

// A YouTube video in a member's text. Nothing is loaded from YouTube's
// player until the click: the thumbnail stands in (no cookie, no script,
// and a thread of videos doesn't load a dozen players). Then the player,
// from youtube-nocookie.com.
//
// Spans, not divs: it lands inside a <p> in comments and replies.
// `referrerPolicy`: the site sends no referrer (Referrer-Policy:
// same-origin), but YouTube's player refuses to play without one
// (error 153), so this one frame gets the origin.
export const YouTubeEmbed = ({
    id,
    start,
    url,
}: {
    id: string;
    start: number;
    url: string;
}) => {
    const [playing, setPlaying] = useState(false);
    if (import.meta.env.MODE === "demo")
        return (
            <a href={url} target="_blank" rel="noopener noreferrer">
                {url}
            </a>
        );
    const params = new URLSearchParams({ rel: "0", autoplay: "1" });
    if (start > 0) params.set("start", String(start));
    return (
        <span className="yt">
            {playing ? (
                <iframe
                    className="yt__frame"
                    src={`https://www.youtube-nocookie.com/embed/${id}?${params}`}
                    title="Vidéo YouTube"
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                />
            ) : (
                <button
                    type="button"
                    className="yt__poster"
                    onClick={() => setPlaying(true)}
                    aria-label="Lire la vidéo YouTube"
                >
                    <img
                        src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
                        alt=""
                        loading="lazy"
                    />
                    <span className="yt__play" aria-hidden="true" />
                </button>
            )}
            <a
                className="yt__open mono muted"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
            >
                Ouvrir sur YouTube
            </a>
        </span>
    );
};
