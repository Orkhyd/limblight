import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type ApiTmdbPerson, saveProfile, searchPeople } from "../api";
import { Panel } from "./FilmFixer";

// A profile's altar (docs/features/profiles.md): one TMDB person --
// actor, director... -- framed, with hearts forever rising around them.
// A click adds a burst of them. Only transform and opacity animate, each
// heart on its own layer.

// What they do, in French, agreeing with TMDB's gender when it has one.
export const departmentFr = (p: ApiTmdbPerson): string => {
    const g = p.gender === 1 ? "f" : p.gender === 2 ? "m" : "n";
    const by = (m: string, f: string, n: string) =>
        g === "m" ? m : g === "f" ? f : n;
    switch (p.department) {
        case "Acting":
            return by("Acteur", "Actrice", "Interprète");
        case "Directing":
            return by("Réalisateur", "Réalisatrice", "Réalisation");
        case "Writing":
            return "Scénariste";
        case "Production":
            return by("Producteur", "Productrice", "Production");
        case "Sound":
            return "Musique";
        case "Camera":
            return "Image";
        case "Editing":
            return "Montage";
        default:
            return "Idole";
    }
};

const HEART_PATH =
    "M12 21s-7.5-4.6-10-9.3C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.2 4.4 2.5h3.2C14.4 5.7 15.8 4.5 18 4.5c3.8 0 5.6 3.9 4 7.2C19.5 16.4 12 21 12 21z";

const Heart = ({ style }: { style: CSSProperties }) => (
    <svg
        className="altar__heart"
        viewBox="0 0 24 24"
        style={style}
        aria-hidden="true"
    >
        <path d={HEART_PATH} />
    </svg>
);

// The always-rising hearts: each its own size, path, pace and start, from
// its index (stable, so nothing jumps on a re-render).
const AMBIENT = Array.from({ length: 14 }, (_, i) => ({
    "--x": `${((i * 37) % 100) - 50}%`,
    "--drift": `${((i * 53) % 60) - 30}px`,
    "--size": `${18 + ((i * 7) % 4) * 7}px`,
    "--time": `${4.2 + ((i * 11) % 7) * 0.45}s`,
    "--delay": `${-((i * 613) % 5000)}ms`,
    "--turn": `${((i * 29) % 40) - 20}deg`,
})) as ReadonlyArray<CSSProperties>;

// A click's hearts. Each flies on a curve, not a line: sideways and
// upwards are two separate animations with different easings (the
// sideways one fast then settling, the upward one rising then sagging a
// little, like thrown), so together they trace an arc. Directions, reach
// and pace vary per heart and per click.
const BURST = 12;
const burstStyle = (seed: number, i: number): CSSProperties => {
    const r = (k: number) => {
        const x =
            Math.sin(seed * 0.001 + i * 12.9898 + k * 78.233) * 43758.5453;
        return x - Math.floor(x);
    };
    const side = (i % 2 ? 1 : -1) * (30 + r(1) * 150);
    return {
        "--dx": `${side}px`,
        "--rise": `${-(90 + r(2) * 170)}px`,
        "--sag": `${20 + r(3) * 50}px`,
        "--size": `${22 + r(4) * 22}px`,
        "--spin": `${(r(5) - 0.5) * 90}deg`,
        "--time": `${1.1 + r(6) * 0.8}s`,
        "--delay": `${r(7) * 120}ms`,
    } as CSSProperties;
};

