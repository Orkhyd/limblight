import { useEffect, useRef, useState } from "react";
import { addSolo, type FilmCandidate, searchFilms } from "../api";
import { programme } from "../programme";
import { href } from "../router";
import { CustomFilmForm } from "./CustomFilmForm";
import { Panel } from "./FilmFixer";

const today = () => new Date().toISOString().slice(0, 10);

// "+ Ajouter un film": a solo watch added by hand -- search TMDB, pick
// the film, say when. It lands among "Mes solos" (private), and "Passer
// en Ensemble" on its page turns it into a session if it was a group one.
export const AddSolo = ({ onChanged }: { onChanged: () => void }) => {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                className="action"
                onClick={() => setOpen(true)}
            >
                {programme ? "+ Ajouter un film" : "+ Ajouter un flim"}
            </button>
            {open && (
                <Panel
                    title={programme ? "Ajouter un film" : "Ajouter un flim"}
                    onClose={() => setOpen(false)}
                >
                    <AddSoloForm
                        onAdded={(id) => {
                            setOpen(false);
                            onChanged();
                            location.hash = href.session(id);
                        }}
                    />
                </Panel>
            )}
        </>
    );
};

const AddSoloForm = ({ onAdded }: { onAdded: (id: string) => void }) => {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ReadonlyArray<FilmCandidate> | null>(
        null,
    );
    const [searching, setSearching] = useState(false);
    const [picked, setPicked] = useState<FilmCandidate | null>(null);
    const [date, setDate] = useState(today);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    // The panel opens to type a title: focus the field (a ref rather than
    // autoFocus, which screen readers handle badly).
    const searchRef = useRef<HTMLInputElement>(null);
    useEffect(() => searchRef.current?.focus(), []);

    const search = () => {
        if (!query.trim()) return;
        setSearching(true);
        setError(null);
        searchFilms(query.trim(), null)
            .then(setResults)
            .catch((e: Error) => setError(e.message))
            .finally(() => setSearching(false));
    };

    const submit = () => {
        if (!picked) return;
        setBusy(true);
        setError(null);
        addSolo(picked.tmdbId, date)
            .then((r) => onAdded(r.id))
            .catch((e: Error) => {
                setError(e.message);
                setBusy(false);
            });
    };

    if (creating) {
        return (
            <CustomFilmForm
                initialTitle={query.trim()}
                onSaved={(id, title) => {
                    setCreating(false);
                    setPicked({
                        tmdbId: id,
                        title,
                        originalTitle: title,
                        year: null,
                        posterUrl: null,
                    });
                }}
                onCancel={() => setCreating(false)}
            />
        );
    }

    if (picked) {
        return (
            <div className="add-solo">
                <div className="add-solo__film">
                    {picked.posterUrl ? (
                        <img
                            src={picked.posterUrl.replace("/w500/", "/w185/")}
                            alt=""
                        />
                    ) : (
                        <span className="tile__fallback">{picked.title}</span>
                    )}
                    <div>
                        <div className="picker__label">
                            {picked.title}{" "}
                            <span className="mono muted">
                                {picked.year ?? "—"}
                            </span>
                        </div>
                        <label className="add-solo__date">
                            <span className="mono muted">Vu le</span>
                            <input
                                type="date"
                                className="search"
                                value={date}
                                max={today()}
                                onChange={(e) => setDate(e.target.value)}
                            />
                        </label>
                        <p
                            className="mono muted"
                            style={{ margin: "10px 0 0" }}
                        >
                            Il rejoindra tes solos, visibles par toi seul·e.
                        </p>
                    </div>
                </div>
                <div className="share__buttons">
                    <button
                        type="button"
                        className="action action--primary"
                        disabled={busy || !date}
                        onClick={submit}
                    >
                        {busy ? "…" : "Ajouter"}
                    </button>
                    <button
                        type="button"
                        className="action"
                        disabled={busy}
                        onClick={() => setPicked(null)}
                    >
                        Changer de flim
                    </button>
                </div>
                {error && <p className="share__error mono">{error}</p>}
            </div>
        );
    }

    return (
        <>
            <form
                className="panel__search"
                onSubmit={(e) => {
                    e.preventDefault();
                    search();
                }}
            >
                <input
                    ref={searchRef}
                    className="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Titre du flim…"
                    aria-label="Titre du flim"
                />
                <button
                    type="submit"
                    className="action"
                    disabled={searching || !query.trim()}
                >
                    Chercher
                </button>
            </form>
            {error && <p className="share__error mono">{error}</p>}
            {searching && <div className="loader" />}
            {results !== null && !searching && results.length === 0 && (
                <p className="mono muted">
                    Aucun résultat : essaie le titre original.
                </p>
            )}
            {results !== null && !searching && results.length > 0 && (
                <div className="picker">
                    {results.map((c) => (
                        <button
                            type="button"
                            key={c.tmdbId}
                            className="picker__item"
                            onClick={() => setPicked(c)}
                        >
                            {c.posterUrl ? (
                                <img
                                    src={c.posterUrl.replace(
                                        "/w500/",
                                        "/w185/",
                                    )}
                                    alt=""
                                    loading="lazy"
                                />
                            ) : (
                                <span className="tile__fallback">
                                    {c.title}
                                </span>
                            )}
                            <span className="picker__label">
                                {c.title}
                                <span className="mono muted">
                                    {" "}
                                    {c.year ?? "—"}
                                </span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
            {results !== null && !searching && (
                <button
                    type="button"
                    className="custom-film-offer"
                    onClick={() => setCreating(true)}
                >
                    Pas trouvé ? Créer une fiche
                </button>
            )}
        </>
    );
};
