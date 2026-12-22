import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
    type ApiRequest,
    type ApiRequestCandidate,
    type ApiRequests,
    applyMux,
    cancelRequest,
    discardMux,
    type Loadable,
    makeRequest,
    requestableSeasons,
    restoreMux,
    searchRequestable,
    startMux,
    useRequests,
} from "../api";
import {
    Avatar,
    Failure,
    Loading,
    RequestTabs,
    Segmented,
} from "../components/ui";
import { formatDate, plural } from "../format";
import { programme } from "../programme";
import { useDismissed, usePush } from "../push";
import { useStickyState } from "../sticky";

// Two tabs (docs/features/website.md): asking for a flim or a series'
// season, like /req on Discord, and following one's requests -- an admin
// sees everyone's.
const TABS = [
    ["demander", "Demander"],
    ["en-cours", "En cours"],
] as const;
type Tab = (typeof TABS)[number][0];

const FILTERS = [
    ["toutes", "Toutes"],
    ["attente", "En attente"],
    ["avenir", "À venir"],
    ["dispo", "Disponibles"],
] as const;
type Filter = (typeof FILTERS)[number][0];

const LANGUES = [
    ["standard", "Standard"],
    ["french", "Français"],
] as const;
type Langue = (typeof LANGUES)[number][0];

// The bot's replies in **bold**, as the site shows them.
const Bold = ({ text }: { text: string }) => (
    <>
        {text.split("**").map((part, i) =>
            i % 2 === 1 ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence
                <strong key={i}>{part}</strong>
            ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence
                <Fragment key={i}>{part}</Fragment>
            ),
        )}
    </>
);

const season = (n: number) => `S${String(n).padStart(2, "0")}`;

// ---- Demander --------------------------------------------------------------

