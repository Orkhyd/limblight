import {
    type CSSProperties,
    type ReactNode,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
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

// Use CSS pixels for column labels, including when a chart is half a grid wide.
const useChartWidth = () => {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(600);
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const measure = () => {
            if (el.clientWidth) setWidth(el.clientWidth);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    return [ref, width] as const;
};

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
    const [ref, width] = useChartWidth();
    const left = 32;
    const top = 18;
    const bottom = 24;
    const plotH = height - top - bottom;
    const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
    const band = (width - left) / Math.max(1, data.length);
    const stride = Math.max(labelEvery, Math.ceil(33 / band));
    const barW = Math.max(1, Math.min(24, band - 2));
    const peak = Math.max(...data.map((d) => d.value));
    return (
        <div ref={ref} className="chart columns">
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
                                x1={left}
                                x2={width}
                                y1={y}
                                y2={y}
                            />
                            <text x={left - 7} textAnchor="end" y={y + 4}>
                                {Math.round(max * t)}
                            </text>
                        </g>
                    );
                })}
                {data.map((d, i) => {
                    const h = (d.value / max) * plotH;
                    const x = left + i * band + (band - barW) / 2;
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
                                x={left + i * band}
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
                            {i % stride === 0 && (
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

export const Heatmap = ({
    dates,
    expanded = true,
    moreId,
}: {
    dates: ReadonlyArray<Date>;
    expanded?: boolean;
    moreId?: string;
}) => {
    const tip = useTip();
    const [ref, width] = useChartWidth();
    const split = width < 600;
    const tipRef = useRef(tip);
    tipRef.current = tip;

    const rows = useMemo(() => {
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
        const months = [
            "Jan",
            "Fév",
            "Mar",
            "Avr",
            "Mai",
            "Juin",
            "Juil",
            "Août",
            "Sep",
            "Oct",
            "Nov",
            "Déc",
        ];

        return years.map((year, yearIndex) => {
            const first = startOfWeek(new Date(year, 0, 1));
            const july = startOfWeek(new Date(year, 6, 1));
            const julyWeek = Math.round(
                (july.getTime() - first.getTime()) / DAY_MS / 7,
            );
            const last = startOfWeek(new Date(year, 11, 31));
            const weeks =
                1 +
                Math.round((last.getTime() - first.getTime()) / (7 * DAY_MS));
            const rowHeight = 7 * step + 22;
            const secondRow = rowHeight + 8;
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
                    const lower = split && date.getMonth() >= 6;
                    const x = (w - (lower ? julyWeek : 0)) * step;
                    const y = lower ? secondRow : 0;
                    if (date.getDate() === 15)
                        cells.push(
                            <text
                                className="heat-month"
                                key={date.getMonth()}
                                x={x + cell / 2}
                                y={y + 13}
                                textAnchor="middle"
                            >
                                {months[date.getMonth()]}
                            </text>,
                        );
                    const count = perDay.get(date.toDateString()) ?? 0;
                    total += count;
                    const active = count > 0;
                    cells.push(
                        // biome-ignore lint/a11y/noStaticElementInteractions: hover tooltip is a pointer-only extra; each year's total is in its aria-label
                        <rect
                            key={`${w}-${d}`}
                            className={active ? "cell cell--active" : "cell"}
                            x={x}
                            y={y + 21 + d * step}
                            width={cell}
                            height={cell}
                            style={
                                {
                                    fill: RAMP[
                                        Math.min(count, RAMP.length - 1)
                                    ],
                                    ...(active && yearIndex > 0
                                        ? { "--col-i": w }
                                        : null),
                                } as CSSProperties
                            }
                            onMouseMove={(e) =>
                                tipRef.current.show(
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
                            onMouseLeave={() => tipRef.current.hide()}
                        />,
                    );
                }
            }
            return {
                year,
                total,
                width:
                    (split ? Math.max(julyWeek + 1, weeks - julyWeek) : weeks) *
                    step,
                height: rowHeight + (split ? secondRow : 0),
                cells,
            };
        });
    }, [dates, split]);

    const [latest, ...older] = rows;

    const renderYear = (row: (typeof rows)[number], extraIndex?: number) => (
        <div
            className="heatmap__year"
            key={row.year}
            style={
                extraIndex !== undefined
                    ? ({ "--row-i": Math.min(extraIndex, 8) } as CSSProperties)
                    : undefined
            }
        >
            <div>
                <div
                    style={{
                        fontWeight: 700,
                        fontSize: 20,
                        letterSpacing: "-0.04em",
                    }}
                >
                    {row.year}
                </div>
                <div className="mono muted">
                    {row.total}
                    {split && (row.total > 1 ? " séances" : " séance")}
                </div>
            </div>
            <svg
                viewBox={`0 0 ${row.width} ${row.height}`}
                style={
                    {
                        "--month-size": `${(12 * row.width) / (split ? width : width - 76)}px`,
                    } as CSSProperties
                }
                role="img"
                aria-label={`${row.year} : ${row.total} séances`}
            >
                {row.cells}
            </svg>
        </div>
    );

    return (
        <div ref={ref} className="chart heatmap" data-split={split}>
            {latest && renderYear(latest)}
            {older.length > 0 && (
                <div
                    id={moreId}
                    className="heatmap__more"
                    data-open={expanded}
                    aria-hidden={!expanded}
                >
                    <div className="heatmap__more-inner">
                        {older.map((row, i) => renderYear(row, i))}
                    </div>
                </div>
            )}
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
