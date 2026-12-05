const dateFmt = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
});
const dayMonthFmt = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
});
const longFmt = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
});

export const formatDate = (iso: string | Date) => dateFmt.format(new Date(iso));
export const formatDayMonth = (iso: string | Date) =>
    dayMonthFmt.format(new Date(iso)).replace(".", "");
export const formatLongDate = (iso: string | Date) =>
    longFmt.format(new Date(iso));

export const formatRuntime = (minutes: number | null) => {
    if (!minutes) return null;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h === 0 ? `${m} min` : `${h} h ${String(m).padStart(2, "0")}`;
};

export const pad = (n: number, width = 3) => String(n).padStart(width, "0");

export const plural = (n: number, one: string, many: string) =>
    `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;

export const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

// TMDB's genre names come back in English (Tmdb.ts doesn't pass a
// language) -- mapped here rather than in the bot so the embeds there
// keep whatever they show today.
export const GENRES: Record<string, string> = {
    Action: "Action",
    Adventure: "Aventure",
    Animation: "Animation",
    Comedy: "Comédie",
    Crime: "Crime",
    Documentary: "Documentaire",
    Drama: "Drame",
    Family: "Familial",
    Fantasy: "Fantastique",
    History: "Histoire",
    Horror: "Horreur",
    Music: "Musique",
    Mystery: "Mystère",
    Romance: "Romance",
    "Science Fiction": "Science-fiction",
    "TV Movie": "Téléflim",
    Thriller: "Thriller",
    War: "Guerre",
    Western: "Western",
};
export const genreFr = (genre: string) => GENRES[genre] ?? genre;

// The big title's class: an accented capital (L'Âge, État) needs room
// above the tight line box -- see .detail__title--accent.
export const detailTitleClass = (title: string) =>
    /[À-ÖØ-Þ]/.test(title)
        ? "detail__title detail__title--accent"
        : "detail__title";

// A point in a film, as a player shows it: "1:12:40", "42:10".
export const clock = (seconds: number) => {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(h > 0 ? 2 : 1, "0");
    const ss = String(s % 60).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};
