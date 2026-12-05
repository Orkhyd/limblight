import { useEffect, useState } from "react";
import type {
    DiscEncodeFile,
    DiscEncodeView,
} from "../../../src/web/discEncodes";
import type { AudioJobView } from "../../../src/web/editViews";
import { startMux } from "../api";
import { RequestTabs } from "../components/ui";
import { resilientFetch } from "../resilient";
import { href } from "../router";
import "./Encodes.css";

const labels: Record<string, string> = {
    downloading: "Téléchargement",
    queued: "En attente du PC",
    encoding: "Encodage",
    probing: "Inventaire du disque",
    aligning: "Identification du film",
    "checking-video": "Vérification de la source",
    "encoding-feature": "Encodage du film",
    validating: "Validation du film",
    "encoding-extras": "Encodage des bonus",
    "ready-for-review": "Prêt à regarder",
    ready: "Prêt à regarder",
    done: "Terminé",
    failed: "Échec",
    refused: "Refusé",
};
const group = (job: DiscEncodeView) =>
    ["failed", "refused"].includes(job.state)
        ? "failed"
        : job.state === "done"
          ? "done"
          : job.state === "ready"
            ? "ready"
            : "active";
const filters = [
    ["all", "Tous"],
    ["active", "En cours"],
    ["ready", "À regarder"],
    ["done", "Terminés"],
    ["failed", "Échecs"],
] as const;
const date = (value: string) =>
    new Date(value).toLocaleString("fr-FR", {
        dateStyle: "medium",
        timeStyle: "short",
    });
const size = (bytes: number) =>
    (bytes / 2 ** 30).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) +
    " Gio";
const audioLabels: Record<string, string> = {
    downloading: "Téléchargement",
    preparing: "Préparation",
    ready: "Prête, à valider",
    refused: "Refusée",
    failed: "Échec",
    applying: "Remplacement",
    applied: "Ajoutée",
    restoring: "Retour à l'original",
    "edit-review": "Autre montage, à caler",
};

// A refused or failed VF searched again now, rather than in a day. A release
// refused as another edit is kept this time, to be placed here.
const RetryAudio = ({
    job,
    onChanged,
}: {
    job: AudioJobView;
    onChanged: () => void;
}) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const retry = () => {
        setBusy(true);
        setError(null);
        startMux(String(job.tmdbId))
            .then(onChanged)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    return (
        <div className="audio-job__actions">
            <button type="button" disabled={busy} onClick={retry}>
                {busy ? "Recherche d'une VF…" : "Réessayer"}
            </button>
            {error && (
                <span role="alert" className="encodes-error">
                    {error}
                </span>
            )}
        </div>
    );
};

