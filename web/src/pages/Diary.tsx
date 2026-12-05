import { strFromU8, unzipSync } from "fflate";
import { useState } from "react";
import {
    applyDiaryImport,
    type DiaryFiles,
    type DiaryImportPlan,
    previewDiaryImport,
    setUndatedSeen,
    useUndatedSeen,
} from "../api";
import { SectionHead } from "../components/ui";
import { formatDate, plural } from "../format";
import { href } from "../router";

type Step =
    | { readonly kind: "idle" }
    | { readonly kind: "analyzing"; readonly file: string }
    | { readonly kind: "preview"; readonly plan: DiaryImportPlan }
    | { readonly kind: "applying"; readonly plan: DiaryImportPlan }
    | {
          readonly kind: "done";
          readonly presences: number;
          readonly solos: number;
          readonly undatedSeen: number;
          readonly converted: number;
          readonly ratings: number;
      };

// What becomes of a film marked seen with no diary entry: seen with no
// date (the default), a solo dated the day it was marked, or nothing.
type UndatedChoice = "seen" | "solo" | "skip";
const UNDATED_CHOICES: ReadonlyArray<{
    value: UndatedChoice;
    label: string;
    title: string;
}> = [
    {
        value: "seen",
        label: "Vu",
        title: "Vu, sans date : compté, pas journalisé",
    },
    { value: "solo", label: "Solo", title: "Un solo daté du jour du marquage" },
    {
        value: "skip",
        label: "—",
        title: "Ignoré : reproposé au prochain import",
    },
];

const Tri = <V extends string>({
    options,
    value,
    onChange,
    disabled,
    label,
}: {
    options: ReadonlyArray<{ value: V; label: string; title: string }>;
    value: V;
    onChange: (v: V) => void;
    disabled?: boolean;
    label: string;
}) => (
    <fieldset className="tri tri--small" aria-label={label}>
        {options.map((o) => (
            <button
                key={o.value}
                type="button"
                className="tri__option"
                title={o.title}
                aria-pressed={o.value === value}
                disabled={disabled}
                onClick={() => onChange(o.value)}
            >
                {o.label}
            </button>
        ))}
    </fieldset>
);

// Letterboxd's export is a zip: diary.csv (dated entries), watched.csv
// (every film marked seen, logged or not) and ratings.csv. Unzipped here,
// and only those three are sent. A bare CSV is taken as the diary.
const readExport = async (file: File): Promise<DiaryFiles> => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (!isZip) return new TextDecoder().decode(bytes);
    const files = unzipSync(bytes, {
        filter: (f) => /(^|\/)(diary|watched|ratings)\.csv$/i.test(f.name),
    });
    const pick = (name: string) => {
        const entry = Object.entries(files).find(([path]) =>
            new RegExp(`(^|/)${name}\\.csv$`, "i").test(path),
        );
        return entry ? strFromU8(entry[1]) : undefined;
    };
    const diary = pick("diary");
    const watched = pick("watched");
    if (!diary && !watched)
        throw new Error(
            "Pas de diary.csv ni de watched.csv dans ce zip : c'est bien l'export Letterboxd ?",
        );
    return { diary: diary ?? "", watched, ratings: pick("ratings") };
};

// My films seen with no date, to look over and take back.
const MyUndatedSeen = ({ version }: { version: number }) => {
    const [own, setOwn] = useState(0);
    const mine = useUndatedSeen(version + own);
    const [open, setOpen] = useState(false);
    if (mine.state !== "ready" || mine.data.length === 0) return null;
    return (
        <section style={{ marginTop: 56 }}>
            <SectionHead
                index="·"
                title={
                    <>
                        Mes vus <em>sans date</em>
                    </>
                }
                aside={plural(mine.data.length, "flim", "flims")}
            />
            <p className="mono muted" style={{ marginTop: 0 }}>
                Comptés dans tes films vus, jamais reproposés à l'import, rien
                dans ton journal.
            </p>
            {open ? (
                <ol className="ranked">
                    {mine.data.map((u) => (
                        <li key={`${u.tmdbId}|${u.title}`}>
                            <span className="ranked__name">
                                {u.title}
                                {u.year ? (
                                    <span className="mono muted">
                                        {" "}
                                        {u.year}
                                    </span>
                                ) : null}
                            </span>
                            {u.tmdbId !== null && (
                                <button
                                    type="button"
                                    className="link-button mono"
                                    onClick={() =>
                                        setUndatedSeen(
                                            u.tmdbId as number,
                                            false,
                                        ).then(() => setOwn((n) => n + 1))
                                    }
                                >
                                    Retirer
                                </button>
                            )}
                        </li>
                    ))}
                </ol>
            ) : (
                <button
                    type="button"
                    className="action"
                    onClick={() => setOpen(true)}
                >
                    Voir la liste
                </button>
            )}
        </section>
    );
};

