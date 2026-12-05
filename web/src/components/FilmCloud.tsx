import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ApiProfileFilm } from "../api";

// The films behind a hole of a profile's sentence, floating around it on
// dotted strings (docs/features/profiles.md). Laid out on an arc above
// the hole (below when it's near the top of the screen), each poster
// bobbing at its own pace; display only, so the pointer goes through.
//
// Smoothness: only transform and opacity ever animate (each poster on its
// own compositor layer, its shadow painted once); the strings are drawn
// once and only fade -- marching dashes repainted the whole SVG every
// frame, which is what made the first version stutter.

const POSTER_W = 64;

interface Anchor {
    readonly x: number;
    readonly y: number;
    readonly below: boolean;
}

const anchorOf = (el: HTMLElement): Anchor => {
    const r = el.getBoundingClientRect();
    return {
        x: r.left + r.width / 2 + window.scrollX,
        y: (r.top < 260 ? r.bottom : r.top) + window.scrollY,
        below: r.top < 260,
    };
};

// Where poster i of n sits, from the anchor: spread over an arc, a little
// irregular so it reads as a cloud rather than a fan.
const offsetOf = (i: number, n: number, below: boolean, maxDx: number) => {
    const spread = Math.min(150, 40 + n * 20);
    const t = n === 1 ? 0.5 : i / (n - 1);
    const angle = ((-90 - spread / 2 + t * spread) * Math.PI) / 180;
    const radius = 120 + (i % 2) * 34 + n * 4;
    const dx = Math.max(
        -maxDx,
        Math.min(maxDx, Math.cos(angle) * radius * 1.35),
    );
    const dy = Math.sin(angle) * radius * 0.85 - 20;
    return { dx, dy: below ? -dy + 30 : dy };
};

export const FilmCloud = ({
    target,
    films,
    leaving = false,
}: {
    target: HTMLElement;
    films: ReadonlyArray<ApiProfileFilm>;
    // fading out, before it's taken away
    leaving?: boolean;
}) => {
    const [anchor, setAnchor] = useState<Anchor>(() => anchorOf(target));
    useLayoutEffect(() => setAnchor(anchorOf(target)), [target]);
    useEffect(() => {
        const update = () => setAnchor(anchorOf(target));
        window.addEventListener("resize", update);
        return () => window.removeEventListener("resize", update);
    }, [target]);

    // keep the outermost posters on screen
    const margin = POSTER_W / 2 + 12;
    const maxDx = Math.max(
        60,
        Math.min(
            anchor.x - window.scrollX - margin,
            window.innerWidth - (anchor.x - window.scrollX) - margin,
        ),
    );
    const spots = films.map((f, i) => ({
        film: f,
        ...offsetOf(i, films.length, anchor.below, maxDx),
    }));

    return createPortal(
        <div
            className={leaving ? "cloud cloud--leaving" : "cloud"}
            style={{ left: anchor.x, top: anchor.y }}
            aria-hidden
        >
            <svg
                className="cloud__strings"
                width="1"
                height="1"
                aria-hidden="true"
            >
                {spots.map((s, i) => (
                    <line
                        key={s.film.tmdbId}
                        x1="0"
                        y1="0"
                        x2={s.dx}
                        y2={s.dy}
                        style={{ animationDelay: `${i * 45}ms` }}
                    />
                ))}
            </svg>
            {spots.map((s, i) => (
                <figure
                    key={s.film.tmdbId}
                    className="cloud__film"
                    style={
                        {
                            left: s.dx,
                            top: s.dy,
                            "--enter-delay": `${i * 45}ms`,
                            "--float-delay": `${-((i * 937) % 3000)}ms`,
                            "--float-time": `${3.2 + ((i * 7) % 5) * 0.35}s`,
                            "--tilt": `${((i * 53) % 9) - 4}deg`,
                        } as React.CSSProperties
                    }
                >
                    <div className="cloud__float">
                        {s.film.posterUrl ? (
                            <img
                                src={s.film.posterUrl.replace(
                                    "/w500/",
                                    "/w185/",
                                )}
                                alt=""
                            />
                        ) : (
                            <span className="cloud__fallback">
                                {s.film.title}
                            </span>
                        )}
                        <figcaption>{s.film.title}</figcaption>
                    </div>
                </figure>
            ))}
        </div>,
        document.body,
    );
};
