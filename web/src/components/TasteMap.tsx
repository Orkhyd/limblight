import { forceCollide, forceSimulation, forceX, forceY } from "d3-force";
import { useMemo, useState } from "react";
import type { ApiProfile } from "../api";
import { plural } from "../format";
import { useStickyState } from "../sticky";
import { HBars } from "./charts";
import { filmLink } from "./filmLink";
import { Segmented, useTip } from "./ui";
import {
    HEIGHT,
    mapKeyOf,
    pointOf,
    regionName,
    shapes,
    WIDTH,
} from "./worldShapes";

// A profile's countries (docs/features/profiles.md): each one coloured by
// how much more (or less) than usual its films please them. Loaded lazily,
// like Stats' map, for the outlines. Or as bubbles (a Dorling cartogram):
// one circle per country where it sits, its area the films seen from
// there, its colour how they were rated.

type Country = ApiProfile["countries"]["list"][number];

const EMPTY = "var(--map-empty)";
const BELOW = "var(--map-below)";
// above their own average by at least each step, dim to full accent
const STEPS = [
    { from: 0, color: "var(--scale-0)", label: "≈" },
    { from: 0.3, color: "var(--scale-1)", label: "+0,3" },
    { from: 0.6, color: "var(--scale-2)", label: "+0,6" },
    { from: 1, color: "var(--scale-3)", label: "+1" },
] as const;

// `value`: the score on the map (pulled towards their mean, the shape's
// size saying nothing of how many films), the plain average on bubbles
// (the size says it).
const colorOf = (value: number, mean: number) => {
    const delta = value - mean;
    if (delta < 0) return BELOW;
    return STEPS.filter((s) => delta >= s.from).at(-1)?.color ?? STEPS[0].color;
};

// Text on a bubble: page ink on the faint steps, accent ink on the
// strong ones. Holds in both themes: Rose's faint steps are pale, its
// strong ones deep pink. (The colours are CSS variables, styles.css,
// so the shapes take them through style: the fill attribute takes no
// var().)
const inkOn = (fill: string) =>
    fill === BELOW || fill === STEPS[0].color || fill === STEPS[1].color
        ? "var(--ink)"
        : "var(--accent-ink)";

const one = (n: number) => n.toFixed(1).replace(".", ",");

// The country with the most films gets this radius; areas follow counts.
const MAX_RADIUS = 64;
const MIN_RADIUS = 3;

interface Bubble {
    readonly country: Country;
    readonly r: number;
    readonly tx: number;
    readonly ty: number;
    x: number;
    y: number;
}

// Circles start where their country is and push each other apart just
// enough not to overlap; run to rest at once (a still picture).
const layoutBubbles = (list: ReadonlyArray<Country>): ReadonlyArray<Bubble> => {
    const max = Math.max(1, ...list.map((c) => c.films));
    const nodes: Array<Bubble> = list.flatMap((country) => {
        const at = pointOf(country.code);
        if (!at) return [];
        return [
            {
                country,
                r: Math.max(
                    MIN_RADIUS,
                    MAX_RADIUS * Math.sqrt(country.films / max),
                ),
                tx: at[0],
                ty: at[1],
                x: at[0],
                y: at[1],
            },
        ];
    });
    forceSimulation(nodes)
        .force("x", forceX<Bubble>((n) => n.tx).strength(0.12))
        .force("y", forceY<Bubble>((n) => n.ty).strength(0.12))
        .force("collide", forceCollide<Bubble>((n) => n.r + 1.5).iterations(3))
        .stop()
        .tick(300);
    for (const n of nodes) {
        n.x = Math.min(WIDTH - n.r, Math.max(n.r, n.x));
        n.y = Math.min(HEIGHT - n.r, Math.max(n.r, n.y));
    }
    // big ones first, so a small one is never under a big one
    return nodes.sort((a, b) => b.r - a.r);
};

// A country you can pick (click, or Entrée / Espace from the keyboard).
const pickable = (
    c: Country,
    selected: string | null,
    toggle: (code: string) => void,
) => ({
    role: "button",
    tabIndex: 0,
    "aria-pressed": c.code === selected,
    "aria-label": `${regionName(c.code)} : ${one(c.average)} de moyenne, ${plural(c.films, "flim", "flims")}`,
    onClick: () => toggle(c.code),
    onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle(c.code);
        }
    },
});

