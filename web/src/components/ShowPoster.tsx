import { href } from "../router";

// TMDB serves a poster at fixed widths; the URL holds the one asked for.
const WIDTHS = [185, 342, 500, 780] as const;
export const atWidth = (url: string, width: number) =>
    url.replace(/\/w\d+\//, `/w${width}/`);
export const posterSrcSet = (url: string) =>
    WIDTHS.map((width) => `${atWidth(url, width)} ${width}w`).join(", ");

// A show's poster as a link to its page, with the title as a fallback
// when TMDB has no image.
//
// Every width is offered and the browser picks the one its screen needs
// from `sizes` (how wide the poster is drawn, in CSS px): a phone at 3x
// draws a 92 px card from the 342 px one, a 260 px poster on the show's
// page from the 780 px one. The first version fetched the 185 px image
// everywhere and let the browser stretch it.
export const ShowPoster = ({
    tmdbId,
    title,
    posterUrl,
    sizes = "92px",
}: {
    tmdbId: number;
    title: string;
    posterUrl: string | null;
    sizes?: string;
}) => (
    <a className="show__poster" href={href.show(tmdbId)} tabIndex={-1}>
        {posterUrl ? (
            <img
                src={atWidth(posterUrl, 342)}
                srcSet={posterSrcSet(posterUrl)}
                sizes={sizes}
                alt=""
                loading="lazy"
            />
        ) : (
            <span className="tile__fallback">{title}</span>
        )}
    </a>
);
