import { useEffect, useState } from "react";
import {
    type ApiFilmCredit,
    type ApiFilmCredits,
    fetchLinkedImage,
    filmCredits,
    filmStills,
    plexFrames,
} from "../api";
import { Panel } from "./FilmFixer";
import { PosterCropper } from "./PosterCropper";

// A face for one's favourite character (docs/features/post-movie-
// appreciation.md): someone of the film's cast or crew, or an image of
// one's own -- a still from the film, a file, or a link the server
// fetches -- framed as a poster (PosterCropper) and scaled down here
// before it's sent.

export type CharacterChoice =
    | { readonly kind: "person"; readonly credit: ApiFilmCredit }
    | { readonly kind: "image"; readonly dataUrl: string };

export const creditPhoto = (path: string | null, width = 185) =>
    path ? `https://image.tmdb.org/t/p/w${width}${path}` : null;

// One frame from Plex: made by the server when first asked for (a few
// seconds), a shimmer until then; gone if it couldn't be made.
const PlexFrame = ({
    url,
    seconds,
    disabled,
    onPick,
}: {
    url: string;
    seconds: number;
    disabled: boolean;
    onPick: () => void;
}) => {
    const [state, setState] = useState<"loading" | "ready" | "failed">(
        "loading",
    );
    if (state === "failed") return null;
    const at = `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    return (
        <button
            type="button"
            className="cast-pick__item"
            disabled={disabled || state !== "ready"}
            onClick={onPick}
            title={at}
        >
            <span
                className={
                    state === "loading"
                        ? "cast-pick__photo is-loading"
                        : "cast-pick__photo"
                }
            >
                <img
                    src={url}
                    alt=""
                    onLoad={() => setState("ready")}
                    onError={() => setState("failed")}
                />
            </span>
            <span className="cast-pick__name mono muted">{at}</span>
        </button>
    );
};

const fold = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();

export const CharacterPicker = ({
    tmdbId,
    onPick,
    onClose,
}: {
    tmdbId: number;
    onPick: (choice: CharacterChoice) => void;
    onClose: () => void;
}) => {
    const [credits, setCredits] = useState<ApiFilmCredits | null>(null);
    const [stills, setStills] = useState<ReadonlyArray<string>>([]);
    // Frames from our own copy on Plex (draw 0: spread over the film).
    const [draw, setDraw] = useState(0);
    const [frames, setFrames] = useState<
        ReadonlyArray<{ readonly t: number; readonly url: string }>
    >([]);
    // An image being framed (an object URL), before it's picked.
    const [cropping, setCropping] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const [link, setLink] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        filmCredits(tmdbId)
            .then(setCredits)
            .catch((e: Error) => setError(e.message));
        filmStills(tmdbId)
            .then(setStills)
            .catch(() => setStills([]));
    }, [tmdbId]);
    useEffect(() => {
        plexFrames(tmdbId, draw)
            .then((r) => setFrames(r.frames))
            .catch(() => setFrames([]));
    }, [tmdbId, draw]);

    const matches = (c: ApiFilmCredit) =>
        query.trim() === "" ||
        fold(`${c.name} ${c.role ?? ""}`).includes(fold(query.trim()));
    // A custom flim has no casting to search: its Plex frames and one's
    // own images only.
    const custom = tmdbId < 0;
    const cast = credits?.cast.filter(matches) ?? [];
    const crew = credits?.crew.filter(matches) ?? [];

    // Any image -- a still, a file, a link -- is framed as a poster first.
    const takeImage = (blob: Promise<Blob>) => {
        setBusy(true);
        setError(null);
        blob.then(
            (b) =>
                new Promise<string>((resolve, reject) => {
                    if (!b.type.startsWith("image/"))
                        throw new Error("Ce fichier n'est pas une image.");
                    // a data URL, not an object URL: nothing to revoke,
                    // so nothing can be revoked while it's still in use
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result));
                    reader.onerror = () =>
                        reject(new Error("Cette image ne s'ouvre pas."));
                    reader.readAsDataURL(b);
                }),
        )
            .then(setCropping)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    const grid = (list: ReadonlyArray<ApiFilmCredit>) => (
        <ul className="cast-pick">
            {list.map((c) => (
                <li key={`${c.personId}-${c.role}`}>
                    <button
                        type="button"
                        className="cast-pick__item"
                        onClick={() => onPick({ kind: "person", credit: c })}
                    >
                        <span className="cast-pick__photo">
                            {c.photoPath ? (
                                <img
                                    src={creditPhoto(c.photoPath) ?? ""}
                                    alt=""
                                    loading="lazy"
                                />
                            ) : (
                                <span>{c.name.slice(0, 1)}</span>
                            )}
                        </span>
                        <span className="cast-pick__role">{c.role ?? "—"}</span>
                        <span className="cast-pick__name mono muted">
                            {c.name}
                        </span>
                    </button>
                </li>
            ))}
        </ul>
    );

    return (
        <Panel
            title={cropping ? "Cadre ton personnage" : "Ton personnage préféré"}
            onClose={onClose}
        >
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
            {cropping ? (
                <PosterCropper
                    src={cropping}
                    onDone={(dataUrl) => onPick({ kind: "image", dataUrl })}
                    onCancel={() => setCropping(null)}
                    onError={() => {
                        setCropping(null);
                        setError("Cette image ne s'ouvre pas.");
                    }}
                />
            ) : (
                <>
                    {!custom && (
                        <input
                            className="search"
                            placeholder="Un personnage, un nom…"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            aria-label="Chercher dans le casting"
                        />
                    )}
                    {frames.length > 0 && (
                        <>
                            <div className="cast-pick__head cast-pick__head--row">
                                <span className="mono muted">
                                    PLEXOROULETTE™
                                </span>
                                <button
                                    type="button"
                                    className="link-button mono"
                                    onClick={() =>
                                        setDraw(
                                            1 + Math.floor(Math.random() * 1e9),
                                        )
                                    }
                                >
                                    Autres images
                                </button>
                            </div>
                            <ul className="cast-pick cast-pick--stills">
                                {frames.map((f) => (
                                    <li key={`${draw}-${f.t}`}>
                                        <PlexFrame
                                            url={f.url}
                                            seconds={f.t}
                                            disabled={busy}
                                            onPick={() =>
                                                takeImage(
                                                    fetch(f.url).then((r) => {
                                                        if (!r.ok)
                                                            throw new Error(
                                                                "Cette capture n'a pas pu être faite.",
                                                            );
                                                        return r.blob();
                                                    }),
                                                )
                                            }
                                        />
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}

                    {stills.length > 0 && (
                        <>
                            <div className="mono muted cast-pick__head">
                                Images du film (un monstre, un personnage
                                animé…)
                            </div>
                            <ul className="cast-pick cast-pick--stills">
                                {stills.map((path) => (
                                    <li key={path}>
                                        <button
                                            type="button"
                                            className="cast-pick__item"
                                            disabled={busy}
                                            onClick={() =>
                                                takeImage(
                                                    fetchLinkedImage(
                                                        `https://image.tmdb.org/t/p/w1280${path}`,
                                                    ),
                                                )
                                            }
                                        >
                                            <span className="cast-pick__photo">
                                                <img
                                                    src={`https://image.tmdb.org/t/p/w300${path}`}
                                                    alt=""
                                                    loading="lazy"
                                                />
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}

                    {credits === null && !error && <div className="loader" />}
                    {credits && cast.length > 0 && (
                        <>
                            <div className="mono muted cast-pick__head">
                                Casting
                            </div>
                            {grid(cast)}
                        </>
                    )}
                    {credits && crew.length > 0 && (
                        <>
                            <div className="mono muted cast-pick__head">
                                Équipe
                            </div>
                            {grid(crew)}
                        </>
                    )}
                    {credits && !custom && cast.length + crew.length === 0 && (
                        <p className="mono muted">Personne à ce nom.</p>
                    )}

                    <div className="mono muted cast-pick__head">
                        Ou une image à toi
                    </div>
                    <div className="cast-pick__own">
                        <label className="action">
                            Choisir un fichier
                            <input
                                type="file"
                                accept="image/*"
                                hidden
                                disabled={busy}
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) takeImage(Promise.resolve(file));
                                    e.target.value = "";
                                }}
                            />
                        </label>
                        <form
                            className="cast-pick__link"
                            onSubmit={(e) => {
                                e.preventDefault();
                                // portaled, but React still bubbles it to the avis
                                // form around the picker
                                e.stopPropagation();
                                if (link.trim())
                                    takeImage(fetchLinkedImage(link.trim()));
                            }}
                        >
                            <input
                                className="search"
                                type="url"
                                placeholder="https://… lien vers une image"
                                value={link}
                                onChange={(e) => setLink(e.target.value)}
                                aria-label="Lien vers une image"
                            />
                            <button
                                type="submit"
                                className="action"
                                disabled={busy || link.trim() === ""}
                            >
                                {busy ? "…" : "OK"}
                            </button>
                        </form>
                    </div>
                    <p className="mono muted" style={{ fontSize: 11 }}>
                        Tu la cadres au format affiche, puis elle est réduite à
                        300 px de large ; 5 Mo au plus au départ.
                    </p>
                </>
            )}
        </Panel>
    );
};