export const Altar = ({
    idol,
    isMe,
    onSaved,
}: {
    idol: ApiTmdbPerson | null;
    isMe: boolean;
    onSaved: () => void;
}) => {
    const [bursts, setBursts] = useState<ReadonlyArray<number>>([]);
    const [picking, setPicking] = useState(false);
    if (!idol && !isMe) return null;

    const burst = () => {
        const id = Date.now();
        setBursts((b) => [...b.slice(-3), id]);
        setTimeout(() => setBursts((b) => b.filter((x) => x !== id)), 1800);
    };

    return (
        <aside className={idol ? "altar" : "altar altar--empty"}>
            {idol ? (
                <>
                    <div className="altar__hearts" aria-hidden>
                        {AMBIENT.map((style, i) => (
                            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set
                            <Heart key={i} style={style} />
                        ))}
                        {bursts.flatMap((id) =>
                            Array.from({ length: BURST }, (_, i) => (
                                <span
                                    // biome-ignore lint/suspicious/noArrayIndexKey: a burst's fixed set
                                    key={`${id}-${i}`}
                                    className="altar__burst"
                                    style={burstStyle(id, i)}
                                >
                                    <span className="altar__burst-y">
                                        <svg
                                            viewBox="0 0 24 24"
                                            aria-hidden="true"
                                        >
                                            <path d={HEART_PATH} />
                                        </svg>
                                    </span>
                                </span>
                            )),
                        )}
                    </div>
                    <button
                        type="button"
                        className="altar__frame"
                        onClick={burst}
                        title={`Vénérer ${idol.name}`}
                    >
                        {idol.photoUrl ? (
                            <img
                                src={idol.photoUrl.replace("/w500/", "/w342/")}
                                alt={idol.name}
                            />
                        ) : (
                            <span className="altar__initials">
                                {idol.name
                                    .split(/\s+/)
                                    .map((w) => w[0])
                                    .join("")
                                    .slice(0, 3)}
                            </span>
                        )}
                    </button>
                    <div className="altar__plate">
                        <span className="mono muted">{departmentFr(idol)}</span>
                        <span className="altar__name">{idol.name}</span>
                        {idol.knownFor.length > 0 && (
                            <span className="altar__known">
                                {idol.knownFor.join(" · ")}
                            </span>
                        )}
                    </div>
                </>
            ) : (
                <div className="altar__frame altar__frame--empty">
                    <span className="mono muted">Ton autel est vide</span>
                </div>
            )}
            {isMe && (
                <button
                    type="button"
                    className="link-button mono altar__change"
                    onClick={() => setPicking(true)}
                >
                    {idol ? "Changer d'idole" : "Choisir une idole"}
                </button>
            )}
            {picking && (
                <IdolPicker
                    current={idol}
                    onClose={() => setPicking(false)}
                    onSaved={() => {
                        setPicking(false);
                        onSaved();
                    }}
                />
            )}
        </aside>
    );
};

// Search TMDB's people; a click puts them on the altar.
const IdolPicker = ({
    current,
    onClose,
    onSaved,
}: {
    current: ApiTmdbPerson | null;
    onClose: () => void;
    onSaved: () => void;
}) => {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ReadonlyArray<ApiTmdbPerson>>([]);
    const [error, setError] = useState<string | null>(null);
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => ref.current?.focus(), []);
    useEffect(() => {
        const q = query.trim();
        if (q.length < 2) {
            setResults([]);
            return;
        }
        let alive = true;
        const timer = setTimeout(() => {
            searchPeople(q)
                .then((found) => alive && setResults(found))
                .catch((e: Error) => alive && setError(e.message));
        }, 300);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [query]);
    const save = (idol: number | null) =>
        saveProfile({ idol })
            .then(onSaved)
            .catch((e: Error) => setError(e.message));
    return (
        <Panel title="Ton idole" onClose={onClose}>
            <input
                ref={ref}
                className="search"
                placeholder="Un acteur, une réalisatrice…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Chercher une personne"
            />
            <ul className="idol-results">
                {results.map((p) => (
                    <li key={p.id}>
                        <button
                            type="button"
                            className="idol-pick"
                            aria-pressed={current?.id === p.id}
                            onClick={() => save(p.id)}
                        >
                            <span className="idol-pick__photo">
                                {p.photoUrl && (
                                    <img
                                        src={p.photoUrl.replace(
                                            "/w500/",
                                            "/w92/",
                                        )}
                                        alt=""
                                        loading="lazy"
                                    />
                                )}
                            </span>
                            <span className="idol-pick__text">
                                <span className="idol-pick__name">
                                    {p.name}
                                </span>
                                <span className="mono muted">
                                    {departmentFr(p)}
                                    {p.knownFor.length > 0
                                        ? ` · ${p.knownFor.join(", ")}`
                                        : ""}
                                </span>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
            {current && (
                <button
                    type="button"
                    className="link-button mono"
                    onClick={() => save(null)}
                >
                    Vider l'autel
                </button>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </Panel>
    );
};
