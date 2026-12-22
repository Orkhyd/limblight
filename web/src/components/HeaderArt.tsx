import {
    type CSSProperties,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { type ApiFilmArt, filmArt } from "../api";

// The top of a film's, show's or profile's page: TMDB's textless
// backdrop, sharp, fading into a wash of its own colour, and the title
// logo in place of the typed title. The poster's blur (.detail__backdrop)
// is what's left when TMDB has no backdrop.

const NONE: ApiFilmArt = { backdropUrl: null, logoUrl: null };
const requests = new Map<string, Promise<ApiFilmArt>>();

// After a change in "Personnaliser": fetched again, and every page
// showing it told.
const ART_CHANGED = "film-art-changed";
export const refreshFilmArt = (kind: "movie" | "tv", tmdbId: number) => {
    const key = `${kind}:${tmdbId}`;
    requests.delete(key);
    window.dispatchEvent(new CustomEvent(ART_CHANGED, { detail: key }));
};

// null while it loads; NONE if TMDB has nothing or the call failed.
export const useFilmArt = (
    kind: "movie" | "tv",
    tmdbId: number | null | undefined,
): ApiFilmArt | null => {
    const key = tmdbId ? `${kind}:${tmdbId}` : null;
    const [loaded, setLoaded] = useState<{
        readonly key: string;
        readonly art: ApiFilmArt;
    } | null>(null);
    useEffect(() => {
        if (!key || !tmdbId) return;
        let live = true;
        const load = () => {
            let request = requests.get(key);
            if (!request) {
                request = filmArt(kind, tmdbId).catch(() => NONE);
                requests.set(key, request);
            }
            request.then((art) => {
                if (live) setLoaded({ key, art });
            });
        };
        load();
        const onChanged = (e: Event) => {
            if ((e as CustomEvent<string>).detail === key) load();
        };
        window.addEventListener(ART_CHANGED, onChanged);
        return () => {
            live = false;
            window.removeEventListener(ART_CHANGED, onChanged);
        };
    }, [key, kind, tmdbId]);
    if (!key) return NONE;
    return loaded?.key === key ? loaded.art : null;
};

// Shrunk onto a few pixels: the canvas reads them back (TMDB's images
// allow it, crossOrigin below), or throws and there's no reading.
const pixelsOf = (img: HTMLImageElement, w: number, h: number) => {
    try {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h).data;
    } catch {
        return null;
    }
};

// The image's colour: an average that counts vivid pixels far more than
// grey ones, so a dark still still gives its hue, not mud. styles.css
// takes only its hue (and a little of its chroma) at the theme's
// lightness.
const tintOf = (img: HTMLImageElement): string | null => {
    const px = pixelsOf(img, 32, 18);
    if (!px) return null;
    let r = 0;
    let g = 0;
    let b = 0;
    let weight = 0;
    for (let i = 0; i < px.length; i += 4) {
        const [R = 0, G = 0, B = 0] = [px[i], px[i + 1], px[i + 2]];
        const sat = (Math.max(R, G, B) - Math.min(R, G, B)) / 255;
        const w = sat * sat + 0.01;
        r += R * w;
        g += G * w;
        b += B * w;
        weight += w;
    }
    if (weight === 0) return null;
    return `rgb(${Math.round(r / weight)} ${Math.round(g / weight)} ${Math.round(b / weight)})`;
};

// Most logos are white, made for a dark picture; some are black; some
// are in colour. Which, for the shadow that lifts it off the page
// (styles.css): its colours are never changed.
interface LogoTone {
    readonly tone: "light" | "dark" | "mid";
    readonly colour: boolean;
}
const toneOf = (img: HTMLImageElement): LogoTone | null => {
    const px = pixelsOf(img, 48, 24);
    if (!px) return null;
    let lum = 0;
    let chroma = 0;
    let weight = 0;
    for (let i = 0; i < px.length; i += 4) {
        const a = (px[i + 3] ?? 0) / 255;
        const [r = 0, g = 0, b = 0] = [px[i], px[i + 1], px[i + 2]];
        lum += a * (0.2126 * r + 0.7152 * g + 0.0722 * b);
        chroma += (a * (Math.max(r, g, b) - Math.min(r, g, b))) / 255;
        weight += a;
    }
    if (weight === 0) return null;
    const mean = lum / weight / 255;
    return {
        tone: mean > 0.62 ? "light" : mean < 0.3 ? "dark" : "mid",
        colour: chroma / weight > 0.12,
    };
};