// One result: a flim is asked for in one click; a series first lists its
// seasons (Sonarr's), then each one is a click.
const Candidate = ({
    c,
    profile,
    onRequested,
}: {
    c: ApiRequestCandidate;
    profile: "french" | null;
    onRequested: () => void;
}) => {
    const [seasons, setSeasons] = useState<number[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const ask = (seasonNumber: number | null) => {
        setBusy(true);
        setError(null);
        makeRequest(
            seasonNumber === null
                ? { kind: "movie", tmdbId: c.tmdbId, profile }
                : { kind: "series", tmdbId: c.tmdbId, seasonNumber, profile },
        )
            .then((r) => {
                setMessage(r.message);
                onRequested();
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    const listSeasons = () => {
        setBusy(true);
        setError(null);
        requestableSeasons(c.tmdbId)
            .then((r) => {
                setSeasons(r.seasons);
                if (r.seasons.length === 0) {
                    setError(
                        "Sonarr ne trouve aucune saison pour cette série.",
                    );
                }
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <li className="add-show__result">
            <div className="req__poster req__poster--small">
                {c.posterUrl && (
                    <img
                        src={c.posterUrl.replace("/w500/", "/w185/")}
                        alt=""
                        loading="lazy"
                    />
                )}
            </div>
            <div>
                <span className="add-show__title">
                    {c.title}
                    {c.originalTitle !== c.title && (
                        <span className="mono muted req__original">
                            {" "}
                            {c.originalTitle}
                        </span>
                    )}
                </span>
                <span className="mono muted">
                    {c.flag} {c.kind === "movie" ? "Flim" : "Série"} ·{" "}
                    {c.year ?? "—"}
                </span>
                {message ? (
                    <p className="mono req__done" role="status">
                        <Bold text={message} />
                    </p>
                ) : c.kind === "movie" ? (
                    <button
                        type="button"
                        className="action action--primary"
                        disabled={busy}
                        onClick={() => ask(null)}
                    >
                        {busy ? "…" : "Demander"}
                    </button>
                ) : seasons === null ? (
                    <button
                        type="button"
                        className="action"
                        disabled={busy}
                        onClick={listSeasons}
                    >
                        {busy ? "…" : "Choisir une saison"}
                    </button>
                ) : (
                    <div className="share__buttons req__seasons">
                        {seasons.map((n) => (
                            <button
                                key={n}
                                type="button"
                                className="action"
                                disabled={busy}
                                onClick={() => ask(n)}
                                title={
                                    n === 0 ? "Épisodes spéciaux" : undefined
                                }
                            >
                                {n === 0 ? "Spéciaux" : season(n)}
                            </button>
                        ))}
                    </div>
                )}
                {error && (
                    <p className="share__error mono" role="alert">
                        {error}
                    </p>
                )}
            </div>
        </li>
    );
};

const Ask = ({
    onRequested,
    data,
    onViewAll,
}: {
    onRequested: () => void;
    data: ApiRequests | null;
    onViewAll: () => void;
}) => {
    const [query, setQuery] = useState("");
    const [langue, setLangue] = useStickyState<Langue>(
        "requests.langue",
        "standard",
    );
    const [results, setResults] = useState<ApiRequestCandidate[]>([]);
    const [searching, setSearching] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const searchRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!programme || window.matchMedia("(pointer: fine)").matches)
            searchRef.current?.focus();
    }, []);

    useEffect(() => {
        const q = query.trim();
        setError(null);
        if (q.length < 2) {
            setResults([]);
            setSearching(false);
            return;
        }
        let alive = true;
        setSearching(true);
        const timer = setTimeout(() => {
            searchRequestable(q)
                .then((found) => alive && setResults(found))
                .catch((e: Error) => alive && setError(e.message))
                .finally(() => alive && setSearching(false));
        }, 300);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [query]);

    return (
        <div className="add-show req-ask">
            <div className="controls mono">
                <input
                    ref={searchRef}
                    className="search"
                    placeholder="Un flim ou une série…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Chercher un flim ou une série à demander"
                />
                <Segmented
                    label="Langue"
                    options={LANGUES}
                    value={langue}
                    onChange={setLangue}
                />
            </div>
            <p className="mono muted req-ask__hint">
                {langue === "french"
                    ? "Version française, en 1080p ou moins."
                    : "En 1080p, en VO. Ajoute l'année pour préciser : « It 1990 »."}
            </p>
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
            {programme && !query.trim() && data && data.requests.length > 0 && (
                <RecentRequests data={data} onViewAll={onViewAll} />
            )}
            {!searching &&
                query.trim().length >= 2 &&
                results.length === 0 &&
                !error && <p className="mono muted">Rien sur TMDB.</p>}
            {results.length > 0 && (
                <ul className="add-show__results">
                    {results.map((c) => (
                        <Candidate
                            // a new language is a fresh start for each line
                            key={`${c.kind}-${c.tmdbId}-${langue}`}
                            c={c}
                            profile={langue === "french" ? "french" : null}
                            onRequested={onRequested}
                        />
                    ))}
                </ul>
            )}
        </div>
    );
};

// ---- En cours --------------------------------------------------------------

const MUX_LABELS = {
    downloading: "VF en téléchargement",
    preparing: "VF en préparation",
    ready: "VF prête, à valider",
    refused: "VF refusée",
    failed: "VF : échec",
    applying: "Remplacement du fichier en cours",
    applied: "VF ajoutée",
    purged: "VF ajoutée",
    restoring: "Retour à l'original en cours",
    "edit-review": "VF d'un autre montage, à caler",
} as const;

// A season nobody could have yet says so, with the day it starts when Sonarr
// knows it: "Pas trouvé" would read as a failure to find it.
const airingLabel = (airs: string | null) => {
    if (airs === null) return "Pas encore sorti";
    const day = new Date(airs);
    return Number.isNaN(day.getTime())
        ? "Pas encore sorti"
        : `Sort le ${day.toLocaleDateString("fr-FR", {
              day: "numeric",
              month: "long",
              year: "numeric",
          })}`;
};

const StatusLabel = ({ r }: { r: ApiRequest }) => {
    const s = r.status;
    const [tone, text] =
        s.state === "available"
            ? ["good", "Disponible"]
            : s.state === "downloading"
              ? ["warn", `Téléchargement ${s.percent} %`]
              : s.state === "partial"
                ? ["warn", `${s.have}/${s.of} épisodes`]
                : s.state === "searching"
                  ? ["warn", "Recherche en cours"]
                  : s.state === "kept"
                    ? ["warn", s.vf ? MUX_LABELS[s.vf] : "VF demandée"]
                    : s.state === "unaired"
                      ? ["soon", airingLabel(s.airs)]
                      : ["bad", "Pas trouvé"];
    return (
        <>
            <span className={`status mono status--${tone}`}>{text}</span>
            {s.state === "downloading" && (
                <div className="req__bar" aria-hidden>
                    <i style={{ width: `${s.percent}%` }} />
                </div>
            )}
            {s.state === "partial" && (
                <div className="req__bar" aria-hidden>
                    <i style={{ width: `${(s.have / s.of) * 100}%` }} />
                </div>
            )}
        </>
    );
};

const keyOf = (r: ApiRequest) =>
    `${r.kind}-${r.tmdbId}-${r.seasonNumber}-${r.requesterId}-${r.requestedAt}`;

const RecentRequests = ({
    data,
    onViewAll,
}: {
    data: ApiRequests;
    onViewAll: () => void;
}) => {
    const recent = [...data.requests]
        .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
        .slice(0, 5);
    return (
        <section className="recent-requests">
            <header>
                <h2>Dernières demandes</h2>
                <button
                    type="button"
                    className="link-button"
                    onClick={onViewAll}
                >
                    Voir tout →
                </button>
            </header>
            <ul>
                {recent.map((r) => (
                    <li key={keyOf(r)}>
                        {r.posterUrl ? (
                            <img
                                alt=""
                                loading="lazy"
                                src={r.posterUrl.replace("/w500/", "/w92/")}
                            />
                        ) : (
                            <span />
                        )}
                        <div>
                            <strong>
                                {r.title}
                                {r.seasonNumber !== null &&
                                    ` · ${season(r.seasonNumber)}`}
                            </strong>
                            <small>
                                {data.everyone &&
                                    data.people[r.requesterId] &&
                                    `${data.people[r.requesterId]?.name} · `}
                                {formatDate(r.requestedAt)}
                            </small>
                        </div>
                        <div>
                            <StatusLabel r={r} />
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
};

// A film's job goes by its TMDB id, a season's by the series and its number.
const muxKey = (r: ApiRequest) =>
    r.kind === "movie" ? String(r.tmdbId) : `s${r.tvdbId}-${r.seasonNumber}`;

// A film kept without French, for an admin: where its French audio stands,
// or the button to go and get it. A refused one can be tried again.
const MuxControl = ({
    r,
    mux,
    onChanged,
}: {
    r: ApiRequest;
    mux: NonNullable<ApiRequests["mux"]>;
    onChanged: () => void;
}) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const job = mux.jobs.find((j) => j.key === muxKey(r));
    const retry = !job || job.state === "refused" || job.state === "failed";
    const act = (action: (key: string) => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        action(muxKey(r))
            .then(onChanged)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    const restore = () => {
        if (
            window.confirm(
                `Remettre l'original de « ${r.title} » ? La VF sera retirée.`,
            )
        ) {
            act(restoreMux);
        }
    };
    const replace = () => {
        if (
            window.confirm(
                `Remplacer le fichier de « ${r.title} » ? L'original est gardé 7 jours.`,
            )
        ) {
            act(applyMux);
        }
    };
    return (
        <div className="req__mux">
            {job && (
                <p className="mono muted">
                    {MUX_LABELS[job.state]}
                    {job.note ? ` : ${job.note}` : ""}
                </p>
            )}
            {retry && mux.available && (job || !mux.automatic) && (
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() => act(startMux)}
                >
                    {busy
                        ? "Recherche d'une VF…"
                        : job
                          ? "Réessayer"
                          : "Préparer la VF"}
                </button>
            )}
            {job?.state === "ready" && (
                <button
                    type="button"
                    className="action action--primary"
                    disabled={busy}
                    onClick={replace}
                >
                    {busy ? "…" : "Remplacer le fichier"}
                </button>
            )}
            {job?.state === "ready" && (
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() => act(discardMux)}
                >
                    Écarter
                </button>
            )}
            {job?.state === "applied" && (
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={restore}
                >
                    Restaurer l'original
                </button>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
};

const Pending = ({
    filter,
    setFilter,
    data,
    onChanged,
}: {
    data: ApiRequests;
    filter: Filter;
    setFilter: (filter: Filter) => void;
    onChanged: () => void;
}) => {
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const unaired = (r: ApiRequest) => r.status.state === "unaired";
    const visible = data.requests.filter((r) =>
        filter === "toutes"
            ? true
            : filter === "dispo"
              ? r.available
              : filter === "avenir"
                ? unaired(r)
                : !r.available && !unaired(r),
    );

    const cancel = (r: ApiRequest) => {
        if (!window.confirm(`Annuler la demande de « ${r.title} » ?`)) return;
        setBusy(keyOf(r));
        setError(null);
        cancelRequest(r)
            .then(onChanged)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(null));
    };

    return (
        <>
            <div className="controls mono">
                <Segmented
                    label="Statut"
                    options={FILTERS}
                    value={filter}
                    onChange={setFilter}
                />
                <span className="muted">
                    {plural(visible.length, "demande", "demandes")}
                    {data.everyone ? " · tout le monde" : ""}
                </span>
            </div>
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}

            {visible.length === 0 && (
                <p className="state__title" style={{ marginTop: 80 }}>
                    {data.everyone ? "File vide." : "Aucune demande à toi."}
                </p>
            )}

            <div className="req-grid">
                {visible.map((r) => {
                    const person = data.people[r.requesterId];
                    return (
                        <article className="req" key={keyOf(r)}>
                            <div className="req__poster">
                                {r.posterUrl && (
                                    <img
                                        src={r.posterUrl.replace(
                                            "/w500/",
                                            "/w185/",
                                        )}
                                        alt=""
                                        loading="lazy"
                                    />
                                )}
                            </div>
                            <div>
                                <StatusLabel r={r} />
                                <h3 className="req__title">
                                    {r.title}
                                    {r.seasonNumber !== null && (
                                        <span className="mono muted">
                                            {" "}
                                            {season(r.seasonNumber)}
                                        </span>
                                    )}
                                </h3>
                                {data.everyone && (
                                    <div className="mono muted req__who">
                                        <Avatar person={person} />
                                        {person?.name ?? r.requesterId}
                                    </div>
                                )}
                                <div className="mono muted req__meta">
                                    {r.kind === "movie" ? "Flim" : "Série"} ·{" "}
                                    {r.year ?? "—"} ·{" "}
                                    {formatDate(r.requestedAt)}
                                </div>
                                {data.mux &&
                                    (r.status.state === "kept" ||
                                        data.mux.jobs.some(
                                            (j) =>
                                                j.key === muxKey(r) &&
                                                j.state === "applied",
                                        )) && (
                                        <MuxControl
                                            r={r}
                                            mux={data.mux}
                                            onChanged={onChanged}
                                        />
                                    )}
                                {!r.available && (
                                    <button
                                        type="button"
                                        className="action req__cancel"
                                        disabled={busy === keyOf(r)}
                                        onClick={() => cancel(r)}
                                    >
                                        Annuler
                                    </button>
                                )}
                            </div>
                        </article>
                    );
                })}
            </div>
        </>
    );
};

// ---- Notifications ---------------------------------------------------------

// Being told on this device when a demande is ready (src/webPush.ts). The
// first time, an offer; "Plus tard" or a no in the browser's own prompt
// leaves a small bell to ask again. A browser that blocked them won't
// show its prompt again by itself, so the bell then says where to unblock.
const PushPrompt = () => {
    const { state, error, busy, enable, disable } = usePush();
    const [dismissed, setDismissed] = useDismissed();
    const [helpOpen, setHelpOpen] = useState(false);

    if (state === "loading" || state === "unsupported") return null;

    if (state === "ios-install") {
        return dismissed ? null : (
            <div className="push push--quiet mono">
                <span className="muted">
                    Sur iPhone, les notifications ne marchent que depuis l'app :
                    Partager → « Sur l'écran d'accueil », puis ouvre Limblight
                    depuis là.
                </span>
                <button
                    type="button"
                    className="push__link"
                    onClick={() => setDismissed(true)}
                >
                    OK
                </button>
            </div>
        );
    }

    if (state === "on") {
        return (
            <div className="push push--quiet mono">
                <span className="muted">
                    🔔 Notifications activées sur cet appareil
                </span>
                <button
                    type="button"
                    className="push__link"
                    disabled={busy}
                    onClick={disable}
                >
                    Couper
                </button>
                {error && <span className="share__error">{error}</span>}
            </div>
        );
    }

    if (state === "denied") {
        return (
            <div className="push push--quiet mono">
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() => {
                        // Some browsers do ask again; most answer "denied"
                        // straight away, and then the way out is theirs.
                        enable();
                        setHelpOpen(true);
                    }}
                >
                    🔔 Me prévenir quand c'est prêt
                </button>
                {helpOpen && (
                    <p className="push__help" role="status">
                        Ton navigateur a bloqué les notifications de Limblight.
                        Pour les réactiver : touche le cadenas (ou ⓘ) à gauche
                        de l'adresse → Notifications → Autoriser, puis recharge
                        la page. Depuis l'app installée : appui long sur son
                        icône → Infos sur l'appli → Notifications.
                    </p>
                )}
            </div>
        );
    }

    // "off"
    if (dismissed) {
        return (
            <div className="push push--quiet mono">
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={enable}
                >
                    🔔 Me prévenir quand c'est prêt
                </button>
                {error && <span className="share__error">{error}</span>}
            </div>
        );
    }
    return (
        <div className="push">
            <div>
                <p className="push__title">
                    🔔 Être prévenu quand une demande est prête ?
                </p>
                <p className="push__text mono muted">
                    Une notification sur cet appareil dès que c'est sur Plex.
                </p>
                {error && <p className="share__error mono">{error}</p>}
            </div>
            <div className="share__buttons">
                <button
                    type="button"
                    className="action action--primary"
                    disabled={busy}
                    onClick={enable}
                >
                    Activer
                </button>
                <button
                    type="button"
                    className="action"
                    onClick={() => setDismissed(true)}
                >
                    Plus tard
                </button>
            </div>
        </div>
    );
};

// While something is being searched for or downloaded, "En cours" asks
// again this often -- only on that tab, only while the page is visible,
// and never before the last answer came back. A failed look keeps the
// list on screen and tries again a bit later.
const POLL_MS = 5000;
const RETRY_MS = 15000;
// (a season partly in with nothing downloading can stay so for weeks)
const MOVING: ReadonlyArray<ApiRequest["status"]["state"]> = [
    "downloading",
    "searching",
];

const usePageVisible = () => {
    const [visible, setVisible] = useState(
        () => document.visibilityState === "visible",
    );
    useEffect(() => {
        const update = () => setVisible(document.visibilityState === "visible");
        document.addEventListener("visibilitychange", update);
        return () => document.removeEventListener("visibilitychange", update);
    }, []);
    return visible;
};

export const Requests = ({
    requests,
    onChanged,
    admin = false,
}: {
    requests: Loadable<ApiRequests>;
    onChanged: () => void;
    // Encodages shares the tab, for admins
    admin?: boolean;
}) => {
    const [filter, setFilter] = useStickyState<Filter>(
        "requests.filter",
        "toutes",
    );
    const [tab, setTab] = useStickyState<Tab>("requests.tab", "demander");
    const pageVisible = usePageVisible();
    // The last list that came back, kept through a failed refresh.
    const lastGood = useRef<ApiRequests | null>(null);
    if (requests.state === "ready") lastGood.current = requests.data;
    const data = lastGood.current;
    const waiting = data
        ? data.requests.filter(
              (r) => !r.available && r.status.state !== "unaired",
          ).length
        : null;

    const live =
        data?.requests.some(
            (r) =>
                MOVING.includes(r.status.state) ||
                (r.status.state === "kept" && r.status.vf !== undefined),
        ) ?? false;
    const settled = requests.state === "ready" && !requests.refreshing;
    const failed = requests.state === "error" && data !== null;
    // biome-ignore lint/correctness/useExhaustiveDependencies: each new answer (requests) schedules the next look
    useEffect(() => {
        if (tab !== "en-cours" || !pageVisible) return;
        if (!failed && !(settled && live)) return;
        const timer = setTimeout(onChanged, failed ? RETRY_MS : POLL_MS);
        return () => clearTimeout(timer);
    }, [tab, pageVisible, failed, settled, live, requests, onChanged]);

    return (
        <main className="page">
            {admin && <RequestTabs current="requests" />}
            <section className="hero">
                <h1 className="hero__word">
                    Demandes
                    {waiting !== null && (
                        <span className="hero__count">
                            [{waiting} en attente]
                        </span>
                    )}
                </h1>
            </section>

            <PushPrompt />

            <div className="controls mono">
                <Segmented
                    label="Onglet"
                    options={TABS.map(([v, text]) =>
                        v === "en-cours" && waiting
                            ? ([v, `${text} (${waiting})`] as const)
                            : ([v, text] as const),
                    )}
                    value={tab}
                    onChange={setTab}
                />
                {tab === "en-cours" && live && pageVisible && failed && (
                    <span className="muted">
                        Connexion perdue, nouvel essai…
                    </span>
                )}
            </div>

            {tab === "demander" ? (
                <Ask
                    data={data}
                    onRequested={onChanged}
                    onViewAll={() => {
                        setFilter("toutes");
                        setTab("en-cours");
                    }}
                />
            ) : data !== null ? (
                <Pending
                    filter={filter}
                    setFilter={setFilter}
                    data={data}
                    onChanged={onChanged}
                />
            ) : requests.state === "error" ? (
                <Failure message={requests.message} />
            ) : (
                <Loading label="Demandes" />
            )}
        </main>
    );
};

// The page with its data: what the archive's Demandes and the Plex hub
// both mount.
export const RequestsPage = ({ admin = false }: { admin?: boolean }) => {
    const [version, setVersion] = useState(0);
    const requests = useRequests(version);
    const refetch = useCallback(() => setVersion((v) => v + 1), []);
    return <Requests requests={requests} onChanged={refetch} admin={admin} />;
};
