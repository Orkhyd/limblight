import {
    memo,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import type { ApiArchive, ApiPerson, ApiReaction } from "../api";
import { linkForSession } from "../derive";
import { gifProxyPath, ticketContent } from "../richText";
import { RichText } from "./RichText";
import { Avatar, LimblightMark } from "./ui";

export interface TicketFilm {
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
}

const TicketMessage = ({ comment }: { comment: string }) => {
    const { text, gif } = ticketContent(comment);
    const quote = useRef<HTMLSpanElement>(null);
    const [fits, setFits] = useState(!text);
    const [failed, setFailed] = useState(false);
    useLayoutEffect(() => {
        const el = quote.current;
        if (!gif || !el || failed) return;
        // Test the actual line clamp at the narrower width, including
        // after the web font loads. Never shorten a quote to add a GIF.
        const measure = () => {
            el.dataset.measure = "";
            // Descenders can extend a few pixels past the last line box.
            const line = Number.parseFloat(getComputedStyle(el).lineHeight);
            setFits(el.scrollHeight - el.clientHeight < line / 2);
            delete el.dataset.measure;
        };
        const observer = new ResizeObserver(measure);
        observer.observe(el.parentElement ?? el);
        document.fonts.addEventListener("loadingdone", measure);
        return () => {
            observer.disconnect();
            document.fonts.removeEventListener("loadingdone", measure);
        };
    }, [gif, failed]);
    const preview = gif && fits && !failed;
    return (
        <span className="stub__message">
            {text ? (
                <span
                    ref={quote}
                    className={
                        text.length > 80
                            ? "stub__quote stub__quote--long"
                            : "stub__quote"
                    }
                >
                    {"« "}
                    <RichText text={text} inLink />
                    {" »"}
                </span>
            ) : (
                !preview && (
                    <span className="stub__quote">Voir le commentaire ↗</span>
                )
            )}
            {preview && (
                <img
                    className="stub__gif"
                    src={gifProxyPath(gif)}
                    alt="GIF"
                    draggable={false}
                    loading="lazy"
                    onError={() => setFailed(true)}
                />
            )}
        </span>
    );
};

export const CommentTicket = ({
    href,
    person,
    film,
    comment,
    rating,
    date,
    className,
    tabIndex,
    posterSize = "w185",
}: {
    href: string;
    person: ApiPerson | undefined;
    film: TicketFilm | undefined;
    comment: string;
    rating: number | null;
    date?: string;
    className?: string;
    tabIndex?: number;
    posterSize?: "w185" | "w342";
}) => {
    return (
        <a
            className={className ? `stub ${className}` : "stub"}
            href={href}
            tabIndex={tabIndex}
            draggable={false}
        >
            <span className="stub__print">
                {film?.posterUrl ? (
                    <img
                        loading="lazy"
                        src={film.posterUrl.replace(
                            "/w500/",
                            `/${posterSize}/`,
                        )}
                        alt=""
                        draggable={false}
                    />
                ) : (
                    <span>{film?.year ?? "LL"}</span>
                )}
            </span>
            <span className="stub__paper">
                <span className="stub__top">
                    <Avatar person={person} />
                    <strong>{person?.name ?? "?"}</strong>
                    {rating !== null && (
                        <span className="stub__mark">
                            {rating}
                            <small>/10</small>
                            <svg aria-hidden="true" viewBox="0 0 64 42">
                                <path d="M47 4C25 -2 0 10 3 26C6 45 63 42 61 19C59 3 37 2 21 9" />
                            </svg>
                        </span>
                    )}
                </span>
                <TicketMessage key={comment} comment={comment} />
                <span className="stub__foot">
                    <span className="stub__title">
                        {film?.title ?? "Un flim"}
                        {film?.year && ` · ${film.year}`}
                    </span>
                    {date && <span className="stub__date">{date}</span>}
                </span>
            </span>
        </a>
    );
};

// Keep one ticket per film while the archive is being searched.
const deal = (archive: ApiArchive) => {
    const pool = archive.reactions.filter((r) => r.comment?.trim());
    const films = new Set<number>();
    const cards: ApiReaction[] = [];
    while (pool.length && cards.length < 16) {
        const i = Math.floor(Math.random() * pool.length);
        const r = pool[i];
        const last = pool.pop();
        if (last && i < pool.length) pool[i] = last;
        if (!r || films.has(r.tmdbId)) continue;
        const { text, gif } = ticketContent(r.comment ?? "");
        if (!text && !gif) continue;
        films.add(r.tmdbId);
        cards.push(r);
    }
    return cards;
};

const Ticket = ({
    archive,
    review,
    copy,
}: {
    archive: ApiArchive;
    review: ApiReaction;
    copy: boolean;
}) => (
    <CommentTicket
        href={linkForSession(archive, review.sessionId)}
        person={archive.people[review.personId]}
        film={archive.films[String(review.tmdbId)]}
        comment={review.comment ?? ""}
        rating={review.rating}
        tabIndex={copy ? -1 : undefined}
    />
);

const Reel = memo(
    ({ archive, cards }: { archive: ApiArchive; cards: ApiReaction[] }) => {
        const ref = useRef<HTMLDivElement>(null);
        const [paused, setPaused] = useState(
            () => matchMedia("(prefers-reduced-motion: reduce)").matches,
        );
        const loop = cards.length >= 2;
        const copies = loop ? Math.max(2, 1 + Math.ceil(6 / cards.length)) : 1;
        useEffect(() => {
            const el = ref.current;
            if (!el || paused || !loop) return;
            // Move the native scroller itself so touch and trackpad input start
            // exactly where the tickets are. Ignore time spent in a hidden tab.
            let frame = 0,
                last = 0,
                fraction = 0;
            const tick = (now: number) => {
                if (last && !el.matches(":hover, :focus-within")) {
                    const distance =
                        Math.min(now - last, 50) * 0.032 + fraction;
                    fraction = distance % 1;
                    if (distance >= 1) {
                        const period =
                            el.firstElementChild?.getBoundingClientRect().width;
                        if (period)
                            el.scrollLeft =
                                (el.scrollLeft + Math.floor(distance)) % period;
                    }
                }
                last = now;
                frame = requestAnimationFrame(tick);
            };
            const observer = new IntersectionObserver(([entry]) => {
                cancelAnimationFrame(frame);
                last = 0;
                if (entry?.isIntersecting) frame = requestAnimationFrame(tick);
            });
            observer.observe(el);
            return () => {
                observer.disconnect();
                cancelAnimationFrame(frame);
            };
        }, [paused, loop]);
        return (
            <div className="reel">
                <div
                    className="reel__window"
                    ref={ref}
                    onTouchStart={() => setPaused(true)}
                    onWheel={(e) => {
                        if (e.deltaX) setPaused(true);
                    }}
                >
                    {Array.from({ length: copies }, (_, copy) => (
                        <div
                            className="reel__strip"
                            key={String(copy)}
                            aria-hidden={copy > 0}
                        >
                            {cards.map((r) => (
                                <Ticket
                                    key={r.tmdbId}
                                    archive={archive}
                                    review={r}
                                    copy={copy > 0}
                                />
                            ))}
                        </div>
                    ))}
                </div>
            </div>
        );
    },
);

const Projection = () => (
    <>
        <span className="projector__head" aria-hidden="true">
            <span className="projector__beam" />
            <svg viewBox="0 0 564 800" aria-hidden="true">
                <LimblightMark />
            </svg>
            <span className="projector__lens" />
        </span>
        <span className="projector__word" aria-hidden="true">
            <span className="projector__head">
                <span className="projector__beam" />
            </span>
        </span>
        <span className="sr-only">Limblight</span>
    </>
);

export const Minuit = memo(({ archive }: { archive: ApiArchive }) => {
    const [active, setActive] = useState(false);
    const stage = useRef<HTMLSpanElement>(null);
    const lens = useRef<HTMLButtonElement>(null);
    const [lit, setLit] = useState(false);
    useEffect(() => {
        if (!active) {
            stage.current?.style.removeProperty("--tilt");
            setLit(false);
            return;
        }
        // Wait for the actual turn, including a reversal interrupted by a
        // second click. Reduced motion has no transition to wait for.
        let current = true;
        const turns =
            stage.current?.querySelector("svg")?.getAnimations() ?? [];
        Promise.allSettled(turns.map((turn) => turn.finished)).then(() => {
            if (current) setLit(true);
        });
        return () => {
            current = false;
        };
    }, [active]);
    const cards = useMemo(() => deal(archive), [archive]);
    return (
        <section className="minuit" aria-label="Limblight">
            <h1 className="projector" aria-label="Limblight">
                <span
                    className="projector__scene"
                    data-active={active}
                    ref={stage}
                    data-tracking={lit}
                    onPointerMove={(event) => {
                        if (
                            !active ||
                            !lens.current ||
                            event.pointerType === "touch"
                        )
                            return;
                        const scene = event.currentTarget;
                        // The fixed switch shares the notch's centre. Ease back
                        // to level near it instead of flipping as x crosses 0.
                        const { left, top, width, height } =
                            lens.current.getBoundingClientRect();
                        const dx = event.clientX - left - width / 2;
                        const dy = event.clientY - top - height / 2;
                        const angle =
                            (Math.atan2(dy, Math.max(dx, width / 2)) * 180) /
                            Math.PI;
                        const reach = Math.min(
                            1,
                            Math.max(0, dx / (width / 2)),
                        );
                        scene.style.setProperty(
                            "--tilt",
                            `${Math.max(-15, Math.min(15, angle)) * reach}deg`,
                        );
                    }}
                    onPointerLeave={(event) =>
                        event.currentTarget.style.removeProperty("--tilt")
                    }
                >
                    <Projection />
                    <button
                        ref={lens}
                        type="button"
                        className="projector__switch"
                        aria-label="Projecteur Limblight"
                        aria-pressed={active}
                        title={
                            active
                                ? "Éteindre le projecteur"
                                : "Allumer le projecteur"
                        }
                        onClick={() => {
                            setActive((on) => !on);
                        }}
                    />
                </span>
            </h1>
            {!!cards.length && <Reel archive={archive} cards={cards} />}
        </section>
    );
});