const Backdrop = ({ url }: { url: string }) => {
    const [tint, setTint] = useState<string | null>(null);
    return (
        <div
            className={tint ? "art art--tinted" : "art"}
            aria-hidden
            style={tint ? ({ "--art": tint } as CSSProperties) : undefined}
        >
            <img
                className="art__img"
                src={url}
                alt=""
                crossOrigin={
                    import.meta.env.MODE === "demo" ? undefined : "anonymous"
                }
                onLoad={(e) => setTint(tintOf(e.currentTarget))}
            />
        </div>
    );
};

export const HeaderArt = ({
    art,
    poster,
}: {
    art: ApiFilmArt | null;
    poster?: string | null;
}) => {
    if (art === null || art.backdropUrl === "") return null;
    if (art.backdropUrl)
        return <Backdrop key={art.backdropUrl} url={art.backdropUrl} />;
    return poster ? (
        <div className="detail__backdrop" aria-hidden>
            <img src={poster} alt="" />
        </div>
    ) : null;
};

// The detail page's poster with a shimmer skeleton while the image loads
// (skipped immediately if the browser already has it cached).
export const DetailPoster = ({
    src,
    srcSet,
    sizes,
    title,
}: {
    src: string | null | undefined;
    srcSet?: string;
    sizes?: string;
    title: string;
}) => {
    const imgRef = useRef<HTMLImageElement>(null);
    const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
    const [failedSrc, setFailedSrc] = useState<string | null>(null);

    useLayoutEffect(() => {
        const img = imgRef.current;
        if (src && img?.complete && img.naturalWidth > 0) {
            setLoadedSrc(src);
        }
    }, [src]);

    const failed = Boolean(src) && failedSrc === src;
    const ready = Boolean(src) && loadedSrc === src;
    const loading = Boolean(src) && !ready && !failed;

    return (
        <div
            className={
                loading
                    ? "detail__poster detail__poster--loading"
                    : "detail__poster"
            }
        >
            {src && !failed ? (
                <>
                    {loading && (
                        <span
                            className="detail__poster-skeleton skeleton"
                            aria-hidden="true"
                        />
                    )}
                    <img
                        ref={imgRef}
                        src={src}
                        srcSet={srcSet}
                        sizes={sizes}
                        alt={`Affiche de ${title}`}
                        onLoad={() => setLoadedSrc(src)}
                        onError={() => setFailedSrc(src)}
                    />
                </>
            ) : (
                <span className="tile__fallback">{title}</span>
            )}
        </div>
    );
};

// The page's h1: the logo, its alt the title, or the title typed out
// when there's no logo or it won't load. Shows a skeleton placeholder
// while the art or logo image is still loading, so the title doesn't
// swap under the reader's eyes.
export const DetailTitle = ({
    art,
    title,
    className,
}: {
    art: ApiFilmArt | null;
    title: string;
    className: string;
}) => {
    // The logo on screen: one already loaded, its tone read. A new one
    // (picked in "Personnaliser", VO/VF) loads off screen and takes its
    // place once ready, so the title never blinks out in between.
    const [shown, setShown] = useState<{
        readonly logo: string;
        readonly tone: LogoTone;
    } | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const wanted = art?.logoUrl && art.logoUrl !== failed ? art.logoUrl : null;
    useEffect(() => {
        if (!wanted || shown?.logo === wanted) return;
        let live = true;
        const img = new Image();
        img.crossOrigin = import.meta.env.MODE === "demo" ? null : "anonymous";
        img.onload = () => {
            if (live)
                setShown({
                    logo: wanted,
                    tone: toneOf(img) ?? { tone: "mid", colour: true },
                });
        };
        img.onerror = () => {
            if (live) setFailed(wanted);
        };
        img.src = wanted;
        return () => {
            live = false;
        };
    }, [wanted, shown?.logo]);
    // No logo wanted: the title typed out. One wanted but none ready
    // yet: the old one stays, or a skeleton holds the h1's place.
    const logo = wanted ? (shown ?? null) : null;
    const pending = art === null || (wanted !== null && logo === null);
    return (
        <h1
            className={`${className}${wanted ? " detail__title--logo" : ""}${pending ? " detail__title--pending" : ""}`}
        >
            {pending ? (
                <>
                    <span className="sr-only">{title}</span>
                    <span
                        className="detail__title-skeleton skeleton"
                        aria-hidden="true"
                    />
                </>
            ) : logo ? (
                <img
                    className="detail__logo"
                    src={logo.logo}
                    alt={title}
                    data-tone={logo.tone.tone}
                    data-colour={logo.tone.colour ? "" : undefined}
                />
            ) : (
                title
            )}
        </h1>
    );
};
