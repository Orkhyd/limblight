/**
 * TOMB INDEX — 50 opening optical-cartridge specimens.
 *
 * Art direction after David Rudnick's *Tomb Series / Tomb Index* (2022,
 * Terrain): collectible discs and cases shown as archival artifacts on a dark
 * void — translucent polycarbonate, brushed steel, linen digipaks, smoked
 * acrylic, obsidian monoliths — each carrying a multi-band conic diffraction
 * disc.
 *
 * Each specimen is authored as a `TombSeed` (anchor colour, iridescent
 * flares, material choices, spec sheet). The builders below turn a seed into
 * the full CSS palette of a `TombDesign`, so every surface of a specimen
 * (shell, spine, tray, well, inside, back, disc) derives from the same anchor
 * and text inks are chosen by WCAG contrast against their own background.
 *
 * `targetHex` anchors are spread over the whole colour space (reds → neutrals)
 * so any poster's dominant colour finds a close specimen in OKLab.
 */
import type {
    TombDesign,
    TombDiscFinish,
    TombFrontAccent,
    TombHouse,
    TombHubStyle,
    TombInsideStyle,
    TombShellMaterial,
    TombSpecs,
} from "./types";

// ─── Colour helpers ──────────────────────────────────────────────────────────

type Rgb = readonly [number, number, number];

const parseHex = (hex: string): Rgb => {
    const n = Number.parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const channelHex = (c: number): string =>
    Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, "0");

/** Linear sRGB mix: `t = 0` → `a`, `t = 1` → `b`. */
const mix = (a: string, b: string, t: number): string => {
    const [ar, ag, ab] = parseHex(a);
    const [br, bg, bb] = parseHex(b);
    return `#${channelHex(ar + (br - ar) * t)}${channelHex(ag + (bg - ag) * t)}${channelHex(ab + (bb - ab) * t)}`;
};

