// The site's two themes (styles.css, <html data-theme>): Nuit, the dark
// screening room, and Rose Néon, light. Nuit until another is picked;
// "auto" follows the system's light/dark setting. public/theme.js applies the same rules before the
// first paint; this keeps them in step afterwards.

export type ThemeChoice = "auto" | "nuit" | "rose";
type Theme = Exclude<ThemeChoice, "auto">;

const KEY = "theme";
const LIGHT = "(prefers-color-scheme: light)";
const BAR: Record<Theme, string> = { nuit: "#0d0d0c", rose: "#f5f0e8" };

export const readThemeChoice = (): ThemeChoice => {
    try {
        const v = localStorage.getItem(KEY);
        if (v === "auto" || v === "rose") return v;
    } catch {
        // storage blocked: the default
    }
    return "nuit";
};

const resolve = (choice: ThemeChoice): Theme =>
    choice === "auto" ? (matchMedia(LIGHT).matches ? "rose" : "nuit") : choice;

const apply = (choice: ThemeChoice) => {
    const theme = resolve(choice);
    document.documentElement.dataset.theme = theme;
    document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", BAR[theme]);
};

export const setThemeChoice = (choice: ThemeChoice) => {
    try {
        if (choice === "nuit") localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, choice);
    } catch {
        // not remembered; still applied for this visit
    }
    apply(choice);
};

// On "auto", the system switching (sunset, a phone's dark mode) switches
// the site along.
export const followSystemTheme = () => {
    apply(readThemeChoice());
    matchMedia(LIGHT).addEventListener("change", () => {
        if (readThemeChoice() === "auto") apply("auto");
    });
};