// The French audio jobs: another edit first, since it waits for someone.
const AudioJobs = ({
    jobs,
    onChanged,
}: {
    jobs: ReadonlyArray<AudioJobView>;
    onChanged: () => void;
}) => {
    const shown = [
        ...jobs.filter((job) => job.state === "edit-review"),
        ...jobs.filter((job) => job.state !== "edit-review"),
    ];
    if (shown.length === 0) return null;
    return (
        <section className="encodes-audio" aria-labelledby="encodes-audio">
            <h2 id="encodes-audio" className="mono muted">
                VF · {shown.length}
            </h2>
            <ul>
                {shown.map((job) => (
                    <li
                        key={job.tmdbId}
                        className={`audio-job audio-job--${job.state}`}
                    >
                        <div>
                            <strong>{job.title}</strong>
                            <span className="mono muted">
                                {job.release || "—"}
                            </span>
                            {job.note && (
                                <span className="muted">{job.note}</span>
                            )}
                        </div>
                        <span className="encode-state">
                            {audioLabels[job.state] ?? job.state}
                            {job.progress !== null
                                ? ` · ${Math.round(job.progress * 100)} %`
                                : ""}
                        </span>
                        {job.edit && (
                            <a
                                className="audio-job__open"
                                href={href.edit(job.tmdbId)}
                            >
                                {job.state === "edit-review"
                                    ? "Caler le montage →"
                                    : "Ouvrir le calage →"}
                            </a>
                        )}
                        {(job.state === "refused" ||
                            job.state === "failed") && (
                            <RetryAudio job={job} onChanged={onChanged} />
                        )}
                        {job.state === "ready" && (
                            <a
                                className="audio-job__open"
                                href={href.tracks(job.tmdbId)}
                            >
                                Regarder, choisir les pistes, remplacer →
                            </a>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
};

const FileLink = ({ file, label }: { file: DiscEncodeFile; label: string }) => (
    <a className="encode-file" href={file.href} download>
        <span>{label}</span>
        <span className="mono">{size(file.bytes)} ↓</span>
    </a>
);

export const EncodesPage = () => {
    const [data, setData] = useState<{
        jobs: DiscEncodeView[];
        audio?: AudioJobView[];
        generatedAt: string;
    } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState("all");
    const [search, setSearch] = useState("");
    const [refresh, setRefresh] = useState(0);
    // biome-ignore lint/correctness/useExhaustiveDependencies: refresh explicitly restarts polling
    useEffect(() => {
        const controller = new AbortController();
        let pending = false;
        const load = async () => {
            if (pending || document.visibilityState === "hidden") return;
            pending = true;
            try {
                const response = await resilientFetch("/api/encodes", {
                    signal: controller.signal,
                });
                if (!response.ok)
                    throw new Error(
                        response.status === 403
                            ? "Cette page est réservée aux administrateurs."
                            : response.status === 401
                              ? "Reconnectez-vous pour consulter les encodages."
                              : "Le suivi est momentanément indisponible.",
                    );
                const result = (await response.json()) as {
                    jobs: DiscEncodeView[];
                    audio?: AudioJobView[];
                    generatedAt: string;
                };
                if (!controller.signal.aborted) {
                    setData(result);
                    setError(null);
                }
            } catch (cause) {
                if (!controller.signal.aborted)
                    setError(
                        cause instanceof Error
                            ? cause.message
                            : "Impossible de charger le suivi.",
                    );
            } finally {
                pending = false;
            }
        };
        void load();
        const timer = setInterval(() => void load(), 15000);
        const visible = () => void load();
        document.addEventListener("visibilitychange", visible);
        return () => {
            controller.abort();
            clearInterval(timer);
            document.removeEventListener("visibilitychange", visible);
        };
    }, [refresh]);
    const jobs = data?.jobs ?? [];
    const shown = jobs.filter(
        (job) =>
            (filter === "all" || group(job) === filter) &&
            `${job.title} ${job.release}`
                .toLocaleLowerCase("fr")
                .includes(search.toLocaleLowerCase("fr")),
    );
    return (
        <main className="page encodes-page">
            <RequestTabs current="encodes" />
            <header className="encodes-heading">
                <div>
                    <p className="mono muted">LA COLLECTION · BLU-RAY</p>
                    <h1>Encodages</h1>
                    <p className="muted">
                        Du disque au film et à ses bonus. Le suivi et les
                        résultats, au même endroit.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setRefresh((value) => value + 1)}
                >
                    Actualiser ↻
                </button>
            </header>
            <div className="encodes-toolbar">
                <fieldset
                    className="encodes-filters"
                    aria-label="Filtrer les encodages"
                >
                    {filters.map(([key, label]) => (
                        <button
                            type="button"
                            key={key}
                            aria-pressed={filter === key}
                            onClick={() => setFilter(key)}
                        >
                            {label}{" "}
                            <span className="mono">
                                {key === "all"
                                    ? jobs.length
                                    : jobs.filter((job) => group(job) === key)
                                          .length}
                            </span>
                        </button>
                    ))}
                </fieldset>
                <input
                    type="search"
                    aria-label="Rechercher un film"
                    placeholder="Rechercher un film…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                />
            </div>
            {error && (
                <p role="alert" className="encodes-error">
                    {error}
                    {data && " Les dernières données reçues restent affichées."}
                </p>
            )}
            {!data && !error && <p role="status">Chargement des encodages…</p>}
            {data && (
                <p className="mono muted encodes-updated">
                    Actualisation toutes les 15 s · Dernière réponse :{" "}
                    {date(data.generatedAt)}
                </p>
            )}
            {data?.audio && (
                <AudioJobs
                    jobs={data.audio}
                    onChanged={() => setRefresh((value) => value + 1)}
                />
            )}
            {data && shown.length === 0 && (
                <p className="muted">Aucun encodage dans cette sélection.</p>
            )}
            <div className="encodes-list">
                {shown.map((job) => {
                    const stale =
                        group(job) === "active" &&
                        job.telemetryAt !== null &&
                        Date.now() - Date.parse(job.telemetryAt) > 120000;
                    return (
                        <article
                            key={job.id}
                            className={`encode-card encode-card--${group(job)}`}
                        >
                            <div className="encode-card-heading">
                                <div>
                                    <h2>{job.title}</h2>
                                    <p className="mono muted">
                                        {date(job.updatedAt)}
                                        {job.manual
                                            ? " · Lancé manuellement"
                                            : ""}
                                    </p>
                                </div>
                                <span className="encode-state">
                                    {labels[job.stage] ?? job.stage}
                                </span>
                            </div>
                            <p className="encode-detail">
                                {job.detail ??
                                    job.note ??
                                    (job.state === "encoding"
                                        ? "Le PC prépare ou traite le disque."
                                        : job.state === "done"
                                          ? "Traitement terminé."
                                          : job.state === "downloading"
                                            ? "Le disque est en cours de récupération."
                                            : "En attente de la prochaine étape.")}
                            </p>
                            {job.detail && job.note && (
                                <p className="muted">{job.note}</p>
                            )}
                            {group(job) === "active" && (
                                <div className="encode-progress">
                                    <progress
                                        max={1}
                                        {...(job.progress !== null
                                            ? { value: job.progress }
                                            : {})}
                                        aria-label={
                                            labels[job.stage] ?? job.stage
                                        }
                                    />
                                    <span className="mono">
                                        {job.progress !== null
                                            ? Math.round(job.progress * 100) +
                                              " %"
                                            : "En cours"}
                                        {job.etaSeconds !== null && !stale
                                            ? " · ≈ " +
                                              Math.max(
                                                  1,
                                                  Math.ceil(
                                                      job.etaSeconds / 60,
                                                  ),
                                              ) +
                                              " min restantes"
                                            : ""}
                                    </span>
                                </div>
                            )}
                            {stale && (
                                <p className="encodes-error">
                                    Le PC ne transmet plus de progression
                                    récente. Vérifier sa connexion.
                                </p>
                            )}
                            {job.state === "ready" && (
                                <p className="muted">
                                    Regardez le résultat avant de remplacer le
                                    film de la bibliothèque.
                                </p>
                            )}
                            {job.feature && (
                                <FileLink
                                    file={job.feature}
                                    label={
                                        job.state === "done"
                                            ? "Télécharger le film"
                                            : "Télécharger le film pour vérification"
                                    }
                                />
                            )}
                            {job.extras.length > 0 && (
                                <details>
                                    <summary>
                                        {job.extras.length} bonus disponibles
                                    </summary>
                                    {job.extras.map((file) => (
                                        <FileLink
                                            key={file.href}
                                            file={file}
                                            label={file.name}
                                        />
                                    ))}
                                </details>
                            )}
                            {(job.feature || job.extras.length > 0) && (
                                <p className="muted encode-help">
                                    Ouvrez les fichiers téléchargés avec mpv ou
                                    VLC.
                                </p>
                            )}
                            <details className="encode-source">
                                <summary>Disque source</summary>
                                <p>{job.release}</p>
                            </details>
                        </article>
                    );
                })}
            </div>
            <p className="mono muted encodes-footnote">
                Historique des 500 derniers traitements enregistrés, conservé
                après leur fin. Les fichiers supprimés ne sont plus proposés au
                téléchargement.
            </p>
        </main>
    );
};