const rgba = (hex: string, alpha: number): string => {
    const [r, g, b] = parseHex(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const linearChannel = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

const relativeLuminance = (hex: string): number => {
    const [r, g, b] = parseHex(hex);
    return (
        0.2126 * linearChannel(r) +
        0.7152 * linearChannel(g) +
        0.0722 * linearChannel(b)
    );
};

const contrastRatio = (a: string, b: string): number => {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** Hue-tinted near-white or near-black, whichever reads best on `bg`. */
const inkFor = (bg: string, hue: string): string => {
    const light = mix(hue, "#ffffff", 0.9);
    const dark = mix(hue, "#000000", 0.88);
    return contrastRatio(light, bg) >= contrastRatio(dark, bg) ? light : dark;
};

const BLACK = "#000000";
const WHITE = "#ffffff";
const VOID = "#060608";

// ─── Seed model ──────────────────────────────────────────────────────────────

/**
 * `dark`: shell is a deep, desaturated cut of the anchor (light ink).
 * `vivid`: shell carries the anchor almost at full strength.
 * `light`: pale pearl / frost shell (dark ink).
 */
type ShellTone = "dark" | "vivid" | "light";

/** Rudnick MiniDisc-style shutter plate on the tray, or none. */
type ShutterKind = "steel" | "frost" | "gold" | "smoke" | "anodized" | null;

interface TombSeed {
    readonly name: string;
    readonly house: TombHouse;
    readonly hex: string;
    readonly family: string;
    readonly tone: ShellTone;
    /** Three iridescent flare colours swept around the disc. */
    readonly flares: readonly [string, string, string];
    /** Starting angle of the disc's conic sweep (deg). */
    readonly angle: number;
    readonly accent: string;
    readonly material: TombShellMaterial;
    readonly finish: TombDiscFinish;
    readonly hub: TombHubStyle;
    readonly front: TombFrontAccent;
    readonly inside: TombInsideStyle;
    readonly shutter: ShutterKind;
    readonly specs: TombSpecs;
}

// ─── Builders ────────────────────────────────────────────────────────────────

const shellBaseFor = (hex: string, tone: ShellTone): string => {
    switch (tone) {
        case "dark":
            return mix(hex, VOID, 0.7);
        case "vivid":
            return mix(hex, BLACK, 0.16);
        case "light":
            return mix(hex, WHITE, 0.42);
    }
};

/** Darkest / lightest solid stops any shell, spine or back recipe derives from `base`. */
const shellExtremes = (base: string): readonly [string, string] => [
    mix(base, WHITE, 0.12),
    mix(base, BLACK, 0.34),
];

/**
 * Pick the shell ink, then nudge a mid-tone base away from it until the ink
 * clears 4.6:1 against every solid stop of the shell, spine and back.
 * Vivid oranges, corals, golds and titanium otherwise sit in the dead zone
 * where neither near-white nor near-black reads cleanly.
 */
const legibleShell = (
    hex: string,
    tone: ShellTone,
): { readonly base: string; readonly ink: string } => {
    let base = shellBaseFor(hex, tone);
    const ink = inkFor(base, hex);
    const towards = relativeLuminance(ink) > 0.5 ? BLACK : WHITE;
    for (let step = 0; step < 30; step++) {
        const worst = Math.min(
            ...shellExtremes(base).map((stop) => contrastRatio(stop, ink)),
        );
        if (worst >= 4.6) break;
        base = mix(base, towards, 0.05);
    }
    return { base, ink };
};

const shellBgFor = (
    material: TombShellMaterial,
    base: string,
    hex: string,
): string => {
    const [hi, lo] = shellExtremes(base);
    switch (material) {
        case "polycarbonate":
            return `linear-gradient(158deg, ${rgba(WHITE, 0.16)} 0%, ${rgba(WHITE, 0)} 24%), linear-gradient(148deg, ${hi} 0%, ${base} 48%, ${lo} 100%)`;
        case "frosted-crystal":
            return `radial-gradient(120% 90% at 18% 8%, ${rgba(WHITE, 0.2)} 0%, ${rgba(WHITE, 0)} 55%), linear-gradient(165deg, ${rgba(hi, 0.95)} 0%, ${rgba(base, 0.94)} 58%, ${rgba(lo, 0.95)} 100%)`;
        case "amaray-matte":
            return `repeating-linear-gradient(0deg, ${rgba(BLACK, 0.035)} 0 1px, ${rgba(BLACK, 0)} 1px 3px), linear-gradient(180deg, ${mix(base, WHITE, 0.05)} 0%, ${base} 42%, ${mix(base, BLACK, 0.22)} 100%)`;
        case "steelbook-brushed":
            return `repeating-linear-gradient(90deg, ${rgba(WHITE, 0.05)} 0 1px, ${rgba(BLACK, 0.05)} 1px 3px), linear-gradient(135deg, ${lo} 0%, ${hi} 36%, ${base} 62%, ${lo} 100%)`;
        case "digipak-linen":
            return `repeating-linear-gradient(0deg, ${rgba(WHITE, 0.04)} 0 1px, ${rgba(WHITE, 0)} 1px 3px), repeating-linear-gradient(90deg, ${rgba(BLACK, 0.07)} 0 1px, ${rgba(BLACK, 0)} 1px 3px), linear-gradient(172deg, ${hi} 0%, ${base} 55%, ${lo} 100%)`;
        case "smoked-acrylic":
            return `linear-gradient(115deg, ${rgba(WHITE, 0.1)} 0%, ${rgba(WHITE, 0)} 30%), linear-gradient(160deg, ${rgba(hi, 0.93)} 0%, ${rgba(base, 0.94)} 50%, ${rgba(lo, 0.96)} 100%)`;
        case "obsidian-gloss":
            return `linear-gradient(124deg, ${rgba(WHITE, 0)} 0 38%, ${rgba(WHITE, 0.08)} 44%, ${rgba(WHITE, 0)} 52%), radial-gradient(90% 70% at 82% 0%, ${rgba(hex, 0.16)} 0%, ${rgba(hex, 0)} 60%), linear-gradient(170deg, ${base} 0%, ${mix(base, BLACK, 0.45)} 100%)`;
        case "pearl-resin":
            return `radial-gradient(130% 100% at 14% 0%, ${rgba(WHITE, 0.3)} 0%, ${rgba(WHITE, 0)} 50%), conic-gradient(from 210deg at 72% 118%, ${mix(base, "#ffd8ef", 0.14)}, ${mix(base, "#d8f4ff", 0.14)}, ${mix(base, "#fff2d2", 0.14)}, ${mix(base, "#ffd8ef", 0.14)})`;
    }
};

const trayBgFor = (hex: string, tone: ShellTone): string =>
    tone === "light"
        ? `linear-gradient(180deg, ${mix(hex, WHITE, 0.6)} 0%, ${mix(hex, "#c9cdd3", 0.62)} 100%)`
        : `linear-gradient(180deg, ${mix(hex, "#08080a", 0.84)} 0%, ${mix(hex, "#030304", 0.92)} 100%)`;

const wellBgFor = (hex: string): string =>
    `radial-gradient(circle at 50% 50%, ${mix(hex, BLACK, 0.95)} 0%, ${mix(hex, BLACK, 0.88)} 60%, ${mix(hex, BLACK, 0.72)} 69%, ${mix(hex, BLACK, 0.92)} 100%)`;

const insideBgFor = (
    style: TombInsideStyle,
    hex: string,
    flares: readonly [string, string, string],
): string => {
    const [f1, f2, f3] = flares;
    switch (style) {
        case "tomb-spec":
            return `repeating-linear-gradient(0deg, ${rgba(hex, 0.09)} 0 1px, ${rgba(hex, 0)} 1px 24px), repeating-linear-gradient(90deg, ${rgba(hex, 0.09)} 0 1px, ${rgba(hex, 0)} 1px 24px), linear-gradient(180deg, ${mix(hex, VOID, 0.86)} 0%, ${mix(hex, VOID, 0.94)} 100%)`;
        case "cinema-ticket":
            return `repeating-linear-gradient(90deg, ${rgba(BLACK, 0)} 0 15px, ${rgba(BLACK, 0.1)} 15px 16px), linear-gradient(170deg, ${mix(hex, "#f3e8d2", 0.8)} 0%, ${mix(hex, "#d8c6a2", 0.74)} 100%)`;
        case "witch-parchment":
            return `radial-gradient(ellipse at 28% 18%, ${rgba("#fffae6", 0.5)} 0%, ${rgba("#fffae6", 0)} 60%), radial-gradient(ellipse at 82% 92%, ${rgba("#5a3c14", 0.28)} 0%, ${rgba("#5a3c14", 0)} 55%), linear-gradient(160deg, ${mix(hex, "#eadcb6", 0.86)} 0%, ${mix(hex, "#c6ad7f", 0.82)} 100%)`;
        case "lobby-pocket":
            return `radial-gradient(ellipse at 50% 0%, ${rgba(hex, 0.34)} 0%, ${rgba(hex, 0)} 70%), repeating-linear-gradient(90deg, ${rgba(WHITE, 0.025)} 0 2px, ${rgba(WHITE, 0)} 2px 5px), linear-gradient(180deg, ${mix(hex, BLACK, 0.62)} 0%, ${mix(hex, BLACK, 0.86)} 100%)`;
        case "steel-certificate":
            return `repeating-linear-gradient(90deg, ${rgba(WHITE, 0.05)} 0 1px, ${rgba(WHITE, 0)} 1px 4px), linear-gradient(135deg, ${mix("#5d636b", hex, 0.12)} 0%, ${mix("#c9ced5", hex, 0.1)} 40%, ${mix("#868c95", hex, 0.12)} 70%, ${mix("#4c5158", hex, 0.12)} 100%)`;
        case "dither-plate":
            return `repeating-linear-gradient(45deg, ${rgba(hex, 0.2)} 0 2px, ${rgba(hex, 0)} 2px 6px), repeating-linear-gradient(-45deg, ${rgba(hex, 0.12)} 0 2px, ${rgba(hex, 0)} 2px 6px), linear-gradient(180deg, #0c0c0f 0%, ${mix(hex, BLACK, 0.88)} 100%)`;
        case "prism-manifest":
            return `conic-gradient(from 120deg at 108% -8%, ${rgba(f1, 0.26)}, ${rgba(f2, 0.26)}, ${rgba(f3, 0.26)}, ${rgba(f1, 0.26)}), linear-gradient(180deg, ${mix(hex, VOID, 0.82)} 0%, ${mix(hex, VOID, 0.93)} 100%)`;
        case "archive-index":
            return `repeating-linear-gradient(180deg, ${rgba(hex, 0)} 0 27px, ${rgba(hex, 0.15)} 27px 28px), linear-gradient(90deg, ${rgba(hex, 0.32)} 0 3px, ${rgba(hex, 0)} 3px), linear-gradient(180deg, #131417 0%, #0b0c0e 100%)`;
    }
};

const shutterFor = (
    kind: ShutterKind,
    hex: string,
): { readonly bg: string | null; readonly ink: string | null } => {
    switch (kind) {
        case null:
            return { bg: null, ink: null };
        case "steel":
            return {
                bg: `repeating-linear-gradient(90deg, ${rgba(WHITE, 0.06)} 0 1px, ${rgba(BLACK, 0.04)} 1px 3px), linear-gradient(90deg, #6f7680 0%, #dfe3e8 18%, #9aa1aa 36%, #eef1f4 52%, #8a919a 70%, #d4d9df 86%, #6a717a 100%)`,
                ink: "#15181d",
            };
        case "frost":
            return {
                bg: `linear-gradient(160deg, ${rgba(mix(hex, WHITE, 0.82), 0.9)} 0%, ${rgba(mix(hex, "#dfe6ee", 0.7), 0.82)} 55%, ${rgba(mix(hex, WHITE, 0.88), 0.9)} 100%)`,
                ink: mix(hex, BLACK, 0.82),
            };
        case "gold":
            return {
                bg: "linear-gradient(90deg, #7a5a1e 0%, #f2d488 22%, #b38a3a 45%, #fbe7ad 62%, #9c7428 82%, #e3c06c 100%)",
                ink: "#2a1c06",
            };
        case "smoke":
            return {
                bg: "linear-gradient(90deg, rgba(18, 18, 22, 0.92) 0%, rgba(72, 76, 84, 0.86) 40%, rgba(40, 42, 48, 0.9) 70%, rgba(20, 20, 24, 0.94) 100%)",
                ink: mix(hex, WHITE, 0.86),
            };
        case "anodized": {
            const mid = mix(hex, BLACK, 0.2);
            return {
                bg: `linear-gradient(90deg, ${mix(hex, BLACK, 0.45)} 0%, ${mix(hex, WHITE, 0.25)} 28%, ${mid} 52%, ${mix(hex, WHITE, 0.18)} 74%, ${mix(hex, BLACK, 0.48)} 100%)`,
                ink: inkFor(mid, hex),
            };
        }
    }
};

/**
 * Disc ink for a multi-band disc: near-white or near-black, whichever has the
 * better median contrast across every solid stop of the disc gradient (the
 * label can land on any wedge, so the typical wedge matters, not the average).
 */
const discInkFor = (gradient: string, hex: string): string => {
    const stops = gradient.match(/#[0-9a-f]{6}/g) ?? [hex];
    const median = (ink: string): number => {
        const ratios = stops
            .map((stop) => contrastRatio(stop, ink))
            .sort((a, b) => a - b);
        return ratios[Math.floor(ratios.length / 2)] ?? 1;
    };
    const light = mix(hex, WHITE, 0.94);
    const dark = mix(hex, BLACK, 0.9);
    return median(light) >= median(dark) ? light : dark;
};

/** Disc CSS; `ink` only when the finish dictates its own (foil) ink. */
const discFor = (
    finish: TombDiscFinish,
    hex: string,
    flares: readonly [string, string, string],
    angle: number,
): { readonly gradient: string; readonly ink?: string } => {
    const [f1, f2, f3] = flares;
    const dk = mix(hex, "#050507", 0.86);
    const dk2 = mix(f2, "#050507", 0.82);
    const from = `from ${angle}deg at 50% 50%`;
    switch (finish) {
        case "iridescent-diffraction":
            return {
                gradient: `radial-gradient(circle at 50% 50%, ${rgba(WHITE, 0)} 0 34%, ${rgba(WHITE, 0.12)} 34.5%, ${rgba(WHITE, 0)} 36%, ${rgba(WHITE, 0)} 95.5%, ${rgba(WHITE, 0.2)} 97%, ${rgba(WHITE, 0)} 98.5%), conic-gradient(${from}, ${dk} 0deg, ${f1} 24deg, ${dk2} 52deg, ${f2} 80deg, #f4f6ff 92deg, ${hex} 104deg, ${dk} 142deg, ${f3} 176deg, ${dk2} 206deg, ${f1} 238deg, #fdfbff 250deg, ${f2} 262deg, ${dk} 300deg, ${hex} 330deg, ${dk} 360deg)`,
            };
        case "brushed-chrome":
            return {
                gradient: `repeating-radial-gradient(circle at 50% 50%, ${rgba(WHITE, 0.06)} 0 1px, ${rgba(BLACK, 0.05)} 1px 2px), conic-gradient(${from}, #f4f6f9 0deg, #8b929c 30deg, ${mix(hex, "#c7ccd3", 0.55)} 58deg, #2b2f36 92deg, #d9dee5 128deg, ${mix(f1, "#e6e9ee", 0.6)} 150deg, #6c727c 186deg, #f9fbfd 214deg, #4a5059 248deg, ${mix(hex, "#aab0b9", 0.5)} 280deg, #c8ced6 316deg, #f4f6f9 360deg)`,
            };
        case "picture-disc":
            return {
                gradient: `radial-gradient(circle at 32% 28%, ${rgba(f1, 0.85)} 0%, ${rgba(f1, 0)} 38%), radial-gradient(circle at 72% 70%, ${rgba(f2, 0.8)} 0%, ${rgba(f2, 0)} 42%), radial-gradient(circle at 50% 50%, ${rgba(BLACK, 0)} 0 60%, ${rgba(BLACK, 0.35)} 61%, ${rgba(BLACK, 0)} 63%), conic-gradient(${from}, ${hex} 0deg, ${f3} 90deg, ${dk} 140deg, ${hex} 200deg, ${f1} 270deg, ${dk} 320deg, ${hex} 360deg)`,
            };
        case "obsidian-foil":
            return {
                gradient: `radial-gradient(circle at 50% 50%, ${rgba(f1, 0)} 0 40%, ${rgba(f1, 0.4)} 40.5%, ${rgba(f1, 0)} 41.5%, ${rgba(f1, 0)} 88%, ${rgba(f1, 0.28)} 88.5%, ${rgba(f1, 0)} 89.5%), conic-gradient(${from}, #0a0a0c 0deg, #0a0a0c 40deg, ${f1} 46deg, ${mix(f1, WHITE, 0.6)} 49deg, ${f1} 52deg, #0b0b0e 60deg, #141418 128deg, ${mix(hex, BLACK, 0.55)} 160deg, #0a0a0c 190deg, #0a0a0c 220deg, ${f2} 226deg, ${mix(f2, WHITE, 0.5)} 229deg, ${f2} 232deg, #0a0a0c 240deg, #16161b 300deg, ${mix(hex, BLACK, 0.5)} 332deg, #0a0a0c 360deg)`,
                ink: mix(f1, WHITE, 0.35),
            };
        case "dichroic-prism":
            return {
                gradient: `radial-gradient(circle at 50% 50%, ${rgba(WHITE, 0.18)} 0%, ${rgba(WHITE, 0)} 55%), conic-gradient(${from}, ${f1} 0deg 30deg, ${dk} 30deg 45deg, ${f2} 45deg 90deg, ${hex} 90deg 120deg, ${dk2} 120deg 150deg, ${f3} 150deg 195deg, ${f1} 195deg 225deg, ${dk} 225deg 240deg, ${f2} 240deg 285deg, ${hex} 285deg 320deg, ${dk2} 320deg 360deg)`,
            };
        case "acid-laser":
            return {
                gradient: `repeating-conic-gradient(${from}, ${rgba(BLACK, 0)} 0deg 9deg, ${rgba(BLACK, 0.55)} 9deg 10deg), conic-gradient(${from}, ${hex} 0deg, ${f1} 60deg, ${dk} 110deg, ${f2} 150deg, ${hex} 200deg, ${f3} 250deg, ${dk} 300deg, ${hex} 360deg)`,
            };
        case "frosted-mirror":
            return {
                gradient: `radial-gradient(circle at 40% 35%, ${rgba(WHITE, 0.5)} 0%, ${rgba(WHITE, 0)} 55%), conic-gradient(${from}, ${mix(hex, WHITE, 0.7)} 0deg, ${mix(f1, WHITE, 0.55)} 50deg, ${mix(hex, "#9aa3ad", 0.6)} 100deg, #f3f5f8 140deg, ${mix(f2, WHITE, 0.5)} 190deg, ${mix(hex, "#8c949e", 0.55)} 240deg, ${mix(f3, WHITE, 0.6)} 290deg, ${mix(hex, WHITE, 0.7)} 360deg)`,
            };
        case "copper-alloy": {
            const cu = (c: string): string => mix(c, hex, 0.3);
            return {
                gradient: `repeating-radial-gradient(circle at 50% 50%, ${rgba("#ffdcb4", 0.06)} 0 1px, ${rgba("#280a00", 0.06)} 1px 3px), conic-gradient(${from}, ${cu("#f3b37a")} 0deg, ${cu("#8a3f1c")} 40deg, ${mix(hex, "#c87a44", 0.4)} 80deg, ${cu("#ffd9a8")} 115deg, ${cu("#5a2410")} 160deg, ${f1} 200deg, ${cu("#e08a4e")} 240deg, ${cu("#3e1a0c")} 280deg, ${f2} 320deg, ${cu("#f3b37a")} 360deg)`,
            };
        }
    }
};

const toRoman = (n: number): string => {
    const table: ReadonlyArray<readonly [number, string]> = [
        [50, "L"],
        [40, "XL"],
        [10, "X"],
        [9, "IX"],
        [5, "V"],
        [4, "IV"],
        [1, "I"],
    ];
    let rest = n;
    let out = "";
    for (const [value, glyph] of table) {
        while (rest >= value) {
            out += glyph;
            rest -= value;
        }
    }
    return out;
};

const buildDesign = (seed: TombSeed, position: number): TombDesign => {
    const index = position + 1;
    const { hex, tone, flares } = seed;
    const { base, ink } = legibleShell(hex, tone);
    const disc = discFor(seed.finish, hex, flares, seed.angle);
    const shutter = shutterFor(seed.shutter, hex);
    const borderHue =
        tone === "light" ? mix(hex, BLACK, 0.5) : mix(hex, WHITE, 0.4);
    return {
        index,
        roman: toRoman(index),
        code: `TOMB-${String(index).padStart(2, "0")}`,
        name: seed.name,
        house: seed.house,
        targetHex: hex,
        colorFamily: seed.family,
        shellBg: shellBgFor(seed.material, base, hex),
        shellBorder: rgba(borderHue, tone === "light" ? 0.38 : 0.34),
        shellGlow: rgba(hex, tone === "dark" ? 0.42 : 0.55),
        shellText: ink,
        accentColor: seed.accent,
        spineBg: `linear-gradient(90deg, ${mix(base, BLACK, 0.3)} 0%, ${mix(base, WHITE, 0.1)} 30%, ${base} 56%, ${mix(base, BLACK, 0.34)} 100%)`,
        spineDark: mix(base, BLACK, 0.55),
        trayBg: trayBgFor(hex, tone),
        wellBg: wellBgFor(hex),
        insideBg: insideBgFor(seed.inside, hex, flares),
        backBg: `radial-gradient(80% 60% at 85% 10%, ${rgba(seed.accent, 0.16)} 0%, ${rgba(seed.accent, 0)} 60%), linear-gradient(200deg, ${mix(base, WHITE, 0.08)} 0%, ${base} 42%, ${mix(base, BLACK, 0.3)} 100%)`,
        discFinish: seed.finish,
        discGradient: disc.gradient,
        discRingColor: rgba(mix(hex, WHITE, 0.5), 0.55),
        discInkColor: disc.ink ?? discInkFor(disc.gradient, hex),
        hubStyle: seed.hub,
        shellMaterial: seed.material,
        frontAccent: seed.front,
        insideStyle: seed.inside,
        shutterBg: shutter.bg,
        shutterInk: shutter.ink,
        specs: seed.specs,
    };
};

// ─── Houses ──────────────────────────────────────────────────────────────────

export const TOMB_HOUSES: ReadonlyArray<{
    readonly id: TombHouse;
    readonly label: string;
    readonly tagline: string;
}> = [
    {
        id: "GENESIS",
        label: "Genesis",
        tagline: "Pearl, frost and first light — the pale origin pressings.",
    },
    {
        id: "LUX",
        label: "Lux",
        tagline: "Gilded and solar — foil, sulphur and burning acid gold.",
    },
    {
        id: "SHADOW",
        label: "Shadow",
        tagline: "Obsidian monoliths and smoked glass from the deep archive.",
    },
    {
        id: "COMETS",
        label: "Comets",
        tagline: "Cold-orbit cyans and cobalts, frosted for the long drift.",
    },
    {
        id: "TERRA",
        label: "Terra",
        tagline: "Linen, ochre and copper alloy — pressings of the earth.",
    },
    {
        id: "RONIN",
        label: "Ronin",
        tagline: "Masterless steel: brushed plate, vermilion and gunmetal.",
    },
    {
        id: "DEVASTATORS",
        label: "Devastators",
        tagline: "Neon-acid street issue — loud, matte and laser-cut.",
    },
    {
        id: "X2",
        label: "X2",
        tagline: "Experimental dichroics: violet, fuchsia and unstable prisms.",
    },
];

// ─── Seeds ───────────────────────────────────────────────────────────────────

const TOMB_SEEDS: ReadonlyArray<TombSeed> = [
    // ── Reds / Crimsons / Vermilions ──
    {
        name: "ARK",
        house: "RONIN",
        hex: "#e6281e",
        family: "Rouge",
        tone: "vivid",
        flares: ["#ff8a3d", "#ffd2c2", "#5b0c12"],
        angle: 18,
        accent: "#ffd166",
        material: "steelbook-brushed",
        finish: "picture-disc",
        hub: "machined-aluminum",
        front: "steel-emboss",
        inside: "tomb-spec",
        shutter: "steel",
        specs: {
            dbt: "Brushed Steel",
            dsc: "Ark Vermilion",
            ds: "Picture Lacquer",
            bt: "Anodized Aluminium",
            op: "Ember",
        },
    },
    {
        name: "SANGUIS",
        house: "SHADOW",
        hex: "#7d141d",
        family: "Rouge",
        tone: "dark",
        flares: ["#d9a441", "#ff3b4a", "#2a0508"],
        angle: 212,
        accent: "#d9a441",
        material: "obsidian-gloss",
        finish: "obsidian-foil",
        hub: "gold-collar",
        front: "foil-frame",
        inside: "witch-parchment",
        shutter: null,
        specs: {
            dbt: "Obsidian Gloss",
            dsc: "Deep Blood",
            ds: "Gold Foil Sliver",
            bt: "Lacquered Brass",
            op: "Vigil",
        },
    },
    {
        name: "CERISE",
        house: "DEVASTATORS",
        hex: "#c81e45",
        family: "Rouge",
        tone: "vivid",
        flares: ["#ff6fa0", "#ffe14d", "#3a0614"],
        angle: 74,
        accent: "#ffe14d",
        material: "amaray-matte",
        finish: "picture-disc",
        hub: "push-rosette",
        front: "hype-sticker",
        inside: "cinema-ticket",
        shutter: null,
        specs: {
            dbt: "Amaray Matte",
            dsc: "Cherry Riot",
            ds: "Picture Print",
            bt: "Rosette Clip",
            op: "Pulse",
        },
    },
    {
        name: "FERRUM",
        house: "TERRA",
        hex: "#9c3a24",
        family: "Rouge",
        tone: "dark",
        flares: ["#e3824f", "#6b2a14", "#f2c08f"],
        angle: 136,
        accent: "#e3824f",
        material: "amaray-matte",
        finish: "copper-alloy",
        hub: "obsidian-core",
        front: "index-stripe",
        inside: "archive-index",
        shutter: "smoke",
        specs: {
            dbt: "Oxide Matte",
            dsc: "Iron Rust",
            ds: "Oxidised Copper",
            bt: "Smoked Acrylic",
            op: "Ferric",
        },
    },
    {
        name: "VESPER",
        house: "SHADOW",
        hex: "#521526",
        family: "Rouge",
        tone: "dark",
        flares: ["#c7748c", "#e9c48a", "#1a050b"],
        angle: 302,
        accent: "#c7748c",
        material: "smoked-acrylic",
        finish: "obsidian-foil",
        hub: "tinted-crystal",
        front: "blind-monolith",
        inside: "lobby-pocket",
        shutter: null,
        specs: {
            dbt: "Smoked Acrylic",
            dsc: "Burgundy Dusk",
            ds: "Rose Foil Sliver",
            bt: "Tinted Crystal",
            op: "Velour",
        },
    },
    // ── Oranges / Ambers / Coppers ──
    {
        name: "CADMIUM",
        house: "DEVASTATORS",
        hex: "#f0741e",
        family: "Orange",
        tone: "vivid",
        flares: ["#ffe04a", "#ff2e63", "#1b0a02"],
        angle: 40,
        accent: "#111216",
        material: "amaray-matte",
        finish: "acid-laser",
        hub: "push-rosette",
        front: "hype-sticker",
        inside: "dither-plate",
        shutter: "anodized",
        specs: {
            dbt: "Amaray Matte",
            dsc: "Neon Tangerine",
            ds: "Laser Etched",
            bt: "Anodized Orange",
            op: "Cadmium",
        },
    },
    {
        name: "CUPRUM",
        house: "RONIN",
        hex: "#c86228",
        family: "Orange",
        tone: "dark",
        flares: ["#ffb36b", "#3fbfa4", "#f9e2c4"],
        angle: 168,
        accent: "#ffb36b",
        material: "polycarbonate",
        finish: "copper-alloy",
        hub: "gold-collar",
        front: "steel-emboss",
        inside: "steel-certificate",
        shutter: null,
        specs: {
            dbt: "Polycarbonate Gloss",
            dsc: "Burnt Copper",
            ds: "Spun Copper Alloy",
            bt: "Brass Collar",
            op: "Forge",
        },
    },
    {
        name: "AUREUS",
        house: "LUX",
        hex: "#d4a238",
        family: "Orange",
        tone: "vivid",
        flares: ["#ffe7a3", "#f6c445", "#3b2606"],
        angle: 254,
        accent: "#fff1c4",
        material: "polycarbonate",
        finish: "obsidian-foil",
        hub: "gold-collar",
        front: "foil-frame",
        inside: "lobby-pocket",
        shutter: "gold",
        specs: {
            dbt: "Polycarbonate Gloss",
            dsc: "Burnished Gold",
            ds: "Obsidian + Gold Foil",
            bt: "Gilded Brass",
            op: "Aureate",
        },
    },
    {
        name: "OCHRA",
        house: "TERRA",
        hex: "#b5802c",
        family: "Orange",
        tone: "dark",
        flares: ["#f0c46b", "#7a4b12", "#e9d7ac"],
        angle: 96,
        accent: "#f0c46b",
        material: "digipak-linen",
        finish: "copper-alloy",
        hub: "obsidian-core",
        front: "index-stripe",
        inside: "witch-parchment",
        shutter: null,
        specs: {
            dbt: "Linen Digipak",
            dsc: "Raw Ochre",
            ds: "Bronze Alloy",
            bt: "Waxed Card",
            op: "Pigment",
        },
    },
    {
        name: "KILN",
        house: "TERRA",
        hex: "#b8563c",
        family: "Orange",
        tone: "dark",
        flares: ["#f08a62", "#4a1a0c", "#ffd3b0"],
        angle: 322,
        accent: "#f2a07c",
        material: "digipak-linen",
        finish: "copper-alloy",
        hub: "machined-aluminum",
        front: "index-stripe",
        inside: "cinema-ticket",
        shutter: null,
        specs: {
            dbt: "Linen Digipak",
            dsc: "Terracotta",
            ds: "Fired Copper",
            bt: "Smoked Acrylic",
            op: "Kiln",
        },
    },
    // ── Yellows / Acids / Chartreuse ──
    {
        name: "PHOSPHOR",
        house: "DEVASTATORS",
        hex: "#d9f224",
        family: "Jaune",
        tone: "vivid",
        flares: ["#2ce8c4", "#ff3df2", "#0d1402"],
        angle: 8,
        accent: "#0d0f05",
        material: "amaray-matte",
        finish: "acid-laser",
        hub: "push-rosette",
        front: "shutter-bar",
        inside: "dither-plate",
        shutter: "steel",
        specs: {
            dbt: "Amaray Matte",
            dsc: "Acid Phosphor",
            ds: "Laser Etched",
            bt: "Anodized Aluminium",
            op: "Phosphor",
        },
    },
    {
        name: "SOLARIS",
        house: "LUX",
        hex: "#e8c928",
        family: "Jaune",
        tone: "vivid",
        flares: ["#ff7a1a", "#fff6b8", "#2b2200"],
        angle: 120,
        accent: "#2b2200",
        material: "polycarbonate",
        finish: "acid-laser",
        hub: "gold-collar",
        front: "hype-sticker",
        inside: "prism-manifest",
        shutter: null,
        specs: {
            dbt: "Polycarbonate Gloss",
            dsc: "Sulphur Sun",
            ds: "Laser Corona",
            bt: "Gold Collar",
            op: "Solar",
        },
    },
    {
        name: "CITRON",
        house: "LUX",
        hex: "#b7df2a",
        family: "Jaune",
        tone: "vivid",
        flares: ["#3ef0a8", "#f5ff9e", "#16210a"],
        angle: 286,
        accent: "#16210a",
        material: "frosted-crystal",
        finish: "acid-laser",
        hub: "tinted-crystal",
        front: "shutter-bar",
        inside: "tomb-spec",
        shutter: "frost",
        specs: {
            dbt: "Frosted Crystal",
            dsc: "Electric Citron",
            ds: "Laser Etched",
            bt: "Frosted Acrylic",
            op: "Citric",
        },
    },
    {
        name: "HALCYON",
        house: "GENESIS",
        hex: "#dfd09b",
        family: "Jaune",
        tone: "light",
        flares: ["#f6c6d8", "#bfe6f2", "#c9a35a"],
        angle: 198,
        accent: "#8a6a2a",
        material: "pearl-resin",
        finish: "iridescent-diffraction",
        hub: "tinted-crystal",
        front: "foil-frame",
        inside: "cinema-ticket",
        shutter: "gold",
        specs: {
            dbt: "Pearl Resin",
            dsc: "Champagne",
            ds: "Specular Iridescent",
            bt: "Gilded Brass",
            op: "Halcyon",
        },
    },
    {
        name: "SAFFRON",
        house: "LUX",
        hex: "#a88e24",
        family: "Jaune",
        tone: "dark",
        flares: ["#f3d468", "#6b5a10", "#fff0b0"],
        angle: 62,
        accent: "#f3d468",
        material: "digipak-linen",
        finish: "copper-alloy",
        hub: "gold-collar",
        front: "hype-sticker",
        inside: "archive-index",
        shutter: null,
        specs: {
            dbt: "Linen Digipak",
            dsc: "Mustard Gold",
            ds: "Brass Alloy",
            bt: "Waxed Card",
            op: "Saffron",
        },
    },
    // ── Greens / Emeralds / Forest / Mint ──
    {
        name: "VERDANT",
        house: "X2",
        hex: "#289652",
        family: "Vert",
        tone: "dark",
        flares: ["#9b5cff", "#7dffb2", "#06180d"],
        angle: 232,
        accent: "#9b5cff",
        material: "polycarbonate",
        finish: "acid-laser",
        hub: "obsidian-core",
        front: "holo-band",
        inside: "witch-parchment",
        shutter: "anodized",
        specs: {
            dbt: "Polycarbonate Gloss",
            dsc: "Witch Emerald",
            ds: "Violet-Emerald Acid",
            bt: "Anodized Green",
            op: "Hex",
        },
    },
    {
        name: "VENOM",
        house: "DEVASTATORS",
        hex: "#2ce864",
        family: "Vert",
        tone: "vivid",
        flares: ["#d9ff3d", "#00c2ff", "#04170a"],
        angle: 150,
        accent: "#04170a",
        material: "amaray-matte",
        finish: "acid-laser",
        hub: "push-rosette",
        front: "hype-sticker",
        inside: "dither-plate",
        shutter: null,
        specs: {
            dbt: "Amaray Matte",
            dsc: "Neon Venom",
            ds: "Laser Etched",
            bt: "Rosette Clip",
            op: "Toxin",
        },
    },
    {
        name: "SYLVAN",
        house: "SHADOW",
        hex: "#174d33",
        family: "Vert",
        tone: "dark",
        flares: ["#8fd1a8", "#c9b77a", "#05140c"],
        angle: 344,
        accent: "#8fd1a8",
        material: "smoked-acrylic",
        finish: "frosted-mirror",
        hub: "tinted-crystal",
        front: "blind-monolith",
        inside: "witch-parchment",
        shutter: "smoke",
        specs: {
            dbt: "Smoked Acrylic",
            dsc: "Deep Pine",
            ds: "Frosted Mirror",
            bt: "Smoked Acrylic",
            op: "Sylvan",
        },
    },
    {
        name: "ZEPHYR",
        house: "GENESIS",
        hex: "#7cd9b4",
        family: "Vert",
        tone: "light",
        flares: ["#c3a6ff", "#fff2a8", "#2c8f74"],
        angle: 28,
        accent: "#1f6b55",
        material: "pearl-resin",
        finish: "iridescent-diffraction",
        hub: "tinted-crystal",
        front: "holo-band",
        inside: "prism-manifest",
        shutter: "frost",
        specs: {
            dbt: "Pearl Resin",
            dsc: "Frosted Mint",
            ds: "Specular Iridescent",
            bt: "Frosted Acrylic",
            op: "Breeze",
        },
    },
    {
        name: "SALVIA",
        house: "TERRA",
        hex: "#6f8c70",
        family: "Vert",
        tone: "dark",
        flares: ["#c6d9b0", "#d8c39a", "#1d2a1e"],
        angle: 188,
        accent: "#c6d9b0",
        material: "digipak-linen",
        finish: "frosted-mirror",
        hub: "machined-aluminum",
        front: "blind-monolith",
        inside: "archive-index",
        shutter: null,
        specs: {
            dbt: "Linen Digipak",
            dsc: "Sage Linen",
            ds: "Frosted Mirror",
            bt: "Waxed Card",
            op: "Herbal",
        },
    },
    {
        name: "OLIVINE",
        house: "RONIN",
        hex: "#596628",
        family: "Vert",
        tone: "dark",
        flares: ["#c8d46a", "#3fa58a", "#1a1e08"],
        angle: 270,
        accent: "#c8d46a",
        material: "polycarbonate",
        finish: "copper-alloy",
        hub: "gold-collar",
        front: "index-stripe",
        inside: "steel-certificate",
        shutter: null,
        specs: {
            dbt: "Polycarbonate Gloss",
            dsc: "Field Olive",
            ds: "Verdigris Bronze",
            bt: "Anodized Aluminium",
            op: "Patina",
        },
    },
    // ── Teals / Cyans / Aqua / Ice ──
    {
        name: "CYGNUS",
        house: "COMETS",
        hex: "#14c8dc",
        family: "Cyan",
        tone: "vivid",
        flares: ["#ff2fb3", "#7a5cff", "#031417"],
        angle: 110,
        accent: "#031417",
        material: "frosted-crystal",
        finish: "iridescent-diffraction",
        hub: "machined-aluminum",
        front: "shutter-bar",
        inside: "tomb-spec",
        shutter: "steel",
        specs: {
            dbt: "Frosted Crystal",
            dsc: "Electric Cyan",
            ds: "Cyan-Magenta Diffraction",
            bt: "Anodized Aluminium",
            op: "Marine",
        },
    },
    {
        name: "ABYSS",
        house: "SHADOW",
        hex: "#145966",
        family: "Cyan",
        tone: "dark",
        flares: ["#5fe0e6", "#1b2f5e", "#c5f2f0"],
        angle: 214,
        accent: "#5fe0e6",
        material: "smoked-acrylic",
        finish: "frosted-mirror",
        hub: "obsidian-core",
        front: "blind-monolith",
        inside: "lobby-pocket",
        shutter: null,
        specs: {
            dbt: "Smoked Acrylic",
            dsc: "Deep Petrol",
            ds: "Frosted Mirror",
            bt: "Smoked Acrylic",
            op: "Benthic",
        },
    },
    {
        name: "BOREAL",
        house: "COMETS",
        hex: "#7ec8d9",
        family: "Cyan",
        tone: "light",
        flares: ["#d9b8ff", "#e8fbff", "#2f7f99"],
        angle: 330,
        accent: "#1d5566",
        material: "frosted-crystal",
        finish: "iridescent-diffraction",
        hub: "tinted-crystal",
        front: "shutter-bar",
        inside: "prism-manifest",
        shutter: "frost",
        specs: {
            dbt: "Frosted Crystal",
            dsc: "Glacier Ice",
            ds: "Specular Iridescent",
            bt: "Frosted Acrylic",
            op: "Glacial",
        },
    },
    {
        name: "TETHYS",
        house: "COMETS",
        hex: "#1ca89e",
        family: "Cyan",
        tone: "dark",
        flares: ["#7ff5e0", "#4c7dff", "#e0fffa"],
        angle: 52,
        accent: "#7ff5e0",
        material: "frosted-crystal",
        finish: "frosted-mirror",
        hub: "machined-aluminum",
        front: "index-stripe",
        inside: "dither-plate",
        shutter: null,
        specs: {
            dbt: "Frosted Crystal",
            dsc: "Turquoise",
            ds: "Frosted Mirror",
            bt: "Machined Aluminium",
            op: "Lagoon",
        },
    },
    {
        name: "MARINA",
        house: "X2",
        hex: "#4ca696",
        family: "Cyan",
        tone: "dark",
        flares: ["#ff8fc7", "#b6f2e2", "#0b2622"],
        angle: 160,
        accent: "#ff8fc7",
        material: "frosted-crystal",
        finish: "iridescent-diffraction",
        hub: "push-rosette",
        front: "holo-band",
        inside: "cinema-ticket",
        shutter: "anodized",
        specs: {
            dbt: "Frosted Crystal",
            dsc: "Seafoam",
            ds: "Rose-Aqua Diffraction",
            bt: "Anodized Teal",
            op: "Littoral",
        },
    },
    // ── Blues / Cobalts / Indigos / Navy ──
    {
        name: "NIAGARA",
        house: "COMETS",
        hex: "#3b78f5",
        family: "Bleu",
        tone: "vivid",
        flares: ["#14e0ff", "#ff3fae", "#050b1f"],
        angle: 0,
        accent: "#e8f0ff",
        material: "polycarbonate",
        finish: "iridescent-diffraction",
        hub: "machined-aluminum",
        front: "shutter-bar",
        inside: "tomb-spec",
        shutter: "steel",
        specs: {
            dbt: "Polycarbonate Matte",
            dsc: "Powder Blue",
            ds: "Specular Iridescent",
            bt: "Anodized Aluminium",
            op: "Marine",
        },
    },
    {
        name: "AZURITE",
        house: "LUX",
        hex: "#1e42c8",
        family: "Bleu",
        tone: "vivid",
        flares: ["#e0b84a", "#7fa8ff", "#040a26"],
        angle: 246,
        accent: "#e0b84a",
        material: "steelbook-brushed",
        finish: "brushed-chrome",
        hub: "machined-aluminum",
        front: "foil-frame",
        inside: "steel-certificate",
        shutter: "gold",
        specs: {
            dbt: "Brushed Steel",
            dsc: "Klein Cobalt",
            ds: "Anodized Chrome",
            bt: "Gilded Brass",
            op: "Lapis",
        },
    },
    {
        name: "ORION",
        house: "COMETS",
        hex: "#13234d",
        family: "Bleu",
        tone: "dark",
        flares: ["#6a8cff", "#c64dff", "#8ff3ff"],
        angle: 300,
        accent: "#8ff3ff",
        material: "obsidian-gloss",
        finish: "dichroic-prism",
        hub: "obsidian-core",
        front: "holo-band",
        inside: "prism-manifest",
        shutter: null,
        specs: {
            dbt: "Obsidian Gloss",
            dsc: "Midnight Navy",
            ds: "Dichroic Foil",
            bt: "Obsidian Core",
            op: "Stellar",
        },
    },
    {
        name: "FJORD",
        house: "RONIN",
        hex: "#4c6b8c",
        family: "Bleu",
        tone: "dark",
        flares: ["#a9c6e6", "#e7eef6", "#1a2536"],
        angle: 84,
        accent: "#a9c6e6",
        material: "steelbook-brushed",
        finish: "brushed-chrome",
        hub: "machined-aluminum",
        front: "steel-emboss",
        inside: "archive-index",
        shutter: "steel",
        specs: {
            dbt: "Brushed Steel",
            dsc: "Arctic Slate",
            ds: "Brushed Chrome",
            bt: "Anodized Aluminium",
            op: "Nordic",
        },
    },
    {
        name: "NOCTURNE",
        house: "SHADOW",
        hex: "#2f2d7d",
        family: "Bleu",
        tone: "dark",
        flares: ["#d6b25e", "#8f7dff", "#0a0a24"],
        angle: 176,
        accent: "#d6b25e",
        material: "obsidian-gloss",
        finish: "obsidian-foil",
        hub: "gold-collar",
        front: "blind-monolith",
        inside: "tomb-spec",
        shutter: null,
        specs: {
            dbt: "Obsidian Gloss",
            dsc: "Twilight Indigo",
            ds: "Matte Obsidian + Gold Foil",
            bt: "Gold Collar",
            op: "Nocturne",
        },
    },
    {
        name: "TEMPEST",
        house: "RONIN",
        hex: "#385c78",
        family: "Bleu",
        tone: "dark",
        flares: ["#8fc3e8", "#d1d8e0", "#0f1a24"],
        angle: 22,
        accent: "#8fc3e8",
        material: "steelbook-brushed",
        finish: "brushed-chrome",
        hub: "push-rosette",
        front: "steel-emboss",
        inside: "dither-plate",
        shutter: null,
        specs: {
            dbt: "Brushed Steel",
            dsc: "Steel Blue",
            ds: "Brushed Chrome",
            bt: "Smoked Acrylic",
            op: "Squall",
        },
    },
    // ── Violets / Purples / Plums / Lilacs ──
    {
        name: "TAROT",
        house: "X2",
        hex: "#5e3c78",
        family: "Violet",
        tone: "dark",
        flares: ["#e3b85c", "#c58cff", "#170b22"],
        angle: 138,
        accent: "#e3b85c",
        material: "smoked-acrylic",
        finish: "dichroic-prism",
        hub: "gold-collar",
        front: "foil-frame",
        inside: "witch-parchment",
        shutter: null,
        specs: {
            dbt: "Smoked Acrylic",
            dsc: "Smoky Amethyst",
            ds: "Dichroic Foil",
            bt: "Gold Collar",
            op: "Arcana",
        },
    },
    {
        name: "AEON",
        house: "X2",
        hex: "#8a2be2",
        family: "Violet",
        tone: "vivid",
        flares: ["#2cf0c8", "#ff4fd8", "#0f0420"],
        angle: 266,
        accent: "#2cf0c8",
        material: "smoked-acrylic",
        finish: "dichroic-prism",
        hub: "tinted-crystal",
        front: "holo-band",
        inside: "prism-manifest",
        shutter: "anodized",
        specs: {
            dbt: "Smoked Acrylic",
            dsc: "Ultraviolet",
            ds: "Dichroic Prism",
            bt: "Anodized Violet",
            op: "Aeon",
        },
    },
    {
        name: "UMBRA",
        house: "SHADOW",
        hex: "#4a1d4f",
        family: "Violet",
        tone: "dark",
        flares: ["#c9a0d6", "#e7c27a", "#12051a"],
        angle: 46,
        accent: "#c9a0d6",
        material: "obsidian-gloss",
        finish: "obsidian-foil",
        hub: "obsidian-core",
        front: "blind-monolith",
        inside: "lobby-pocket",
        shutter: "smoke",
        specs: {
            dbt: "Obsidian Gloss",
            dsc: "Velvet Plum",
            ds: "Lilac Foil Sliver",
            bt: "Smoked Acrylic",
            op: "Umbral",
        },
    },
    {
        name: "AETHER",
        house: "GENESIS",
        hex: "#9c7fd1",
        family: "Violet",
        tone: "light",
        flares: ["#9ff0ff", "#ffd1ec", "#4b3a8f"],
        angle: 204,
        accent: "#3f2f7a",
        material: "pearl-resin",
        finish: "iridescent-diffraction",
        hub: "tinted-crystal",
        front: "holo-band",
        inside: "tomb-spec",
        shutter: "frost",
        specs: {
            dbt: "Pearl Resin",
            dsc: "Iridescent Lavender",
            ds: "Specular Iridescent",
            bt: "Frosted Acrylic",
            op: "Aether",
        },
    },
    {
        name: "KAIROS",
        house: "X2",
        hex: "#783878",
        family: "Violet",
        tone: "dark",
        flares: ["#ff7ad1", "#7ad8ff", "#1e0a1e"],
        angle: 318,
        accent: "#ff7ad1",
        material: "smoked-acrylic",
        finish: "dichroic-prism",
        hub: "push-rosette",
        front: "index-stripe",
        inside: "archive-index",
        shutter: null,
        specs: {
            dbt: "Smoked Acrylic",
            dsc: "Bruised Orchid",
            ds: "Dichroic Prism",
            bt: "Rosette Clip",
            op: "Moment",
        },
    },
    // ── Magentas / Pinks / Corals / Roses ──
    {
        name: "SYNTAX",
        house: "DEVASTATORS",
        hex: "#df208a",
        family: "Rose",
        tone: "vivid",
        flares: ["#2ce6ff", "#ffe23d", "#22031a"],
        angle: 94,
        accent: "#2ce6ff",
        material: "amaray-matte",
        finish: "picture-disc",
        hub: "push-rosette",
        front: "hype-sticker",
        inside: "cinema-ticket",
        shutter: "steel",
        specs: {
            dbt: "Amaray Matte",
            dsc: "Hot Magenta",
            ds: "Picture Print",
            bt: "Anodized Aluminium",
            op: "Syntax",
        },
    },
    {
        name: "REQUIEM",
        house: "GENESIS",
        hex: "#ba6c7d",
        family: "Rose",
        tone: "light",
        flares: ["#f6d0a8", "#7c2f45", "#ffe6ee"],
        angle: 226,
        accent: "#6e2a3c",
        material: "pearl-resin",
        finish: "picture-disc",
        hub: "gold-collar",
        front: "steel-emboss",
        inside: "lobby-pocket",
        shutter: null,
        specs: {
            dbt: "Pearl Resin",
            dsc: "Dusty Rose",
            ds: "Picture Lacquer",
            bt: "Gold Collar",
            op: "Elegy",
        },
    },
    {
        name: "HELIOS",
        house: "LUX",
        hex: "#e87a64",
        family: "Rose",
        tone: "vivid",
        flares: ["#ffd36b", "#ff4f8b", "#2a0d06"],
        angle: 348,
        accent: "#2a0d06",
        material: "polycarbonate",
        finish: "picture-disc",
        hub: "push-rosette",
        front: "hype-sticker",
        inside: "cinema-ticket",
        shutter: "frost",
        specs: {
            dbt: "Polycarbonate Gloss",
            dsc: "Coral Peach",
            ds: "Amber-Rose Picture",
            bt: "Frosted Acrylic",
            op: "Helion",
        },
    },
    {
        name: "SPECTRA",
        house: "X2",
        hex: "#c824b8",
        family: "Rose",
        tone: "vivid",
        flares: ["#30f0ff", "#b6ff3d", "#1c0419"],
        angle: 70,
        accent: "#b6ff3d",
        material: "polycarbonate",
        finish: "dichroic-prism",
        hub: "tinted-crystal",
        front: "holo-band",
        inside: "lobby-pocket",
        shutter: null,
        specs: {
            dbt: "Polycarbonate Gloss",
            dsc: "Neon Fuchsia",
            ds: "Dichroic Prism",
            bt: "Tinted Crystal",
            op: "Spectral",
        },
    },
    {
        name: "NACRE",
        house: "GENESIS",
        hex: "#9c6c8c",
        family: "Rose",
        tone: "light",
        flares: ["#bfeaff", "#ffe0b8", "#5a3550"],
        angle: 152,
        accent: "#4e2a44",
        material: "pearl-resin",
        finish: "dichroic-prism",
        hub: "machined-aluminum",
        front: "foil-frame",
        inside: "steel-certificate",
        shutter: "frost",
        specs: {
            dbt: "Pearl Resin",
            dsc: "Mauve Pearl",
            ds: "Nacreous Dichroic",
            bt: "Frosted Acrylic",
            op: "Nacre",
        },
    },
    // ── Neutrals / Monochromes / Metals / Earths ──
    {
        name: "VANTA",
        house: "SHADOW",
        hex: "#111216",
        family: "Neutre",
        tone: "dark",
        flares: ["#cfa64a", "#6b7280", "#000000"],
        angle: 270,
        accent: "#cfa64a",
        material: "obsidian-gloss",
        finish: "obsidian-foil",
        hub: "obsidian-core",
        front: "blind-monolith",
        inside: "tomb-spec",
        shutter: null,
        specs: {
            dbt: "Obsidian Monolith",
            dsc: "Vanta Black",
            ds: "Matte Obsidian + Gold Foil",
            bt: "Obsidian Core",
            op: "Vanta",
        },
    },
    {
        name: "CANDOR",
        house: "GENESIS",
        hex: "#e8e6df",
        family: "Neutre",
        tone: "light",
        flares: ["#f3d9c4", "#cfe3f5", "#7b7f88"],
        angle: 34,
        accent: "#3c3a34",
        material: "pearl-resin",
        finish: "brushed-chrome",
        hub: "machined-aluminum",
        front: "index-stripe",
        inside: "archive-index",
        shutter: null,
        specs: {
            dbt: "Pearl Resin",
            dsc: "Alabaster Pearl",
            ds: "Brushed Chrome",
            bt: "Anodized Aluminium",
            op: "Candour",
        },
    },
    {
        name: "IRIDIUM",
        house: "RONIN",
        hex: "#8e97a4",
        family: "Neutre",
        tone: "vivid",
        flares: ["#b9a7ff", "#9ee6ff", "#2a2f37"],
        angle: 122,
        accent: "#14171c",
        material: "steelbook-brushed",
        finish: "brushed-chrome",
        hub: "machined-aluminum",
        front: "steel-emboss",
        inside: "steel-certificate",
        shutter: null,
        specs: {
            dbt: "Brushed Titanium",
            dsc: "Titanium Grey",
            ds: "Anodized Chrome",
            bt: "Machined Aluminium",
            op: "Iridium",
        },
    },
    {
        name: "CINDER",
        house: "DEVASTATORS",
        hex: "#343230",
        family: "Neutre",
        tone: "dark",
        flares: ["#ff5a1f", "#b9b4ad", "#0c0b0a"],
        angle: 196,
        accent: "#ff5a1f",
        material: "steelbook-brushed",
        finish: "frosted-mirror",
        hub: "obsidian-core",
        front: "shutter-bar",
        inside: "dither-plate",
        shutter: "smoke",
        specs: {
            dbt: "Blackened Steel",
            dsc: "Warm Charcoal",
            ds: "Frosted Mirror",
            bt: "Smoked Acrylic",
            op: "Ash",
        },
    },
    {
        name: "CODEX",
        house: "TERRA",
        hex: "#8f7a5e",
        family: "Neutre",
        tone: "dark",
        flares: ["#e8d3a8", "#7a3b22", "#2a2015"],
        angle: 238,
        accent: "#e8d3a8",
        material: "digipak-linen",
        finish: "picture-disc",
        hub: "gold-collar",
        front: "foil-frame",
        inside: "witch-parchment",
        shutter: null,
        specs: {
            dbt: "Linen Digipak",
            dsc: "Sepia Parchment",
            ds: "Illuminated Picture",
            bt: "Gilded Brass",
            op: "Vellum",
        },
    },
    {
        name: "TANNIN",
        house: "TERRA",
        hex: "#3b271c",
        family: "Neutre",
        tone: "dark",
        flares: ["#d79a5e", "#f3d2a6", "#140b06"],
        angle: 14,
        accent: "#d79a5e",
        material: "digipak-linen",
        finish: "copper-alloy",
        hub: "obsidian-core",
        front: "foil-frame",
        inside: "cinema-ticket",
        shutter: null,
        specs: {
            dbt: "Linen Digipak",
            dsc: "Dark Espresso",
            ds: "Roasted Copper",
            bt: "Waxed Card",
            op: "Tannin",
        },
    },
    {
        name: "MERIDIAN",
        house: "COMETS",
        hex: "#bfc6cf",
        family: "Neutre",
        tone: "light",
        flares: ["#a8d8ff", "#ffd0e8", "#4a525c"],
        angle: 312,
        accent: "#1e2a38",
        material: "frosted-crystal",
        finish: "brushed-chrome",
        hub: "push-rosette",
        front: "steel-emboss",
        inside: "steel-certificate",
        shutter: "frost",
        specs: {
            dbt: "Frosted Crystal",
            dsc: "Silver Frost",
            ds: "Brushed Chrome",
            bt: "Frosted Acrylic",
            op: "Meridian",
        },
    },
    {
        name: "MONOLITH",
        house: "X2",
        hex: "#232933",
        family: "Neutre",
        tone: "dark",
        flares: ["#7cf2ff", "#b28cff", "#08090c"],
        angle: 90,
        accent: "#7cf2ff",
        material: "obsidian-gloss",
        finish: "frosted-mirror",
        hub: "tinted-crystal",
        front: "shutter-bar",
        inside: "prism-manifest",
        shutter: "steel",
        specs: {
            dbt: "Obsidian Monolith",
            dsc: "Dark Slate",
            ds: "Frosted Mirror",
            bt: "Anodized Aluminium",
            op: "Monolith",
        },
    },
];

// ─── Catalog ─────────────────────────────────────────────────────────────────

export const TOMB_CATALOG: ReadonlyArray<TombDesign> =
    TOMB_SEEDS.map(buildDesign);

export const TOMB_BY_INDEX: ReadonlyMap<number, TombDesign> = new Map(
    TOMB_CATALOG.map((design) => [design.index, design]),
);
