export type TombHouse =
    | "GENESIS"
    | "LUX"
    | "SHADOW"
    | "COMETS"
    | "TERRA"
    | "RONIN"
    | "DEVASTATORS"
    | "X2";

export type TombShellMaterial =
    | "polycarbonate"
    | "frosted-crystal"
    | "amaray-matte"
    | "steelbook-brushed"
    | "digipak-linen"
    | "smoked-acrylic"
    | "obsidian-gloss"
    | "pearl-resin";

export type TombFrontAccent =
    | "shutter-bar"
    | "hype-sticker"
    | "foil-frame"
    | "steel-emboss"
    | "blind-monolith"
    | "holo-band"
    | "index-stripe";

export type TombInsideStyle =
    | "tomb-spec"
    | "cinema-ticket"
    | "witch-parchment"
    | "lobby-pocket"
    | "steel-certificate"
    | "dither-plate"
    | "prism-manifest"
    | "archive-index";

export type TombDiscFinish =
    | "iridescent-diffraction"
    | "brushed-chrome"
    | "picture-disc"
    | "obsidian-foil"
    | "dichroic-prism"
    | "acid-laser"
    | "frosted-mirror"
    | "copper-alloy";

export type TombHubStyle =
    | "machined-aluminum"
    | "push-rosette"
    | "tinted-crystal"
    | "gold-collar"
    | "obsidian-core";

export interface TombSpecs {
    /** Disc Body Type (e.g. "Polycarbonate Matte", "Brushed Steel") */
    readonly dbt: string;
    /** Disc Shell Color (e.g. "Powder Blue", "Acid Phosphor") */
    readonly dsc: string;
    /** Disc Surface (e.g. "Specular Iridescent", "Dichroic Foil") */
    readonly ds: string;
    /** Bracket / Shutter Type (e.g. "Anodized Aluminium", "Frosted Acrylic") */
    readonly bt: string;
    /** Optical Polymer / Finish (e.g. "Marine", "Vanta") */
    readonly op: string;
}

export interface TombDesign {
    readonly index: number; // 1..50
    readonly roman: string; // "I".."L"
    readonly code: string; // "TOMB-01".."TOMB-50"
    readonly name: string; // Uppercase specimen name e.g. "NIAGARA"
    readonly house: TombHouse;
    /** Anchor dominant color in #rrggbb used for OKLab perceptual matching */
    readonly targetHex: string;
    /** French color family label for browsing/filtering */
    readonly colorFamily: string;
    /** Visual material palette (CSS values) */
    readonly shellBg: string;
    readonly shellBorder: string;
    readonly shellGlow: string;
    readonly shellText: string;
    readonly accentColor: string;
    readonly spineBg: string;
    readonly spineDark: string;
    readonly trayBg: string;
    readonly wellBg: string;
    readonly insideBg: string;
    readonly backBg: string;
    /** Optical disc styling */
    readonly discFinish: TombDiscFinish;
    readonly discGradient: string;
    readonly discRingColor: string;
    readonly discInkColor: string;
    readonly hubStyle: TombHubStyle;
    /** Architectural selectors */
    readonly shellMaterial: TombShellMaterial;
    readonly frontAccent: TombFrontAccent;
    readonly insideStyle: TombInsideStyle;
    /** Optional Rudnick MiniDisc-inspired shutter plate inside the tray */
    readonly shutterBg: string | null;
    readonly shutterInk: string | null;
    readonly specs: TombSpecs;
}

export interface PosterColorInfo {
    readonly hex: string;
    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly source: "poster" | "fallback";
}

export interface TombMatch {
    readonly design: TombDesign;
    readonly color: PosterColorInfo;
    readonly distance: number;
}
