import { useMemo, useState } from "react";
import { HISTORICAL_COUNTRIES as HISTORICAL } from "../../../src/web/countries";
import type { ApiArchive, ApiSession } from "../api";
import { plural } from "../format";
import { href } from "../router";
import { HBars } from "./charts";
import { useTip } from "./ui";
import { HEIGHT, mapKeyOf, regionName, shapes, WIDTH } from "./worldShapes";

// Where the flims come from: TMDB's origin country of each distinct flim
// in scope (a co-production counts for each origin it lists). Loaded
// lazily from Stats -- the outlines (world-atlas, 110m) and the d3
// projection are this page's alone.

// Same one-hue ramp as the heatmap's (charts.tsx), from dim to full
// accent; countries with no flim stay surface-colored. CSS variables
// (styles.css) so they follow the theme, set through style: the fill
// attribute takes no var().
const BINS = [
    "var(--scale-0)",
    "var(--scale-1)",
    "var(--scale-2)",
    "var(--scale-3)",
] as const;
const EMPTY = "var(--map-empty)";

// Four classes, log-spaced up to the busiest country, so the long tail
// of one-flim countries doesn't all look identical to the US.
const breaksFor = (max: number): ReadonlyArray<number> => {
    const breaks = [1];
    for (let i = 1; i < BINS.length; i++) {
        const b = Math.round(max ** (i / BINS.length));
        if (b > (breaks.at(-1) ?? 0)) breaks.push(b);
    }
    return breaks;
};
const binOf = (n: number, breaks: ReadonlyArray<number>) =>
    breaks.filter((b) => n >= b).length - 1;

interface Origin {
    readonly alpha2: string;
    readonly name: string;
    readonly films: ReadonlyArray<number>;
    // Historical names some of these flims were filed under.
    readonly formerly: ReadonlyArray<string>;
}

