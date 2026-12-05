import type { ReactNode } from "react";
import { startOfWeek } from "../derive";
import { formatDate } from "../format";
import { useTip } from "./ui";

// Hand-drawn SVG rather than a chart library: these are few, simple, and
// single-series, and owning the markup is what lets them match the rest
// of the page. Mark specs follow the dataviz guidance -- bars capped at
// 24px with a 4px rounded data-end, hairline gridlines, labels in text
// colors, a hover tooltip on every mark, and a table fallback.

interface Datum {
    readonly label: string;
    readonly value: number;
    readonly tip?: ReactNode;
}

const niceMax = (max: number) => {
    if (max <= 5) return 5;
    const step = 10 ** Math.floor(Math.log10(max));
    return Math.ceil(max / step) * step;
};

// Rounded only at the data end, square on the baseline.
const columnPath = (x: number, y: number, w: number, h: number) => {
    const r = Math.min(4, w / 2, h);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

export const DataTable = ({
    rows,
    head,
}: {
    rows: ReadonlyArray<Datum>;
    head: [string, string];
}) => (
    <details className="data-table">
        <summary className="mono">Voir les données</summary>
        <table>
            <thead>
                <tr>
                    <th>{head[0]}</th>
                    <th>{head[1]}</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((r) => (
                    <tr key={r.label}>
                        <td>{r.label}</td>
                        <td>{r.value}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    </details>
);

export const Columns = ({
    data,
    height = 220,
    labelEvery = 1,
    head,
}: {
    data: ReadonlyArray<Datum>;
    height?: number;
    labelEvery?: number;
    head: [string, string];
}) => {
    const tip = useTip();
    const width = 600;
    const top = 18;
    const bottom = 24;
    const plotH = height - top - bottom;
    const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
    const band = width / Math.max(1, data.length);
    const barW = Math.min(24, band - 2);
    const peak = Math.max(...data.map((d) => d.value));
    return (
        <div className="chart">
            <svg
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-label={head.join(" / ")}
            >
                {[0, 0.5, 1].map((t) => {
                    const y = top + plotH * (1 - t);
                    return (
                        <g key={t}>
                            <line
                                className="gridline"
                                x1={0}
                                x2={width}
                                y1={y}
                                y2={y}
                            />
                            <text x={0} y={y - 4}>
                                {Math.round(max * t)}
                            </text>
                        </g>
                    );
                })}
                {data.map((d, i) => {
                    const h = (d.value / max) * plotH;
                    const x = i * band + (band - barW) / 2;
                    const y = top + plotH - h;
                    return (
                        // biome-ignore lint/a11y/noStaticElementInteractions: hover tooltip is a pointer-only extra; the data table carries the same values
                        <g
                            key={d.label}
                            onMouseMove={(e) =>
                                tip.show(
                                    d.tip ?? (
                                        <>
                                            <strong>{d.label}</strong>
                                            <span>{d.value}</span>
                                        </>
                                    ),
                                    e,
                                )
                            }
                            onMouseLeave={tip.hide}
                        >
                            <rect
                                className="hit"
                                x={i * band}
                                y={top}
                                width={band}
                                height={plotH}
                            />
                            {h > 0 && (
                                <path
                                    className="mark"
                                    d={columnPath(x, y, barW, h)}
                                />
                            )}
                            {d.value === peak && d.value > 0 && (
                                <text
                                    className="value-label"
                                    x={x + barW / 2}
                                    y={y - 6}
                                    textAnchor="middle"
                                >
                                    {d.value}
                                </text>
                            )}
                            {i % labelEvery === 0 && (
                                <text
                                    x={x + barW / 2}
                                    y={height - 6}
                                    textAnchor="middle"
                                >
                                    {d.label}
                                </text>
                            )}
                        </g>
                    );
                })}
            </svg>
            <DataTable rows={data} head={head} />
        </div>
    );
};

export const HBars = ({
    data,
    head,
}: {
    data: ReadonlyArray<Datum & { readonly icon?: ReactNode }>;
    head: [string, string];
}) => {
    const tip = useTip();
    const max = Math.max(1, ...data.map((d) => d.value));
    return (
        <div className="chart">
            <ul className="hbars">
                {data.map((d, i) => (
                    <li
                        key={d.label}
                        className="hbar"
                        onMouseMove={(e) => d.tip && tip.show(d.tip, e)}
                        onMouseLeave={tip.hide}
                    >
                        <span className="hbar__label">
                            {d.icon}
                            {d.label}
                        </span>
                        <span className="hbar__track">
                            <span
                                className="hbar__fill"
                                style={{
                                    width: `${(d.value / max) * 100}%`,
                                    animationDelay: `${i * 40}ms`,
                                }}
                            />
                        </span>
                        <span className="hbar__value">{d.value}</span>
                    </li>
                ))}
            </ul>
            <DataTable rows={data} head={head} />
        </div>
    );
};

// Sequential ramp: one hue, stepped from just-off-surface to full accent.
// CSS variables (styles.css), so it follows the theme; hence style, not
// the fill attribute, which takes no var().
const RAMP = [
    "var(--scale-none)",
    "var(--scale-1)",
    "var(--scale-2)",
    "var(--scale-3)",
];
const DAY_MS = 24 * 60 * 60 * 1000;

export const Heatmap = ({ dates }: { dates: ReadonlyArray<Date> }) => {
    const tip = useTip();
    const perDay = new Map<string, number>();
    for (const d of dates) {
        const key = d.toDateString();
        perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
    const years = [...new Set(dates.map((d) => d.getFullYear()))].sort(
        (a, b) => b - a,
    );
    const cell = 11;
    const gap = 2;
    const step = cell + gap;

    return (
        <div className="chart heatmap">
            {years.map((year) => {
                const first = startOfWeek(new Date(year, 0, 1));
                const weeks = 53;
                const cells: Array<ReactNode> = [];
                let total = 0;
                for (let w = 0; w < weeks; w++) {
                    for (let d = 0; d < 7; d++) {
                        const date = new Date(
                            first.getTime() +
                                (w * 7 + d) * DAY_MS +
                                12 * 60 * 60 * 1000,
                        );
                        if (date.getFullYear() !== year) continue;
                        const count = perDay.get(date.toDateString()) ?? 0;
                        total += count;
                        cells.push(
                            // biome-ignore lint/a11y/noStaticElementInteractions: hover tooltip is a pointer-only extra; each year's total is in its aria-label
                            <rect
                                key={`${w}-${d}`}
                                className="cell"
                                x={w * step}
                                y={d * step}
                                width={cell}
                                height={cell}
                                style={{
                                    fill: RAMP[
                                        Math.min(count, RAMP.length - 1)
                                    ],
                                }}
                                onMouseMove={(e) =>
                                    tip.show(
                                        <>
                                            <strong>
                                                {count === 0
                                                    ? "Relâche"
                                                    : `${count} séance${count > 1 ? "s" : ""}`}
                                            </strong>
                                            <span>{formatDate(date)}</span>
                                        </>,
                                        e,
                                    )
                                }
                                onMouseLeave={tip.hide}
                            />,
                        );
                    }
                }
                return (
                    <div className="heatmap__year" key={year}>
                        <div>
                            <div
                                style={{
                                    fontWeight: 700,
                                    fontSize: 20,
                                    letterSpacing: "-0.04em",
                                }}
                            >
                                {year}
                            </div>
                            <div className="mono muted">{total}</div>
                        </div>
                        <svg
                            viewBox={`0 0 ${weeks * step} ${7 * step}`}
                            role="img"
                            aria-label={`${year} : ${total} séances`}
                        >
                            {cells}
                        </svg>
                    </div>
                );
            })}
            <div className="legend-scale mono muted">
                Moins
                {RAMP.map((c) => (
                    <i key={c} style={{ background: c }} />
                ))}
                Plus
            </div>
        </div>
    );
};