const day = (iso: string) => formatDate(`${iso}T12:00:00Z`);

export const Diary = ({ onChanged }: { onChanged: () => void }) => {
    const [step, setStep] = useState<Step>({ kind: "idle" });
    const [error, setError] = useState<string | null>(null);
    const [showSolos, setShowSolos] = useState(false);
    // Session ids of "noté à une autre date" matches ticked as the group
    // viewing: solo by default, the member decides.
    const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
    // Undated films (watched.csv) are proposed ticked: these hold what
    // was UNticked -- Ensemble matches by session id, solos by position.
    const [skipUndated, setSkipUndated] = useState<ReadonlySet<string>>(
        new Set(),
    );
    // Undated films by position; unset ones follow the default.
    const [undatedDefault, setUndatedDefault] = useState<UndatedChoice>("seen");
    const [undatedChoice, setUndatedChoice] = useState<
        ReadonlyMap<number, UndatedChoice>
    >(new Map());
    const choiceOf = (position: number) =>
        undatedChoice.get(position) ?? undatedDefault;
    // Convertible solos UNticked (by session id).
    const [skipConvert, setSkipConvert] = useState<ReadonlySet<string>>(
        new Set(),
    );
    const flip = <K,>(set: ReadonlySet<K>, key: K) => {
        const next = new Set(set);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    };
    const toggle = (id: string) =>
        setTicked((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    const analyze = (file: File) => {
        setError(null);
        setStep({ kind: "analyzing", file: file.name });
        setTicked(new Set());
        setSkipUndated(new Set());
        setUndatedDefault("seen");
        setUndatedChoice(new Map());
        setSkipConvert(new Set());
        readExport(file)
            .then(previewDiaryImport)
            .then((plan) => setStep({ kind: "preview", plan }))
            .catch((e: Error) => {
                setError(e.message);
                setStep({ kind: "idle" });
            });
    };

    const apply = (plan: DiaryImportPlan) => {
        setError(null);
        setStep({ kind: "applying", plan });
        applyDiaryImport({
            otherDate: [...ticked],
            undatedEnsemble: plan.undatedEnsemble
                .map((u) => u.sessionId)
                .filter((id) => !skipUndated.has(id)),
            undatedSolos: plan.undatedSolos
                .map((u) => u.position)
                .filter((p) => choiceOf(p) === "solo"),
            undatedSeen: plan.undatedSolos
                .map((u) => u.position)
                .filter((p) => choiceOf(p) === "seen"),
            convert: plan.convertible
                .map((c) => c.sessionId)
                .filter((id) => !skipConvert.has(id)),
        })
            .then((r) => {
                setStep({
                    kind: "done",
                    presences: r.presences,
                    solos: r.solos,
                    undatedSeen: r.undatedSeen,
                    converted: r.converted,
                    ratings: r.ratings,
                });
                onChanged();
            })
            .catch((e: Error) => {
                setError(e.message);
                setStep({ kind: "preview", plan });
            });
    };

    return (
        <main className="page">
            <section className="hero">
                <h1 className="hero__word">
                    Diary
                    <span className="hero__count">[import]</span>
                </h1>
                <div className="hero__sub">
                    <p className="hero__lede">
                        Chaque flim vu avec le groupe te marque présent·e à la
                        séance. Le reste rejoint <em>tes solos.</em>
                    </p>
                    <p className="mono muted">
                        1 · Sur Letterboxd
                        <br />
                        <span style={{ color: "var(--ink)" }}>
                            Settings → Import & Export → Export your data
                        </span>
                    </p>
                    <p className="mono muted">
                        2 · Ici
                        <br />
                        <span style={{ color: "var(--ink)" }}>
                            Dépose le .zip tel quel, ou diary.csv
                        </span>
                    </p>
                </div>

                {(step.kind === "idle" || step.kind === "analyzing") && (
                    <label
                        className={`dropzone${step.kind === "analyzing" ? " dropzone--busy" : ""}`}
                    >
                        <input
                            type="file"
                            accept=".zip,.csv,application/zip,text/csv"
                            disabled={step.kind === "analyzing"}
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) analyze(file);
                                e.target.value = "";
                            }}
                        />
                        <span className="dropzone__title">
                            {step.kind === "analyzing"
                                ? `Analyse de ${step.file}…`
                                : "Choisir mon export Letterboxd"}
                        </span>
                        <span className="mono muted">
                            {step.kind === "analyzing"
                                ? "Chaque flim est cherché sur TMDB : jusqu'à une minute pour un gros diary."
                                : "Rien n'est enregistré avant que tu confirmes. Tes solos ne sont visibles que par toi."}
                        </span>
                        {step.kind === "analyzing" && (
                            <span className="loader" />
                        )}
                    </label>
                )}
                {error && (
                    <p
                        className="login__error mono"
                        role="alert"
                        style={{ marginTop: 20 }}
                    >
                        {error}
                    </p>
                )}
            </section>

            {(step.kind === "preview" || step.kind === "applying") && (
                <>
                    <div className="figures">
                        <div className="figure">
                            <div className="mono muted">
                                Séances où tu seras ajouté·e
                            </div>
                            <div className="figure__value figure__value--hero">
                                {step.plan.presences.length +
                                    ticked.size +
                                    step.plan.undatedEnsemble.filter(
                                        (u) => !skipUndated.has(u.sessionId),
                                    ).length}
                            </div>
                        </div>
                        <div className="figure">
                            <div className="mono muted">Déjà présent·e</div>
                            <div className="figure__value">
                                {step.plan.alreadyPresent}
                            </div>
                        </div>
                        <div className="figure">
                            <div className="mono muted">Nouveaux solos</div>
                            <div className="figure__value">
                                {step.plan.solos.length -
                                    step.plan.otherDate.filter(
                                        (o) =>
                                            ticked.has(o.sessionId) &&
                                            o.plannedSoloPosition !== null,
                                    ).length +
                                    step.plan.undatedSolos.filter(
                                        (u) => choiceOf(u.position) === "solo",
                                    ).length}
                            </div>
                        </div>
                        <div className="figure">
                            <div className="mono muted">Vus sans date</div>
                            <div className="figure__value">
                                {step.plan.undatedSolos.filter(
                                    (u) => choiceOf(u.position) === "seen",
                                ).length +
                                    step.plan.convertible.filter(
                                        (c) => !skipConvert.has(c.sessionId),
                                    ).length}
                            </div>
                        </div>
                        <div className="figure">
                            <div className="mono muted">
                                Notes à reprendre (si pas déjà notées)
                            </div>
                            <div className="figure__value">
                                {step.plan.ratings.length}
                            </div>
                        </div>
                        <div className="figure">
                            <div className="mono muted">Déjà là, ignorés</div>
                            <div className="figure__value">
                                {step.plan.skipped.alreadySolo +
                                    step.plan.skipped.recordedLive +
                                    step.plan.skipped.sameDay +
                                    step.plan.skipped.alreadySeen}
                            </div>
                        </div>
                    </div>

                    <div className="import-actions">
                        <button
                            type="button"
                            className="action action--primary"
                            disabled={step.kind === "applying"}
                            onClick={() => apply(step.plan)}
                        >
                            {step.kind === "applying" ? "Import…" : "Importer"}
                        </button>
                        <button
                            type="button"
                            className="action"
                            disabled={step.kind === "applying"}
                            onClick={() => setStep({ kind: "idle" })}
                        >
                            Annuler
                        </button>
                        <span className="mono muted">
                            {plural(
                                step.plan.entries,
                                "entrée lue",
                                "entrées lues",
                            )}
                        </span>
                    </div>

                    {step.plan.bulkDays.length > 0 && (
                        <div className="note">
                            <div className="mono accent">
                                Jours de rattrapage
                            </div>
                            <p style={{ margin: "8px 0 0" }}>
                                {step.plan.bulkDays
                                    .map(
                                        (d) =>
                                            `${day(d.date)} (${d.count} flims)`,
                                    )
                                    .join(", ")}{" "}
                                : 5 flims ou plus notés le même jour, donc leur
                                date ne dit rien. Ces flims sont rattachés à
                                l'Ensemble quelle que soit la date de la séance.
                            </p>
                        </div>
                    )}

                    <SectionHead
                        index="01"
                        title={
                            <>
                                Dans <em>l'Ensemble</em>
                            </>
                        }
                        aside={plural(
                            step.plan.presences.length,
                            "séance",
                            "séances",
                        )}
                    />
                    {step.plan.presences.length === 0 ? (
                        <p className="muted mono">
                            Aucune nouvelle séance de groupe trouvée dans ce
                            diary.
                        </p>
                    ) : (
                        <ol className="ranked">
                            {step.plan.presences.map((p) => (
                                <li key={p.sessionId}>
                                    <a
                                        className="ranked__name"
                                        href={href.session(p.sessionId)}
                                    >
                                        {p.title}
                                    </a>
                                    <span className="mono muted">
                                        séance du {day(p.sessionDate)}
                                        {p.dateIgnored ? (
                                            <span className="accent">
                                                {" "}
                                                · noté le {day(p.diaryDate)},
                                                date ignorée
                                            </span>
                                        ) : null}
                                    </span>
                                </li>
                            ))}
                        </ol>
                    )}

                    {step.plan.otherDate.length > 0 && (
                        <>
                            <SectionHead
                                index="02"
                                title={
                                    <>
                                        À une <em>autre date</em>
                                    </>
                                }
                                aside={plural(
                                    step.plan.otherDate.length,
                                    "flim",
                                    "flims",
                                )}
                            />
                            <p className="mono muted" style={{ marginTop: 0 }}>
                                Ces flims sont dans l'Ensemble, mais ton diary
                                les date loin de la séance. Coche ceux que tu as
                                vus avec le groupe (et notés plus tard) ; les
                                autres restent des solos.
                            </p>
                            <ol className="ranked">
                                {step.plan.otherDate.map((o) => (
                                    <li key={o.sessionId}>
                                        <label className="tick">
                                            <input
                                                type="checkbox"
                                                checked={ticked.has(
                                                    o.sessionId,
                                                )}
                                                onChange={() =>
                                                    toggle(o.sessionId)
                                                }
                                                disabled={
                                                    step.kind === "applying"
                                                }
                                            />
                                            <span className="ranked__name">
                                                {o.title}
                                            </span>
                                        </label>
                                        <span className="mono muted">
                                            séance du {day(o.sessionDate)} ·
                                            noté le {day(o.diaryDate)}
                                            {o.existingSoloId !== null
                                                ? " · déjà dans tes solos"
                                                : ""}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </>
                    )}

                    {step.plan.undatedEnsemble.length > 0 && (
                        <>
                            <SectionHead
                                index="·"
                                title={
                                    <>
                                        Vus <em>sans date</em>, dans l'Ensemble
                                    </>
                                }
                                aside={plural(
                                    step.plan.undatedEnsemble.length,
                                    "flim",
                                    "flims",
                                )}
                            />
                            <p className="mono muted" style={{ marginTop: 0 }}>
                                Marqués « vus » sur Letterboxd sans entrée de
                                diary, et vus par le groupe. Décoche ceux que tu
                                as vus ailleurs, sans le groupe.
                            </p>
                            <ol className="ranked">
                                {step.plan.undatedEnsemble.map((u) => (
                                    <li key={u.sessionId}>
                                        <label className="tick">
                                            <input
                                                type="checkbox"
                                                checked={
                                                    !skipUndated.has(
                                                        u.sessionId,
                                                    )
                                                }
                                                onChange={() =>
                                                    setSkipUndated((s) =>
                                                        flip(s, u.sessionId),
                                                    )
                                                }
                                                disabled={
                                                    step.kind === "applying"
                                                }
                                            />
                                            <span className="ranked__name">
                                                {u.title}
                                            </span>
                                        </label>
                                        <span className="mono muted">
                                            séance du {day(u.sessionDate)}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </>
                    )}

                    {step.plan.undatedSolos.length > 0 && (
                        <>
                            <SectionHead
                                index="·"
                                title={
                                    <>
                                        Vus <em>sans date</em>
                                    </>
                                }
                                aside={plural(
                                    step.plan.undatedSolos.length,
                                    "flim",
                                    "flims",
                                )}
                            />
                            <div
                                className="import-actions"
                                style={{ marginTop: 0 }}
                            >
                                <p
                                    className="mono muted"
                                    style={{ margin: 0, flex: "1 1 320px" }}
                                >
                                    Marqués « vus » sans entrée de diary.{" "}
                                    <strong>Vu</strong> : compté dans tes films
                                    vus et plus jamais reproposé, sans rien dans
                                    ton journal. <strong>Solo</strong> : un solo
                                    daté du jour où tu l'as marqué (souvent un
                                    jour de rattrapage).
                                </p>
                                <span className="mono muted">Pour tous</span>
                                <Tri
                                    label="Pour tous"
                                    options={UNDATED_CHOICES}
                                    value={undatedDefault}
                                    disabled={step.kind === "applying"}
                                    onChange={(v) => {
                                        setUndatedDefault(v);
                                        setUndatedChoice(new Map());
                                    }}
                                />
                            </div>
                            <ol className="ranked">
                                {step.plan.undatedSolos.map((u) => (
                                    <li
                                        key={u.position}
                                        className="ranked__tri"
                                    >
                                        <Tri
                                            label={u.name}
                                            options={UNDATED_CHOICES}
                                            value={choiceOf(u.position)}
                                            disabled={step.kind === "applying"}
                                            onChange={(v) =>
                                                setUndatedChoice((m) =>
                                                    new Map(m).set(
                                                        u.position,
                                                        v,
                                                    ),
                                                )
                                            }
                                        />
                                        <span className="ranked__name">
                                            {u.name}
                                        </span>
                                        <span className="mono muted">
                                            marqué vu le {day(u.markedDate)}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </>
                    )}

                    {step.plan.convertible.length > 0 && (
                        <>
                            <SectionHead
                                index="·"
                                title={
                                    <>
                                        Solos à <em>dater autrement</em>
                                    </>
                                }
                                aside={plural(
                                    step.plan.convertible.length,
                                    "flim",
                                    "flims",
                                )}
                            />
                            <div
                                className="import-actions"
                                style={{ marginTop: 0 }}
                            >
                                <p
                                    className="mono muted"
                                    style={{ margin: 0, flex: "1 1 320px" }}
                                >
                                    Un import précédent en a fait des solos
                                    datés du jour où tu les as marqués vus.
                                    Cochés, ils deviennent des vus sans date,
                                    avec leur note (un solo commenté reste un
                                    solo).
                                </p>
                                <button
                                    type="button"
                                    className="link-button mono"
                                    disabled={step.kind === "applying"}
                                    onClick={() =>
                                        setSkipConvert(
                                            skipConvert.size === 0
                                                ? new Set(
                                                      step.plan.convertible.map(
                                                          (c) => c.sessionId,
                                                      ),
                                                  )
                                                : new Set(),
                                        )
                                    }
                                >
                                    {skipConvert.size === 0
                                        ? "Tout décocher"
                                        : "Tout cocher"}
                                </button>
                            </div>
                            <ol className="ranked">
                                {step.plan.convertible.map((c) => (
                                    <li key={c.sessionId}>
                                        <label className="tick">
                                            <input
                                                type="checkbox"
                                                checked={
                                                    !skipConvert.has(
                                                        c.sessionId,
                                                    )
                                                }
                                                onChange={() =>
                                                    setSkipConvert((s) =>
                                                        flip(s, c.sessionId),
                                                    )
                                                }
                                                disabled={
                                                    step.kind === "applying"
                                                }
                                            />
                                            <span className="ranked__name">
                                                {c.title}
                                            </span>
                                        </label>
                                        <span className="mono muted">
                                            solo du {day(c.markedDate)}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </>
                    )}

                    <SectionHead
                        index={step.plan.otherDate.length > 0 ? "03" : "02"}
                        title={
                            <>
                                Tes <em>solos</em>
                            </>
                        }
                        aside={plural(step.plan.solos.length, "flim", "flims")}
                    />
                    <ol className="ranked">
                        {(showSolos
                            ? step.plan.solos
                            : step.plan.solos.slice(0, 12)
                        ).map((s) => (
                            <li key={s.position}>
                                <span className="ranked__name">{s.name}</span>
                                <span className="mono muted">
                                    {day(s.watchedDate)}
                                    {s.bulkLogged
                                        ? " · jour de rattrapage"
                                        : ""}
                                </span>
                            </li>
                        ))}
                    </ol>
                    {!showSolos && step.plan.solos.length > 12 && (
                        <button
                            type="button"
                            className="action"
                            style={{ marginTop: 16 }}
                            onClick={() => setShowSolos(true)}
                        >
                            Voir les {step.plan.solos.length - 12} autres
                        </button>
                    )}
                </>
            )}

            {step.kind === "done" && (
                <div className="note" style={{ marginTop: 48 }}>
                    <div className="mono accent">C'est fait</div>
                    <p style={{ margin: "8px 0 16px" }}>
                        {plural(
                            step.presences,
                            "présence ajoutée",
                            "présences ajoutées",
                        )}{" "}
                        dans l'Ensemble,{" "}
                        {plural(step.solos, "solo ajouté", "solos ajoutés")},{" "}
                        {plural(
                            step.undatedSeen + step.converted,
                            "vu sans date",
                            "vus sans date",
                        )}
                        ,{" "}
                        {plural(step.ratings, "note reprise", "notes reprises")}
                        .
                    </p>
                    <a className="action" href={href.sessions}>
                        Voir l'archive
                    </a>
                </div>
            )}

            {(step.kind === "idle" || step.kind === "done") && (
                <MyUndatedSeen version={step.kind === "done" ? 1 : 0} />
            )}
        </main>
    );
};
