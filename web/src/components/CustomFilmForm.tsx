import { useEffect, useMemo, useRef, useState } from "react";
import { type ApiFilm, type CustomFilmInput, saveCustomFilm } from "../api";
import { GENRES } from "../format";

// Every country the browser can name in French, from the two-letter
// codes -- no country list shipped with the site. Skips the codes that
// aren't countries (EU, UN, pseudo-regions).
const NOT_COUNTRIES = new Set([
    "AC",
    "CP",
    "DG",
    "EA",
    "EU",
    "EZ",
    "IC",
    "QO",
    "TA",
    "UN",
    "XA",
    "XB",
    "ZZ",
]);
const useCountries = () =>
    useMemo(() => {
        const names = new Intl.DisplayNames(["fr"], {
            type: "region",
            fallback: "none",
        });
        const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        const out: Array<[string, string]> = [];
        for (const a of letters)
            for (const b of letters) {
                const code = a + b;
                const name = NOT_COUNTRIES.has(code)
                    ? undefined
                    : names.of(code);
                if (name && name !== code) out.push([code, name]);
            }
        return out.sort((x, y) => x[1].localeCompare(y[1], "fr"));
    }, []);

// The picked image, scaled to a poster's width and re-encoded as JPEG --
// what's stored is a few dozen KB whatever was uploaded.
const POSTER_WIDTH = 500;
const toPoster = async (file: File): Promise<string> => {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, POSTER_WIDTH / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
        .getContext("2d")
        ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
};

const toInt = (s: string) => (s.trim() === "" ? null : Number(s));

// A flim TMDB doesn't have: title (only required field), year,
// director, runtime, origin, genres, synopsis, poster. Empty for a new
// one, filled from `film` to edit one. onSaved gets its id.
export const CustomFilmForm = ({
    film,
    initialTitle,
    onSaved,
    onCancel,
}: {
    film?: ApiFilm;
    initialTitle?: string;
    onSaved: (id: number, title: string) => void;
    onCancel: () => void;
}) => {
    const countries = useCountries();
    const [title, setTitle] = useState(film?.title ?? initialTitle ?? "");
    const [year, setYear] = useState(film?.year ? String(film.year) : "");
    const [director, setDirector] = useState(film?.director ?? "");
    const [runtime, setRuntime] = useState(
        film?.runtimeMinutes ? String(film.runtimeMinutes) : "",
    );
    const [country, setCountry] = useState(film?.countries[0] ?? "");
    const [genres, setGenres] = useState<ReadonlyArray<string>>(
        film?.genres ?? [],
    );
    const [overview, setOverview] = useState(film?.overview ?? "");
    // undefined: keep the current poster; null: remove it.
    const [poster, setPoster] = useState<string | null | undefined>(undefined);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const titleRef = useRef<HTMLInputElement>(null);
    useEffect(() => titleRef.current?.focus(), []);

    const shownPoster =
        poster === undefined ? (film?.posterUrl ?? null) : poster;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const input: CustomFilmInput = {
            title,
            year: toInt(year),
            director: director.trim() || null,
            runtimeMinutes: toInt(runtime),
            genres,
            countries: country ? [country] : [],
            overview: overview.trim() || null,
            ...(poster === undefined ? {} : { poster }),
        };
        saveCustomFilm(film ? { ...input, id: film.tmdbId } : input)
            .then((r) => onSaved(r.id, title.trim()))
            .catch((err: Error) => {
                setError(err.message);
                setBusy(false);
            });
    };

    return (
        <form className="custom-film" onSubmit={submit}>
            <div className="custom-film__poster">
                {shownPoster ? (
                    <img src={shownPoster} alt="" />
                ) : (
                    <span className="tile__fallback">{title || "Affiche"}</span>
                )}
                <label className="action custom-film__upload">
                    {shownPoster ? "Changer l'affiche" : "Ajouter une affiche"}
                    <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            toPoster(file)
                                .then(setPoster)
                                .catch(() =>
                                    setError(
                                        "Cette image n'a pas pu être lue.",
                                    ),
                                );
                        }}
                    />
                </label>
                {shownPoster && (
                    <button
                        type="button"
                        className="custom-film__remove mono"
                        onClick={() => setPoster(null)}
                    >
                        Retirer l'affiche
                    </button>
                )}
            </div>
            <div className="custom-film__fields">
                <label>
                    <span className="mono muted">Titre</span>
                    <input
                        ref={titleRef}
                        className="search"
                        value={title}
                        maxLength={200}
                        required
                        onChange={(e) => setTitle(e.target.value)}
                    />
                </label>
                <div className="custom-film__row">
                    <label>
                        <span className="mono muted">Année</span>
                        <input
                            className="search"
                            inputMode="numeric"
                            value={year}
                            onChange={(e) =>
                                setYear(
                                    e.target.value
                                        .replace(/\D/g, "")
                                        .slice(0, 4),
                                )
                            }
                        />
                    </label>
                    <label>
                        <span className="mono muted">Durée (min)</span>
                        <input
                            className="search"
                            inputMode="numeric"
                            value={runtime}
                            onChange={(e) =>
                                setRuntime(
                                    e.target.value
                                        .replace(/\D/g, "")
                                        .slice(0, 4),
                                )
                            }
                        />
                    </label>
                </div>
                <div className="custom-film__row">
                    <label>
                        <span className="mono muted">Réalisation</span>
                        <input
                            className="search"
                            value={director}
                            maxLength={100}
                            onChange={(e) => setDirector(e.target.value)}
                        />
                    </label>
                    <label>
                        <span className="mono muted">Pays d'origine</span>
                        <select
                            className="search"
                            value={country}
                            onChange={(e) => setCountry(e.target.value)}
                        >
                            <option value="">—</option>
                            {countries.map(([code, name]) => (
                                <option key={code} value={code}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                <fieldset className="custom-film__genres">
                    <legend className="mono muted">Genres</legend>
                    {Object.entries(GENRES).map(([key, label]) => {
                        const on = genres.includes(key);
                        return (
                            <button
                                key={key}
                                type="button"
                                className={on ? "chip is-on" : "chip"}
                                aria-pressed={on}
                                onClick={() =>
                                    setGenres(
                                        on
                                            ? genres.filter((g) => g !== key)
                                            : [...genres, key].slice(0, 6),
                                    )
                                }
                            >
                                {label}
                            </button>
                        );
                    })}
                </fieldset>
                <label>
                    <span className="mono muted">Synopsis</span>
                    <textarea
                        className="avis__comment"
                        rows={3}
                        maxLength={2000}
                        value={overview}
                        onChange={(e) => setOverview(e.target.value)}
                    />
                </label>
                <div className="share__buttons">
                    <button
                        type="submit"
                        className="action action--primary"
                        disabled={busy || !title.trim()}
                    >
                        {busy ? "…" : film ? "Enregistrer" : "Créer la fiche"}
                    </button>
                    <button
                        type="button"
                        className="action"
                        disabled={busy}
                        onClick={onCancel}
                    >
                        Annuler
                    </button>
                </div>
                {error && (
                    <p className="share__error mono" role="alert">
                        {error}
                    </p>
                )}
            </div>
        </form>
    );
};
