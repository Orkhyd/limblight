import { useId } from "react";

// Arcs that leap off the numeral's edges, in viewBox units around its
// centre: [path, flash delay]. Drawn jagged on purpose; the displacement
// filter then makes them crackle like the outline.
const ARCS: ReadonlyArray<readonly [string, string]> = [
    ["M -14 -10 l -6 -5 l 2 -2 l -7 -6", "0s"],
    ["M 16 -9 l 5 -6 l 3 1 l 4 -8", "0.7s"],
    ["M 14 10 l 7 3 l -1 3 l 8 3", "1.3s"],
    ["M -16 9 l -6 4 l 1 3 l -7 5", "1.9s"],
];

const reducedMotion = () =>
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// "x2", "x3"... beside someone who saw the film more than once: the
// numeral outlined in lightning, after reactbits' Electric Logo. An SVG
// filter displaces the stroke by turbulence whose seed hops every few
// frames, so the outline crackles; a blurred copy glows, and short arcs
// flash off the edges in turn. Blue for x2, violet from x3. No script
// beyond rendering: the motion is SMIL, left out under reduced motion.
export const Hits = ({
    times,
    title,
}: {
    times: number;
    // what the count means; "Vu N fois" by default
    title?: string;
}) => {
    const id = useId().replace(/:/g, "");
    if (times < 2) return null;
    const label = `x${times}`;
    const still = reducedMotion();
    const width = 34 + 17 * label.length;
    const seeds = (from: number) => (
        <animate
            attributeName="seed"
            values={[0, 1, 2, 3, 4, 5, 6, 7].map((n) => n * 7 + from).join(";")}
            dur="0.56s"
            calcMode="discrete"
            repeatCount="indefinite"
        />
    );
    return (
        <span
            className={times >= 3 ? "hits hits--violet" : "hits"}
            title={title ?? `Vu ${times} fois`}
        >
            <svg
                viewBox={`${-width / 2} -26 ${width} 52`}
                width={width}
                height={52}
                aria-hidden="true"
            >
                <defs>
                    <filter
                        id={`${id}-zap`}
                        x="-40%"
                        y="-40%"
                        width="180%"
                        height="180%"
                    >
                        <feTurbulence
                            type="turbulence"
                            baseFrequency="0.09"
                            numOctaves="2"
                            seed="1"
                            result="noise"
                        >
                            {!still && seeds(1)}
                        </feTurbulence>
                        <feDisplacementMap
                            in="SourceGraphic"
                            in2="noise"
                            scale="3"
                            xChannelSelector="R"
                            yChannelSelector="G"
                        />
                    </filter>
                    <filter
                        id={`${id}-zap2`}
                        x="-40%"
                        y="-40%"
                        width="180%"
                        height="180%"
                    >
                        <feTurbulence
                            type="turbulence"
                            baseFrequency="0.05"
                            numOctaves="1"
                            seed="9"
                            result="noise"
                        >
                            {!still && seeds(3)}
                        </feTurbulence>
                        <feDisplacementMap
                            in="SourceGraphic"
                            in2="noise"
                            scale="5"
                            xChannelSelector="R"
                            yChannelSelector="G"
                        />
                    </filter>
                    <filter
                        id={`${id}-glow`}
                        x="-60%"
                        y="-60%"
                        width="220%"
                        height="220%"
                    >
                        <feGaussianBlur stdDeviation="3" />
                    </filter>
                </defs>
                <g className="hits__glyphs">
                    {/* Halo */}
                    <text className="hits__glow" filter={`url(#${id}-glow)`}>
                        {label}
                    </text>
                    {/* Body, dark so the lightning reads as its edge */}
                    <text className="hits__body">{label}</text>
                    {/* Two crackling strands, different noise */}
                    <text
                        className="hits__strand hits__strand--wide"
                        filter={`url(#${id}-zap2)`}
                    >
                        {label}
                    </text>
                    <text className="hits__strand" filter={`url(#${id}-zap)`}>
                        {label}
                    </text>
                </g>
                <g filter={`url(#${id}-zap)`}>
                    {ARCS.map(([d, delay]) => (
                        <path
                            key={d}
                            className="hits__arc"
                            d={d}
                            style={{ animationDelay: delay }}
                        />
                    ))}
                </g>
            </svg>
            <span className="sr-only">{label}</span>
        </span>
    );
};