export const TasteMap = ({
    countries,
}: {
    countries: ApiProfile["countries"];
}) => {
    const tip = useTip();
    const [mode, setMode] = useStickyState<"map" | "bubbles">(
        "profile-countries-view",
        "bubbles",
    );
    const [selected, setSelected] = useState<string | null>(null);
    const { mean, list } = countries;
    const bubbles = useMemo(() => layoutBubbles(list), [list]);
    if (mean === null || list.length === 0) return null;
    const byKey = new Map(list.map((c) => [mapKeyOf(c.code), c]));
    const toggle = (code: string) =>
        setSelected((s) => (s === code ? null : code));
    const tipFor = (c: Country) => (
        <>
            <strong>{regionName(c.code)}</strong>
            <span>
                {one(c.average)} de moyenne · {plural(c.films, "flim", "flims")}
            </span>
        </>
    );
    const hover = (c: Country) => ({
        onMouseMove: (e: React.MouseEvent) => tip.show(tipFor(c), e),
        onMouseLeave: tip.hide,
    });
    const pick = list.find((c) => c.code === selected) ?? null;
    const pickFilms = pick ? (countries.films[pick.code] ?? []) : [];

    return (
        <div className="world">
            <div className="world__map">
                <p className="chart__sub mono muted">
                    {plural(list.length, "pays", "pays")} · moyenne générale{" "}
                    {one(mean)} · clique un pays pour voir ses flims
                </p>
                <Segmented
                    label="Affichage"
                    options={[
                        ["bubbles", "Bulles"],
                        ["map", "Carte"],
                    ]}
                    value={mode}
                    onChange={setMode}
                />
                {mode === "map" ? (
                    // biome-ignore lint/a11y/useSemanticElements: an <svg> can't be a <fieldset>
                    <svg
                        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                        role="group"
                        aria-label="Carte des pays"
                    >
                        {shapes.map((s) => {
                            const c = byKey.get(s.key);
                            return c ? (
                                <path
                                    key={s.key}
                                    d={s.d}
                                    style={{ fill: colorOf(c.score, mean) }}
                                    className={
                                        c.code === selected
                                            ? "world__country is-on is-picked"
                                            : "world__country is-on"
                                    }
                                    {...pickable(c, selected, toggle)}
                                    {...hover(c)}
                                />
                            ) : (
                                <path
                                    key={s.key}
                                    d={s.d}
                                    style={{ fill: EMPTY }}
                                    className="world__country"
                                />
                            );
                        })}
                    </svg>
                ) : (
                    // Labels are HTML over the drawing, sized in the box's
                    // width like the drawing is: SVG text came out blurred.
                    <div className="world__bubbles">
                        {/* biome-ignore lint/a11y/useSemanticElements: an <svg> can't be a <fieldset> */}
                        <svg
                            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                            role="group"
                            aria-label="Flims vus par pays"
                        >
                            {shapes.map((s) => (
                                <path
                                    key={s.key}
                                    d={s.d}
                                    className="world__ghost"
                                />
                            ))}
                            {bubbles.map((b) => (
                                <circle
                                    key={b.country.code}
                                    cx={b.x}
                                    cy={b.y}
                                    r={b.r}
                                    style={{
                                        fill: colorOf(b.country.average, mean),
                                    }}
                                    className={
                                        b.country.code === selected
                                            ? "world__bubble is-picked"
                                            : "world__bubble"
                                    }
                                    {...pickable(b.country, selected, toggle)}
                                    {...hover(b.country)}
                                />
                            ))}
                        </svg>
                        {bubbles
                            .filter((b) => b.r >= 13)
                            .map((b) => (
                                <span
                                    key={b.country.code}
                                    className="world__label"
                                    aria-hidden
                                    style={{
                                        left: `${(b.x / WIDTH) * 100}%`,
                                        top: `${(b.y / HEIGHT) * 100}%`,
                                        fontSize: `${(Math.min(15, b.r * 0.5) / WIDTH) * 100}cqw`,
                                        color: inkOn(
                                            colorOf(b.country.average, mean),
                                        ),
                                    }}
                                >
                                    {b.r >= 34
                                        ? regionName(b.country.code)
                                        : b.country.code}
                                </span>
                            ))}
                    </div>
                )}
                <div className="world__legend mono muted" aria-hidden>
                    {mode === "bubbles" && <span>Taille = flims vus ·</span>}
                    <span>Couleur : note par rapport à d'habitude</span>
                    <span>
                        <i style={{ background: BELOW }} />
                        moins
                    </span>
                    {STEPS.map((s) => (
                        <span key={s.label}>
                            <i style={{ background: s.color }} />
                            {s.label}
                        </span>
                    ))}
                </div>
            </div>
            <div>
                <h3 className="chart__title">Les mieux notés</h3>
                <p className="chart__sub mono muted">
                    Moyenne ramenée vers la générale quand il y a peu de flims
                </p>
                <HBars
                    data={list.slice(0, 10).map((c) => ({
                        label: regionName(c.code),
                        value: Math.round(c.score * 10) / 10,
                        tip: tipFor(c),
                    }))}
                    head={["Pays", "Note"]}
                />
            </div>
            {pick && (
                <div className="world__pick">
                    <div className="world__pick-head">
                        <h3 className="chart__title">
                            {regionName(pick.code)}
                            <span className="mono muted">
                                {" "}
                                · {plural(pick.films, "flim", "flims")} ·{" "}
                                {one(pick.average)} de moyenne
                            </span>
                        </h3>
                        <button
                            type="button"
                            className="action"
                            onClick={() => setSelected(null)}
                        >
                            Fermer
                        </button>
                    </div>
                    {pickFilms.length === 0 ? (
                        <p className="mono muted">
                            Aucun de ces flims n'a de note publique.
                        </p>
                    ) : (
                        <div className="wall">
                            {pickFilms.map((f) => (
                                <a
                                    key={f.film.tmdbId}
                                    className="tile tile--seen"
                                    title={`${f.film.title} · ${one(f.rating)}`}
                                    {...filmLink(f)}
                                >
                                    {f.film.posterUrl ? (
                                        <img
                                            src={f.film.posterUrl.replace(
                                                "/w500/",
                                                "/w342/",
                                            )}
                                            alt={f.film.title}
                                            loading="lazy"
                                        />
                                    ) : (
                                        <span className="tile__fallback">
                                            {f.film.title}
                                        </span>
                                    )}
                                    <span className="tile__note mono">
                                        {one(f.rating)}
                                    </span>
                                </a>
                            ))}
                        </div>
                    )}
                    {pickFilms.length < pick.films && pickFilms.length > 0 && (
                        <p className="mono muted" style={{ marginTop: 12 }}>
                            {pick.films - pickFilms.length} autres pas montrés
                            ici.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
};
