// Picks the theme before the first paint, so a Rose page never flashes
// dark. A classic script in <head>, not inline (the CSP allows 'self'
// scripts only) and not bundled (Vite's modules run after the paint).
// Same rules as src/theme.ts, which takes over once the app runs.
(() => {
    let choice = null;
    try {
        choice = localStorage.getItem("theme");
    } catch {
        // storage blocked: the default
    }
    // Nuit unless Rose was picked, or Auto and the system is light.
    const theme =
        choice === "rose" ||
        (choice === "auto" &&
            matchMedia("(prefers-color-scheme: light)").matches)
            ? "rose"
            : "nuit";
    document.documentElement.dataset.theme = theme;
    document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", theme === "rose" ? "#f5f0e8" : "#0d0d0c");
})();