export const WorldMap = ({
    archive,
    sessions,
}: {
    archive: ApiArchive;
    sessions: ReadonlyArray<ApiSession>;
}) => {
    const tip = useTip();
    const [selected, setSelected] = useState<string | null>(null);

    const { origins, unknown, total } = useMemo(() => {
        const films = [
            ...new Set(
                sessions.flatMap((s) => (s.tmdbId === null ? [] : [s.tmdbId])),
            ),
        ];
        const byCountry = new Map<
            string,
            { films: Set<number>; formerly: Set<string> }
        >();
        let unknown = 0;
        for (const id of films) {
            const countries = archive.films[String(id)]?.countries ?? [];
            if (countries.length === 0) unknown++;
            for (const code of new Set(countries)) {
                const old = HISTORICAL[code];
                const modern = old?.modern ?? code;
                const entry = byCountry.get(modern) ?? {
                    films: new Set(),
                    formerly: new Set(),
                };
                entry.films.add(id);
                if (old) entry.formerly.add(old.name);
                byCountry.set(modern, entry);
            }
        }
        const origins: Array<Origin> = [...byCountry]
            .map(([alpha2, e]) => ({
                alpha2,
                name: regionName(alpha2),
                films: [...e.films],
                formerly: [...e.formerly],
            }))
            .sort((a, b) => b.films.length - a.films.length);
        return { origins, unknown, total: films.length };
    }, [archive, sessions]);

    const byKey = new Map(origins.map((o) => [mapKeyOf(o.alpha2), o]));
    const breaks = breaksFor(origins[0]?.films.length ?? 1);
    const pick = origins.find((o) => o.alpha2 === selected) ?? null;
    const top = origins[0];

    const tipFor = (o: Origin) => (
        <>
            <strong>{o.name}</strong>
            <span>
                {plural(o.films.length, "flim", "flims")} ·{" "}
                {Math.round((o.films.length / Math.max(1, total)) * 100)} %
            </span>
            {o.formerly.length > 0 && (
                <span className="muted"> · dont {o.formerly.join(", ")}</span>
            )}
        </>
    );

    const legend = breaks.map((b, i) => {
        const next = breaks[i + 1];
        return {
            color: BINS[i] ?? BINS[0],
            label:
                next === undefined
                    ? `${b}+`
                    : next - 1 === b
                      ? String(b)
                      : `${b}–${next - 1}`,
        };
    });

    return (
        <div className="world">
            <div className="world__map">
                <p className="chart__sub mono muted">
                    {plural(origins.length, "pays", "pays")}
                    {top &&
                        ` · ${top.name} en tête (${Math.round((top.films.length / Math.max(1, total)) * 100)} %)`}
                    {unknown > 0 &&
                        ` · ${plural(unknown, "flim", "flims")} sans pays connu`}
                </p>
                <svg
                    viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                    role="img"
                    aria-label={`Carte des pays d'origine : ${origins
                        .slice(0, 5)
                        .map((o) => `${o.name} ${o.films.length}`)
                        .join(", ")}`}
                >
                    {shapes.map((s) => {
                        const o = byKey.get(s.key);
                        if (!o)
                            return (
                                <path
                                    key={s.key}
                                    d={s.d}
                                    style={{ fill: EMPTY }}
                                    className="world__country"
                                />
                            );
                        const toggle = () =>
                            setSelected(
                                o.alpha2 === selected ? null : o.alpha2,
                            );
                        return (
                            // biome-ignore lint/a11y/useSemanticElements: an SVG shape can't be a <button>
                            <path
                                key={s.key}
                                d={s.d}
                                style={{
                                    fill:
                                        BINS[binOf(o.films.length, breaks)] ??
                                        BINS[0],
                                }}
                                className={
                                    o.alpha2 === selected
                                        ? "world__country is-on is-picked"
                                        : "world__country is-on"
                                }
                                role="button"
                                tabIndex={0}
                                aria-pressed={o.alpha2 === selected}
                                aria-label={`${o.name} : ${plural(o.films.length, "flim", "flims")}`}
                                onMouseMove={(e) => tip.show(tipFor(o), e)}
                                onMouseLeave={tip.hide}
                                onClick={toggle}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        toggle();
                                    }
                                }}
                            />
                        );
                    })}
                </svg>
                <div className="world__legend mono muted" aria-hidden>
                    <span>Flims</span>
                    {legend.map((l) => (
                        <span key={l.label}>
                            <i style={{ background: l.color }} />
                            {l.label}
                        </span>
                    ))}
                </div>
            </div>
            <div>
                <h3 className="chart__title">Pays d'origine</h3>
                <p className="chart__sub mono muted">
                    Clique un pays sur la carte pour voir ses flims
                </p>
                <HBars
                    data={origins.slice(0, 12).map((o) => ({
                        label: o.name,
                        value: o.films.length,
                        tip: tipFor(o),
                    }))}
                    head={["Pays", "Flims"]}
                />
            </div>
            {pick && (
                <div className="world__pick">
                    <div className="world__pick-head">
                        <h3 className="chart__title">
                            {pick.name}
                            <span className="mono muted">
                                {" "}
                                · {plural(pick.films.length, "flim", "flims")}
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
                    <div className="wall">
                        {pick.films.map((id) => {
                            const film = archive.films[String(id)];
                            const session = sessions.find(
                                (s) => s.tmdbId === id,
                            );
                            const title = film?.title ?? `TMDB ${id}`;
                            return (
                                <a
                                    key={id}
                                    className="tile tile--seen"
                                    href={
                                        session
                                            ? href.session(session.id)
                                            : href.film(id)
                                    }
                                    title={title}
                                >
                                    {film?.posterUrl ? (
                                        <img
                                            src={film.posterUrl.replace(
                                                "/w500/",
                                                "/w342/",
                                            )}
                                            alt={title}
                                            loading="lazy"
                                        />
                                    ) : (
                                        <span className="tile__fallback">
                                            {title}
                                        </span>
                                    )}
                                </a>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};
