import {
    type CSSProperties,
    type MouseEvent,
    type PointerEvent,
    type ReactNode,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import type { ApiEventFilm } from "../../api";
import { SeenSeal, SeenSheet, type SeenSheetData } from "./SeenMarks";
import type { PosterColorInfo, TombDesign } from "./types";
import "./TombDvdCase.css";

// An opening Blu-ray/DVD keep-case dressed by one of the 50 case designs.
// Geometry: the tray box (back, spine, edges, disc tray) stays put while the
// front lid swings on its left hinge; everything is driven by CSS custom
// properties bound from the design, plus data-* selectors for the
// architectural variants (material, accent, inside, disc, hub).
//
// Everything printed on the case is the film's own copy (title, director,
// year, runtime, rating, genres) plus La Hotte 2026 / Limblight edition
// lines.
// The design's catalogue identity (name, code, house, specs, target colour)
// only drives the look and is never rendered.

/** The box-customisation menu behind the case's "Modifier" trigger: a new
 *  box, one step back through this film's boxes, cancelling that step, and
 *  back to the poster's own box. Omitted, the trigger is not rendered. */
export interface BoxControls {
    readonly reroll: () => void;
    readonly back: () => void;
    readonly forward: () => void;
    readonly reset: () => void;
    readonly canGoBack: boolean;
    readonly canGoForward: boolean;
    readonly canReset: boolean;
}

export interface TombDvdCaseProps {
    readonly film: ApiEventFilm;
    readonly design: TombDesign;
    readonly dominantColor?: PosterColorInfo;
    readonly filmIndex: number;
    readonly totalFilms: number;
    readonly defaultOpen?: boolean;
    readonly compact?: boolean;
    /** Box customisation, kept behind the discreet "Modifier" menu. */
    readonly boxControls?: BoxControls;
    /** A note stuck inside the lid: why the member who dropped this flim
     *  in the seasonal sack says it belongs there, signed with their name
     *  when it is known. Only their own words go on it. */
    readonly postIt?: {
        readonly text: string;
        readonly author: string | null;
    } | null;
    /** Seen during the event: a seal on the front, and the day(s) and
     *  names on a sheet tucked under the disc (SeenMarks.tsx). */
    readonly seen?: SeenSheetData | null;
}

type TombMode = "closed" | "open" | "back";

const pad2 = (n: number): string => String(n).padStart(2, "0");

const formatRuntime = (minutes: number | null): string | null => {
    if (minutes == null || minutes <= 0) return null;
    if (minutes < 60) return `${minutes} min`;
    // non-breaking spaces: "2 h 02" never splits across lines
    return `${Math.floor(minutes / 60)} h ${pad2(minutes % 60)}`;
};

const formatRating = (rating: number | null): string | null =>
    rating == null || rating <= 0 ? null : rating.toFixed(1);

const clip = (text: string, max: number): string =>
    text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const joinParts = (parts: ReadonlyArray<string | null | undefined>): string =>
    parts.filter((p): p is string => p != null && p !== "").join(" · ");

// The shells you can actually see into. Their disc well and the back of
// their lid let a blurred bloom of the poster through; every other shell
// (board, steel, linen, lacquer, resin) is opaque and shows nothing of the
// cover from the inside. Keep this in step with the translucent
// `[data-material]` rules in TombDvdCase.css.
const TRANSLUCENT_MATERIALS: ReadonlySet<TombDesign["shellMaterial"]> = new Set(
    ["polycarbonate", "frosted-crystal", "smoked-acrylic"],
);

interface FrontFaceData {
    readonly film: ApiEventFilm;
    readonly design: TombDesign;
}

interface FaceData extends FrontFaceData {
    readonly runtime: string | null;
    readonly rating: string | null;
    readonly genres: string;
    readonly filmNo: string;
    readonly total: string;
}

export const tombStyleVars = (
    design: TombDesign,
    dominantHex?: string,
): Record<string, string> => ({
    "--tomb-shell": design.shellBg,
    "--tomb-border": design.shellBorder,
    "--tomb-glow": design.shellGlow,
    "--tomb-ink": design.shellText,
    "--tomb-accent": design.accentColor,
    "--tomb-spine": design.spineBg,
    "--tomb-spine-dark": design.spineDark,
    "--tomb-tray": design.trayBg,
    "--tomb-well": design.wellBg,
    "--tomb-inside": design.insideBg,
    "--tomb-back": design.backBg,
    "--tomb-disc": design.discGradient,
    "--tomb-ring": design.discRingColor,
    "--tomb-disc-ink": design.discInkColor,
    "--tomb-shutter": design.shutterBg ?? "transparent",
    "--tomb-shutter-ink": design.shutterInk ?? design.shellText,
    "--tomb-dominant": dominantHex ?? design.targetHex,
});

// The film's credits as label/value rows for the printed tables.
type Row = readonly [string, string];

const creditRows = (d: FaceData): ReadonlyArray<Row> => [
    ["Réal.", d.film.director ?? "—"],
    ["Année", d.film.year == null ? "—" : String(d.film.year)],
    ["Durée", d.runtime ?? "—"],
    ["Note", d.rating == null ? "—" : `★ ${d.rating}`],
    ["Genre", d.genres || "—"],
];

const pickRows = (
    d: FaceData,
    keys: ReadonlyArray<string>,
): ReadonlyArray<Row> => creditRows(d).filter(([k]) => keys.includes(k));

const Rows = ({ rows }: { readonly rows: ReadonlyArray<Row> }) => (
    <>
        {rows.map(([k, v]) => (
            <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
            </div>
        ))}
    </>
);

const metaLine = (d: FaceData): string =>
    joinParts([
        d.film.year == null ? null : String(d.film.year),
        d.runtime,
        d.rating == null ? null : `★ ${d.rating}`,
    ]);

const Clips = () => (
    <>
        <i className="tomb-clip tomb-clip--a" aria-hidden="true" />
        <i className="tomb-clip tomb-clip--b" aria-hidden="true" />
    </>
);

// ---- Front accent (over/around the poster insert) ----

const FrontAccent = ({ d }: { readonly d: FrontFaceData }): ReactNode => {
    const { design, film } = d;
    switch (design.frontAccent) {
        case "shutter-bar":
            return (
                <div className="tomb-acc tomb-acc--shutter" aria-hidden="true">
                    <span className="tomb-acc__slot" />
                    <span>LIMBLIGHT</span>
                    <span className="tomb-acc__grow">ÉDITION 2026</span>
                    <span className="tomb-acc__slot" />
                </div>
            );
        case "hype-sticker":
            return (
                <div className="tomb-acc tomb-acc--sticker" aria-hidden="true">
                    <strong>★ 2026</strong>
                    <span>ÉDITION</span>
                    <span>LA HOTTE</span>
                </div>
            );
        case "foil-frame":
            return (
                <div className="tomb-acc tomb-acc--foil" aria-hidden="true">
                    <i className="tomb-acc__corner tomb-acc__corner--tl" />
                    <i className="tomb-acc__corner tomb-acc__corner--tr" />
                    <i className="tomb-acc__corner tomb-acc__corner--bl" />
                    <i className="tomb-acc__corner tomb-acc__corner--br" />
                    <span className="tomb-acc__plate">
                        {clip(film.title, 34)}
                    </span>
                </div>
            );
        case "steel-emboss":
            return (
                <div className="tomb-acc tomb-acc--steel" aria-hidden="true">
                    <span>{clip(film.title, 30)}</span>
                    <small>
                        {joinParts([
                            film.director,
                            film.year?.toString() ?? null,
                        ]) || "LIMBLIGHT"}
                    </small>
                </div>
            );
        case "blind-monolith":
            return (
                <div className="tomb-acc tomb-acc--monolith" aria-hidden="true">
                    <span className="tomb-acc__blind">LIMBLIGHT</span>
                    <small>
                        {joinParts([
                            "ÉDITION 2026",
                            film.year?.toString() ?? null,
                        ])}
                    </small>
                </div>
            );
        case "holo-band":
            return (
                <div className="tomb-acc tomb-acc--holo" aria-hidden="true">
                    <span>LA HOTTE 2026 · ÉDITION</span>
                </div>
            );
        case "index-stripe":
            return (
                <div className="tomb-acc tomb-acc--index" aria-hidden="true">
                    <span>DVD VIDÉO · ZONE 2</span>
                </div>
            );
    }
};

const FallbackCover = ({ d }: { readonly d: FrontFaceData }) => (
    <div className="tomb-cover-fallback">
        <span className="tomb-cover-fallback__kicker">
            LA HOTTE 2026 · ÉDITION
        </span>
        <strong className="tomb-cover-fallback__title">{d.film.title}</strong>
        {d.film.director ? (
            <span className="tomb-cover-fallback__by">{d.film.director}</span>
        ) : null}
        <span className="tomb-cover-fallback__year">{d.film.year ?? "—"}</span>
    </div>
);

export interface TombFrontCoverProps {
    readonly film: ApiEventFilm;
    readonly design: TombDesign;
    readonly decorative?: boolean;
    /** Wears the "seen during the event" seal (SeenMarks.tsx). */
    readonly seen?: boolean;
}

export function TombFrontCover({
    film,
    design,
    decorative = false,
    seen = false,
}: TombFrontCoverProps) {
    const face: FrontFaceData = { film, design };
    return (
        <>
            <div className="tomb-insert">
                {film.posterUrl ? (
                    <img
                        className="tomb-poster"
                        src={film.posterUrl}
                        alt={decorative ? "" : film.title}
                        loading={decorative ? "eager" : "lazy"}
                        decoding="async"
                        draggable={false}
                    />
                ) : (
                    <FallbackCover d={face} />
                )}
                <FrontAccent d={face} />
                {seen ? <SeenSeal /> : null}
            </div>
            <div className="tomb-emboss" aria-hidden="true">
                LIMBLIGHT
            </div>
            <div className="tomb-pegs" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
            </div>
            <div className="tomb-crease" aria-hidden="true" />
            <div className="tomb-sheen" aria-hidden="true" />
        </>
    );
}

// ---- Inside of the lid (left flap once opened) ----

const InsidePanel = ({ d }: { readonly d: FaceData }): ReactNode => {
    const { design, film, genres } = d;
    switch (design.insideStyle) {
        case "tomb-spec":
            return (
                <div className="tomb-in tomb-in--spec">
                    <div className="tomb-in__spec-head">
                        <span>LA HOTTE 2026</span>
                        <span>
                            DVD {d.filmNo}/{d.total}
                        </span>
                    </div>
                    <strong className="tomb-in__spec-name">
                        {film.year ?? "—"}
                    </strong>
                    <span className="tomb-in__spec-film">
                        {clip(film.title, 48)}
                    </span>
                    <dl className="tomb-spec-table">
                        <Rows
                            rows={pickRows(d, [
                                "Réal.",
                                "Durée",
                                "Note",
                                "Genre",
                            ])}
                        />
                    </dl>
                    {film.overview ? (
                        <p className="tomb-in__spec-text">
                            {clip(film.overview, 220)}
                        </p>
                    ) : null}
                    <span className="tomb-in__foot">
                        LIMBLIGHT · ÉDITION 2026
                    </span>
                </div>
            );
        case "cinema-ticket":
            return (
                <div className="tomb-in tomb-in--ticket">
                    <div className="tomb-booklet">
                        <span className="tomb-booklet__kicker">
                            LIVRET · LA HOTTE 2026
                        </span>
                        <strong className="tomb-booklet__title">
                            {clip(film.title, 48)}
                        </strong>
                        {film.director ? (
                            <span className="tomb-booklet__by">
                                un film de {film.director}
                            </span>
                        ) : null}
                        <span className="tomb-booklet__meta">
                            {metaLine(d)}
                        </span>
                        {genres ? (
                            <span className="tomb-booklet__genres">
                                {genres}
                            </span>
                        ) : null}
                    </div>
                    <div className="tomb-ticket">
                        <span className="tomb-ticket__star">★ SÉANCE 2026</span>
                        <strong>{clip(film.title, 26)}</strong>
                        <span>SALLE {d.filmNo} · LIMBLIGHT</span>
                        <span className="tomb-ticket__stub">
                            N° {d.filmNo}/{d.total}
                        </span>
                    </div>
                    <Clips />
                </div>
            );
        case "witch-parchment":
            return (
                <div className="tomb-in tomb-in--parchment">
                    <div className="tomb-filmstrip" aria-hidden="true" />
                    <div className="tomb-parchment">
                        <span className="tomb-parchment__kicker">
                            Note de projection — La Hotte 2026
                        </span>
                        <strong className="tomb-parchment__title">
                            {clip(film.title, 44)}
                        </strong>
                        <span>
                            {film.director
                                ? `Un film de ${film.director}`
                                : "Réalisateur inconnu"}
                            {film.year == null ? "." : `, ${film.year}.`}
                        </span>
                        <span>{joinParts([d.runtime, genres || null])}</span>
                        {d.rating ? <span>Cote : {d.rating} / 10</span> : null}
                        <span className="tomb-parchment__sig">
                            — Limblight, séance de Noël 2026
                        </span>
                    </div>
                    <Clips />
                </div>
            );
        case "lobby-pocket":
            return (
                <div className="tomb-in tomb-in--pocket">
                    <div className="tomb-lobby-card">
                        <span className="tomb-lobby-card__kicker">
                            LOBBY CARD N° {d.filmNo}
                        </span>
                        <strong>{clip(film.title, 40)}</strong>
                        {film.director ? <span>{film.director}</span> : null}
                        <span>{metaLine(d)}</span>
                        {genres ? <em>{genres}</em> : null}
                    </div>
                    <div className="tomb-pocket">
                        <span>LIMBLIGHT · ÉDITION 2026</span>
                    </div>
                </div>
            );
        case "steel-certificate":
            return (
                <div className="tomb-in tomb-in--cert">
                    {film.posterUrl ? (
                        <img
                            className="tomb-cert-art"
                            src={film.posterUrl}
                            alt=""
                            loading="lazy"
                            draggable={false}
                        />
                    ) : (
                        <div className="tomb-cert-art tomb-cert-art--void" />
                    )}
                    <div className="tomb-cert-card">
                        <span className="tomb-cert-card__kicker">
                            ÉDITION 2026 · LIMBLIGHT
                        </span>
                        <strong>{clip(film.title, 40)}</strong>
                        <span>
                            {joinParts([
                                film.director,
                                film.year?.toString() ?? null,
                            ])}
                        </span>
                        <dl>
                            <Rows
                                rows={pickRows(d, ["Durée", "Note", "Genre"])}
                            />
                        </dl>
                        <span className="tomb-cert-card__num">
                            DVD {d.filmNo} / {d.total}
                        </span>
                    </div>
                </div>
            );
        case "dither-plate":
            return (
                <div className="tomb-in tomb-in--dither">
                    <div className="tomb-dither-field" aria-hidden="true" />
                    <div className="tomb-dither-plate">
                        <span className="tomb-dither-plate__kicker">
                            SÉANCE {d.filmNo} · LA HOTTE 2026
                        </span>
                        <strong>{clip(film.title, 36)}</strong>
                        <span className="tomb-dither-plate__coords">
                            {metaLine(d) || "—"}
                        </span>
                        <dl>
                            <Rows
                                rows={pickRows(d, ["Réal.", "Durée", "Genre"])}
                            />
                        </dl>
                    </div>
                    <i
                        className="tomb-screw tomb-screw--a"
                        aria-hidden="true"
                    />
                    <i
                        className="tomb-screw tomb-screw--b"
                        aria-hidden="true"
                    />
                </div>
            );
        case "prism-manifest":
            return (
                <div className="tomb-in tomb-in--prism">
                    <div className="tomb-prism-frame">
                        <span className="tomb-prism-frame__kicker">
                            PROGRAMME · LA HOTTE 2026
                        </span>
                        <div className="tomb-prism-bar" aria-hidden="true" />
                        <strong className="tomb-prism-index">
                            {d.filmNo}
                            <small>/{d.total}</small>
                        </strong>
                        <strong className="tomb-prism-title">
                            {clip(film.title, 40)}
                        </strong>
                        <ul>
                            {film.director ? <li>{film.director}</li> : null}
                            <li>{metaLine(d) || "—"}</li>
                            {genres ? <li>{genres}</li> : null}
                        </ul>
                        <span className="tomb-prism-frame__foot">
                            DVD VIDÉO — ZONE 2
                        </span>
                    </div>
                </div>
            );
        case "archive-index":
            return (
                <div className="tomb-in tomb-in--archive">
                    <div className="tomb-archive-roman">{d.filmNo}</div>
                    <div className="tomb-archive-rule" aria-hidden="true" />
                    <div className="tomb-archive-body">
                        <span className="tomb-archive-body__kicker">
                            CINÉMATHÈQUE · LIMBLIGHT
                        </span>
                        <strong>{clip(film.title, 40)}</strong>
                        <dl>
                            <Rows rows={creditRows(d)} />
                        </dl>
                        <span className="tomb-archive-body__foot">
                            LA HOTTE 2026 — ÉDITION
                        </span>
                    </div>
                </div>
            );
    }
};

// ---- Optical disc ----

const DiscArt = ({
    d,
    pathId,
}: {
    readonly d: FaceData;
    readonly pathId: string;
}) => {
    const { design, film } = d;
    const outer = `${clip(film.title.toUpperCase(), 30)} · LIMBLIGHT · ÉDITION 2026 · DVD VIDÉO ·`;
    const inner = joinParts([
        "LA HOTTE 2026",
        film.year?.toString() ?? null,
        `${d.filmNo}/${d.total}`,
    ]);
    return (
        <span className="tomb-disc-surface">
            <span className="tomb-disc-base" />
            {design.discFinish === "picture-disc" && film.posterUrl ? (
                <img
                    className="tomb-disc-picture"
                    src={film.posterUrl}
                    alt=""
                    loading="lazy"
                    draggable={false}
                />
            ) : null}
            <span className="tomb-disc-finish" />
            <span className="tomb-disc-rings" />
            <span className="tomb-disc-clear" />
            <svg
                className="tomb-disc-type"
                viewBox="0 0 100 100"
                aria-hidden="true"
            >
                <defs>
                    <path
                        id={`${pathId}-o`}
                        d="M50,50 m-40,0 a40,40 0 1,1 80,0 a40,40 0 1,1 -80,0"
                    />
                    <path
                        id={`${pathId}-i`}
                        d="M50,50 m-27,0 a27,27 0 1,1 54,0 a27,27 0 1,1 -54,0"
                    />
                </defs>
                <text className="tomb-disc-type__outer">
                    <textPath href={`#${pathId}-o`}>{outer}</textPath>
                </text>
                <text className="tomb-disc-type__inner">
                    <textPath href={`#${pathId}-i`}>{inner}</textPath>
                </text>
            </svg>
        </span>
    );
};

const ShuffleIcon = () => (
    <svg
        className="tomb-btn__icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
    >
        <path d="M1.5 4.5h2.6c1.3 0 2.1.6 2.8 1.6l2.2 3.8c.7 1 1.5 1.6 2.8 1.6h2.6" />
        <path d="M1.5 11.5h2.6c1.3 0 2.1-.6 2.8-1.6M9.1 6.1c.7-1 1.5-1.6 2.8-1.6h2.6" />
        <path d="M12.6 2.6l1.9 1.9-1.9 1.9M12.6 9.6l1.9 1.9-1.9 1.9" />
    </svg>
);

const PencilIcon = () => (
    <svg
        className="tomb-btn__icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
    >
        <path d="M10.4 2.6l3 3-7.4 7.4-3.5.5.5-3.5z" />
        <path d="M9.1 3.9l3 3" />
    </svg>
);

const BackIcon = () => (
    <svg
        className="tomb-btn__icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
    >
        <path d="M6.2 3.4L2.6 7l3.6 3.6" />
        <path d="M2.6 7h6.6a4 4 0 0 1 0 8H7" />
    </svg>
);

const ForwardIcon = () => (
    <svg
        className="tomb-btn__icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
    >
        <path d="M9.8 3.4L13.4 7l-3.6 3.6" />
        <path d="M13.4 7H6.8a4 4 0 0 0 0 8H9" />
    </svg>
);

const DefaultIcon = () => (
    <svg
        className="tomb-btn__icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
    >
        <circle cx="8" cy="8" r="5.6" />
        <circle cx="8" cy="8" r="1.7" />
    </svg>
);

export function TombDvdCase({
    film,
    design,
    dominantColor,
    filmIndex,
    totalFilms,
    defaultOpen = false,
    compact = false,
    boxControls,
    postIt = null,
    seen = null,
}: TombDvdCaseProps) {
    const initialMode: TombMode = defaultOpen ? "open" : "closed";
    const [seenKey, setSeenKey] = useState(film.key);
    const [mode, setMode] = useState<TombMode>(initialMode);
    const [ejected, setEjected] = useState(false);
    const [editOpen, setEditOpen] = useState(false);
    // Another film resets the case (render-time reset, no effect). Another
    // design on the same film keeps it as it is, open or flipped, so a
    // reroll shows the new interior, disc or back in place.
    if (seenKey !== film.key) {
        setSeenKey(film.key);
        setMode(initialMode);
        setEjected(false);
        // Another film starts with the menu shut, never someone else's.
        setEditOpen(false);
    }

    const caseRef = useRef<HTMLDivElement>(null);
    const toolsRef = useRef<HTMLDivElement>(null);
    const editBtnRef = useRef<HTMLButtonElement>(null);
    const pathId = `tomb${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const editMenuId = `${pathId}-edit`;

    // Escape and a click anywhere else shut the menu; Escape hands focus
    // back to its trigger. The modal's own Escape handler closes the
    // dialog, so this one stops the event while the menu is the thing
    // on top.
    useEffect(() => {
        if (!editOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            setEditOpen(false);
            editBtnRef.current?.focus();
        };
        const onPointerDown = (e: Event) => {
            const target = e.target;
            if (target instanceof Node && toolsRef.current?.contains(target)) {
                return;
            }
            setEditOpen(false);
        };
        document.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("pointerdown", onPointerDown, true);
        return () => {
            document.removeEventListener("keydown", onKeyDown, true);
            document.removeEventListener("pointerdown", onPointerDown, true);
        };
    }, [editOpen]);

    const go = (next: TombMode) => {
        setMode(next);
        if (next !== "open") setEjected(false);
    };

    const handleMove = (e: PointerEvent<HTMLDivElement>) => {
        const el = caseRef.current;
        if (!el) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const nx = Math.min(
            0.5,
            Math.max(-0.5, (e.clientX - rect.left) / rect.width - 0.5),
        );
        const ny = Math.min(
            0.5,
            Math.max(-0.5, (e.clientY - rect.top) / rect.height - 0.5),
        );
        el.style.setProperty("--rx", `${(-ny * 16).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${(nx * 22).toFixed(2)}deg`);
        el.style.setProperty("--gx", `${((nx + 0.5) * 100).toFixed(1)}%`);
        el.style.setProperty("--gy", `${((ny + 0.5) * 100).toFixed(1)}%`);
    };

    const handleLeave = () => {
        const el = caseRef.current;
        if (!el) return;
        for (const prop of ["--rx", "--ry", "--gx", "--gy"]) {
            el.style.removeProperty(prop);
        }
    };

    const handleDisc = (e: MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        if (mode === "open") setEjected((v) => !v);
    };

    const runtime = formatRuntime(film.runtimeMinutes);
    const faces: FaceData = {
        film,
        design,
        runtime,
        rating: formatRating(film.rating),
        genres: film.genres.slice(0, 3).join(" / "),
        filmNo: pad2(filmIndex + 1),
        total: pad2(Math.max(totalFilms, filmIndex + 1)),
    };

    const style = tombStyleVars(design, dominantColor?.hex) as CSSProperties;

    const translucent =
        TRANSLUCENT_MATERIALS.has(design.shellMaterial) &&
        film.posterUrl != null;
    const isOpen = mode === "open";
    const caseClass = [
        "tomb-case",
        isOpen ? "is-open" : "",
        mode === "back" ? "is-back" : "",
        ejected ? "is-ejected" : "",
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <div
            className={compact ? "tomb-dvd is-compact" : "tomb-dvd"}
            style={style}
            data-mode={mode}
            data-material={design.shellMaterial}
            data-accent={design.frontAccent}
            data-inside={design.insideStyle}
            data-disc={design.discFinish}
            data-hub={design.hubStyle}
        >
            <div
                className="tomb-scene"
                onPointerMove={handleMove}
                onPointerLeave={handleLeave}
            >
                <div className="tomb-floor" aria-hidden="true" />
                {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard users get the action buttons below */}
                {/* biome-ignore lint/a11y/noStaticElementInteractions: mouse shortcut mirroring the open/close button */}
                <div
                    ref={caseRef}
                    className={caseClass}
                    onClick={() => go(mode === "closed" ? "open" : "closed")}
                >
                    {/* ---- tray box ---- */}
                    <div className="tomb-face tomb-tray-base">
                        {translucent ? (
                            <img
                                className="tomb-tray-peek"
                                src={film.posterUrl ?? undefined}
                                alt=""
                                loading="lazy"
                                draggable={false}
                            />
                        ) : null}
                        <div className="tomb-tray-tex" aria-hidden="true" />
                        <div className="tomb-well" aria-hidden="true" />
                        <span className="tomb-hub" aria-hidden="true" />
                        <button
                            type="button"
                            className="tomb-disc"
                            onClick={handleDisc}
                            disabled={!isOpen}
                            tabIndex={isOpen ? 0 : -1}
                            aria-pressed={ejected}
                            aria-label={
                                ejected
                                    ? "Remettre le disque en place"
                                    : "Éjecter le disque"
                            }
                        >
                            <span className="tomb-disc-spin">
                                <span className="tomb-disc-boost">
                                    <DiscArt d={faces} pathId={pathId} />
                                </span>
                            </span>
                            <span className="tomb-disc-spec" />
                        </button>
                        {design.shutterBg ? (
                            <div className="tomb-shutter" aria-hidden="true">
                                <i className="tomb-shutter__window" />
                                <span className="tomb-shutter__name">
                                    LA HOTTE 26
                                </span>
                                <i className="tomb-shutter__rivet" />
                            </div>
                        ) : null}
                        {/* Tucked under the disc's lower rim, in the spot
                            the tray's printed label takes otherwise: found
                            by opening the case, like the note in the lid. */}
                        {seen ? (
                            <SeenSheet data={seen} />
                        ) : (
                            <div className="tomb-tray-label" aria-hidden="true">
                                <span>LIMBLIGHT · ÉDITION 2026</span>
                                <span>
                                    DVD {faces.filmNo}/{faces.total} · ZONE 2 ·
                                    DVD VIDÉO
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="tomb-face tomb-back">
                        <div className="tomb-back-skin" aria-hidden="true" />
                        <div className="tomb-back-body">
                            <div className="tomb-back__head">
                                <span>LIMBLIGHT</span>
                                <span>ÉDITION 2026</span>
                            </div>
                            <strong className="tomb-back__title">
                                {film.title}
                            </strong>
                            <span className="tomb-back__meta">
                                {joinParts([
                                    film.director,
                                    film.year?.toString() ?? null,
                                    runtime,
                                ])}
                            </span>
                            {film.overview ? (
                                <p className="tomb-back__text">
                                    {film.overview}
                                </p>
                            ) : null}
                            <dl className="tomb-back__specs">
                                <Rows
                                    rows={pickRows(faces, ["Note", "Genre"])}
                                />
                            </dl>
                            <div className="tomb-back__barcode">
                                <span>
                                    LA HOTTE 2026 · SÉANCE {faces.filmNo}
                                    <br />
                                    DVD VIDÉO · ZONE 2
                                </span>
                                <i aria-hidden="true" />
                            </div>
                        </div>
                    </div>

                    <div className="tomb-edge tomb-spine">
                        <span>
                            LIMBLIGHT · {clip(film.title, 34)} · {faces.filmNo}/
                            {faces.total}
                        </span>
                    </div>
                    <div className="tomb-edge tomb-edge--right" />
                    <div className="tomb-edge tomb-edge--top" />
                    <div className="tomb-edge tomb-edge--bottom" />

                    {/* ---- hinged lid ---- */}
                    <div className="tomb-lid">
                        <div className="tomb-face tomb-lid-front">
                            <TombFrontCover
                                film={film}
                                design={design}
                                seen={seen !== null}
                            />
                        </div>
                        <div className="tomb-face tomb-lid-inside">
                            <InsidePanel d={faces} />
                            {translucent ? (
                                <img
                                    className="tomb-inside-bleed"
                                    src={film.posterUrl ?? undefined}
                                    alt=""
                                    loading="lazy"
                                    draggable={false}
                                />
                            ) : null}
                            <div
                                className="tomb-inside-sheen"
                                aria-hidden="true"
                            />
                            {/* Stuck on the inside of the lid, so it is
                                found by opening the case and is gone the
                                moment it shuts. The lid's inner face is
                                turned 180° inside a lid that swings the
                                other way, so the note's own text needs no
                                flip of its own to read the right way
                                round. */}
                            {postIt ? (
                                <div className="tomb-postit">
                                    <p className="tomb-postit__text">
                                        {postIt.text}
                                    </p>
                                    {postIt.author !== null ? (
                                        <span className="tomb-postit__who">
                                            {`— ${postIt.author}`}
                                        </span>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>
                    </div>
                </div>
            </div>

            <div className="tomb-tools" ref={toolsRef}>
                <div className="tomb-actions">
                    <button
                        type="button"
                        className="tomb-btn"
                        aria-pressed={isOpen}
                        onClick={() => go(isOpen ? "closed" : "open")}
                    >
                        {isOpen ? "Fermer" : "Ouvrir le boîtier"}
                    </button>
                    <button
                        type="button"
                        className="tomb-btn"
                        aria-pressed={mode === "back"}
                        onClick={() => go(mode === "back" ? "closed" : "back")}
                    >
                        {mode === "back" ? "Face avant" : "Retourner"}
                    </button>
                    {boxControls ? (
                        <button
                            type="button"
                            ref={editBtnRef}
                            className="tomb-btn tomb-btn--edit"
                            aria-label="Modifier le boîtier"
                            aria-haspopup="menu"
                            aria-expanded={editOpen}
                            aria-controls={editMenuId}
                            onClick={() => setEditOpen((v) => !v)}
                        >
                            <PencilIcon />
                            <span className="tomb-btn__label">Modifier</span>
                        </button>
                    ) : null}
                </div>

                {boxControls && editOpen ? (
                    <div
                        className="tomb-edit"
                        id={editMenuId}
                        role="menu"
                        aria-label="Modifier le boîtier"
                    >
                        <span className="tomb-edit__head">Le boîtier</span>
                        <button
                            type="button"
                            role="menuitem"
                            className="tomb-edit__item tomb-edit__item--reroll"
                            onClick={boxControls.reroll}
                        >
                            <ShuffleIcon />
                            Autre boîtier
                        </button>
                        <button
                            type="button"
                            role="menuitem"
                            className="tomb-edit__item"
                            disabled={!boxControls.canGoBack}
                            onClick={boxControls.back}
                        >
                            <BackIcon />
                            Revenir au précédent
                        </button>
                        <button
                            type="button"
                            role="menuitem"
                            className="tomb-edit__item"
                            disabled={!boxControls.canGoForward}
                            onClick={boxControls.forward}
                        >
                            <ForwardIcon />
                            Annuler le retour
                        </button>
                        <button
                            type="button"
                            role="menuitem"
                            className="tomb-edit__item"
                            disabled={!boxControls.canReset}
                            onClick={boxControls.reset}
                        >
                            <DefaultIcon />
                            Boîtier par défaut
                        </button>
                    </div>
                ) : null}
            </div>
        </div>
    );
}
