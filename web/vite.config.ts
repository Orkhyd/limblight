import { cpSync, readdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// The demo site (README, "Demo site"): the same app, its API answered in
// the page from the anonymised JSON of web/demo-api (src/demo.ts).
const DEMO_TITLE = "Limblight · Démo";
const DEMO_URL = "https://limblight-demo.orkhyd.com";
const DEMO_CSP =
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' data: blob: https://image.tmdb.org; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
const GOOGLE_FONTS =
    /\s*<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com" \/>\s*<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin \/>\s*<link\s+href="https:\/\/fonts\.googleapis\.com[^"]*"\s+rel="stylesheet"\s*\/>/;
const demo = (): Plugin => {
    let outDir = "";
    return {
        name: "limblight-demo",
        apply: "build",
        configResolved(config) {
            outDir = resolve(config.root, config.build.outDir);
        },
        // The server fills these on the real site; the demo has none.
        transformIndexHtml: (html) =>
            html
                .replace(
                    GOOGLE_FONTS,
                    '\n        <link rel="stylesheet" href="/fonts/fonts.css" />',
                )
                .replace(
                    '<meta charset="UTF-8" />',
                    `<meta charset="UTF-8" />
        <meta http-equiv="Content-Security-Policy" content="${DEMO_CSP}" />
        <meta name="referrer" content="no-referrer" />`,
                )
                .replaceAll("__SITE_TITLE__", DEMO_TITLE)
                .replaceAll("__PUBLIC_URL__", DEMO_URL)
                .replace(
                    "<title>Limblight</title>",
                    `<title>${DEMO_TITLE}</title>`,
                ),
        closeBundle() {
            for (const file of readdirSync(outDir))
                if (file === "sw.js" || /-dev\.[a-z]+$/.test(file))
                    rmSync(resolve(outDir, file));
            cpSync(
                resolve(__dirname, "demo-api"),
                resolve(outDir, "demo-api"),
                {
                    recursive: true,
                },
            );
        },
    };
};

// In dev, /api (and /events, the out-of-git event frames) is proxied to
// the bot's ApiServer so the browser never sees a cross-origin request. A production build talks to whatever
// VITE_API_URL points at (empty = same origin, e.g. behind one proxy).
export default defineConfig(({ mode }) => ({
    plugins: mode === "demo" ? [react(), demo()] : [react()],
    build: mode === "demo" ? { outDir: "dist-demo" } : {},
    server: {
        port: 5173,
        proxy: {
            "/api": process.env.API_TARGET ?? "http://localhost:4200",
            "/events": process.env.API_TARGET ?? "http://localhost:4200",
        },
    },
}));
