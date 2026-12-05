import {
    type PointerEvent as ReactPointerEvent,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    candidateTime,
    type EditFill,
    type EditSegment,
} from "../../../src/editReview";
import type { EditJobView } from "../../../src/web/editViews";
import { resilientFetch } from "../resilient";
import { href } from "../router";
import "./EditReview.css";

// Another edit of a film, placed by hand (src/editReview.ts): the film on the
// left, the French release on the right at the time the parts say, and the
// keys of an editing suite. J/K/L shuttle, arrows step a frame, up/down jump
// between cuts, I/O mark a part's in and out, B cuts, , and . slide the
// release a frame against the film.

type Segments = ReadonlyArray<EditSegment>;

const MIN_PART = 0.04;
const ms = (s: number) => Math.round(s * 1000) / 1000;

// In order, apart, inside the film, nothing shorter than a frame or two.
const normalize = (segments: Segments, duration: number): Segments => {
    const sorted = [...segments]
        .map((s) => ({
            start: ms(Math.max(0, Math.min(duration, s.start))),
            end: ms(Math.max(0, Math.min(duration, s.end))),
            offset: ms(s.offset),
        }))
        .sort((a, b) => a.start - b.start);
    const out: Array<EditSegment> = [];
    for (const s of sorted) {
        const previous = out.at(-1);
        const start = previous ? Math.max(s.start, previous.end) : s.start;
        if (s.end - start >= MIN_PART) out.push({ ...s, start });
    }
    return out;
};

const timecode = (seconds: number, fps: number) => {
    const base = Math.round(fps);
    const total = Math.max(0, Math.floor(seconds * fps + 1e-6));
    const frames = total % base;
    const whole = Math.floor(total / fps);
    const h = Math.floor(whole / 3600);
    const m = Math.floor((whole % 3600) / 60);
    const s = whole % 60;
    const two = (n: number) => String(n).padStart(2, "0");
    return `${two(h)}:${two(m)}:${two(s)}:${two(frames)}`;
};

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(3)}`;

const STATE_LABELS: Record<string, string> = {
    "edit-review": "À caler",
    preparing: "Calage en cours sur le PC",
    ready: "VF recalée, à valider",
    applying: "Remplacement du fichier",
    applied: "VF ajoutée",
    refused: "Écartée",
    failed: "Échec",
};

const post = async (path: string, body: unknown) => {
    const res = await resilientFetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (res.ok) return;
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
        data.error === "mux_not_ready"
            ? "Ce calage n'attend plus rien : la page va se recharger."
            : data.error === "library_read_only"
              ? "La bibliothèque est en lecture seule ici."
              : `Échec (${res.status}).`,
    );
};

export const EditReviewPage = ({ tmdbId }: { tmdbId: number }) => {
    const [job, setJob] = useState<EditJobView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [version, setVersion] = useState(0);
    // biome-ignore lint/correctness/useExhaustiveDependencies: version reloads
    useEffect(() => {
        const controller = new AbortController();
        const load = async () => {
            try {
                const res = await resilientFetch(
                    `/api/edits?tmdbId=${tmdbId}`,
                    { signal: controller.signal },
                );
                if (!res.ok)
                    throw new Error(
                        res.status === 403
                            ? "Cette page est réservée aux administrateurs."
                            : res.status === 404
                              ? "Aucun autre montage gardé pour ce film."
                              : "Le calage est momentanément indisponible.",
                    );
                const data = (await res.json()) as EditJobView;
                if (!controller.signal.aborted) {
                    setJob(data);
                    setError(null);
                }
            } catch (cause) {
                if (!controller.signal.aborted)
                    setError(
                        cause instanceof Error
                            ? cause.message
                            : "Impossible de charger le calage.",
                    );
            }
        };
        void load();
        return () => controller.abort();
    }, [tmdbId, version]);
    // While the PC works, the state is all that changes.
    useEffect(() => {
        if (job?.state !== "preparing" && job?.state !== "applying") return;
        const timer = setInterval(() => setVersion((v) => v + 1), 15000);
        return () => clearInterval(timer);
    }, [job?.state]);
    return (
        <main className="page edit-page">
            <p className="edit-back">
                <a href={href.encodes}>← Encodages</a>
            </p>
            {error && (
                <p role="alert" className="edit-error">
                    {error}
                </p>
            )}
            {!job && !error && <p role="status">Chargement du calage…</p>}
            {job && (
                <Editor
                    key={job.updatedAt}
                    job={job}
                    reload={() => setVersion((v) => v + 1)}
                />
            )}
        </main>
    );
};

const Editor = ({ job, reload }: { job: EditJobView; reload: () => void }) => {
    const { fps, speed, refDuration, candDuration } = job;
    const frame = 1 / fps;
    const draftKey = `effectbot.edit.${job.tmdbId}`;
    const initial = useMemo((): { segments: Segments; fill: EditFill } => {
        try {
            const draft = JSON.parse(
                localStorage.getItem(draftKey) ?? "null",
            ) as {
                basis: string;
                segments: Segments;
                fill: EditFill;
            } | null;
            if (draft && draft.basis === job.updatedAt) return draft;
        } catch {
            /* no storage: start from the job */
        }
        return { segments: job.plan ?? job.proposed, fill: job.fill };
    }, [draftKey, job]);
    const [segments, setSegmentsState] = useState<Segments>(initial.segments);
    const [fill, setFill] = useState<EditFill>(initial.fill);
    const past = useRef<Array<Segments>>([]);
    const future = useRef<Array<Segments>>([]);
    const segmentsRef = useRef(segments);
    segmentsRef.current = segments;
    const commit = useCallback(
        (next: Segments) => {
            past.current.push(segmentsRef.current);
            if (past.current.length > 200) past.current.shift();
            future.current = [];
            setSegmentsState(normalize(next, refDuration));
        },
        [refDuration],
    );
    const undo = useCallback(() => {
        const previous = past.current.pop();
        if (!previous) return;
        future.current.push(segmentsRef.current);
        setSegmentsState(previous);
    }, []);
    const redo = useCallback(() => {
        const next = future.current.pop();
        if (!next) return;
        past.current.push(segmentsRef.current);
        setSegmentsState(next);
    }, []);
    useEffect(() => {
        try {
            localStorage.setItem(
                draftKey,
                JSON.stringify({ basis: job.updatedAt, segments, fill }),
            );
        } catch {
            /* a draft is a convenience */
        }
    }, [draftKey, job.updatedAt, segments, fill]);

    const filmVideo = useRef<HTMLVideoElement>(null);
    const releaseVideo = useRef<HTMLVideoElement>(null);
    const rate = useRef(0);
    const virtual = useRef(0);
    const [shownRate, setShownRate] = useState(0);
    const [time, setTime] = useState(0);
    const [audio, setAudio] = useState<"vf" | "vo">("vf");
    const audioRef = useRef(audio);
    audioRef.current = audio;
    const fillRef = useRef(fill);
    fillRef.current = fill;

    const releaseAt = useCallback(
        (t: number) =>
            candidateTime(segmentsRef.current, t, speed, candDuration),
        [speed, candDuration],
    );

    // One loop drives both pictures: the film leads, the release follows
    // wherever the parts put it; backwards is done by seeking.
    useEffect(() => {
        let raf = 0;
        let last = performance.now();
        let lastShown = 0;
        const tick = (now: number) => {
            const film = filmVideo.current;
            const release = releaseVideo.current;
            const dt = Math.min(0.25, (now - last) / 1000);
            last = now;
            if (film) {
                const r = rate.current;
                if (r < 0) {
                    virtual.current = Math.max(0, virtual.current + r * dt);
                    if (!film.seeking) film.currentTime = virtual.current;
                    if (virtual.current <= 0) {
                        rate.current = 0;
                        setShownRate(0);
                    }
                } else if (r === 0) {
                    virtual.current = film.currentTime;
                }
                if (r > 0 && film.ended) {
                    rate.current = 0;
                    setShownRate(0);
                }
                const t = r < 0 ? virtual.current : film.currentTime;
                const target = releaseAt(t);
                const gap = target === null;
                if (release) {
                    if (gap) {
                        if (!release.paused) release.pause();
                    } else if (r > 0) {
                        release.playbackRate = Math.min(16, r * speed);
                        if (release.paused) {
                            release.currentTime = target;
                            void release.play().catch(() => {});
                        } else if (
                            Math.abs(release.currentTime - target) > 0.12 &&
                            !release.seeking
                        ) {
                            release.currentTime = target;
                        }
                    } else {
                        if (!release.paused) release.pause();
                        if (
                            Math.abs(release.currentTime - target) >
                                frame / 2 &&
                            !release.seeking
                        )
                            release.currentTime = target;
                    }
                    const loud = Math.abs(r) <= 2 && r !== 0;
                    release.muted = !loud || audioRef.current !== "vf" || gap;
                    film.muted =
                        !loud ||
                        (audioRef.current === "vf" &&
                            !(gap && fillRef.current === "vo"));
                }
                if (now - lastShown > 66 || r === 0) {
                    lastShown = now;
                    setTime((shown) => (shown === t ? shown : t));
                }
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [releaseAt, speed, frame]);

    const setRate = useCallback((r: number) => {
        const film = filmVideo.current;
        rate.current = r;
        setShownRate(r);
        if (!film) return;
        virtual.current = film.currentTime;
        if (r > 0) {
            film.playbackRate = r;
            void film.play().catch(() => {});
        } else {
            film.pause();
            releaseVideo.current?.pause();
        }
    }, []);

    const seek = useCallback(
        (t: number) => {
            const film = filmVideo.current;
            const at = Math.max(0, Math.min(refDuration, t));
            virtual.current = at;
            if (film) film.currentTime = at;
            setTime(at);
        },
        [refDuration],
    );

    const now = () =>
        rate.current < 0
            ? virtual.current
            : (filmVideo.current?.currentTime ?? time);
    const frameOf = (t: number) => Math.floor(t * fps + 1e-6);
    // a quarter into the frame, so it's that one the browser shows
    const step = (frames: number) => {
        setRate(0);
        seek((frameOf(now()) + frames + 0.25) / fps);
    };
    const cutPoints = useMemo(
        () =>
            [...new Set(segments.flatMap((s) => [s.start, s.end]).map(ms))]
                .filter((t) => t > 0 && t < refDuration)
                .sort((a, b) => a - b),
        [segments, refDuration],
    );
    const jumpCut = (direction: 1 | -1) => {
        const t = frameOf(now()) / fps;
        const next =
            direction > 0
                ? cutPoints.find((c) => c > t + frame / 2)
                : [...cutPoints].reverse().find((c) => c < t - frame / 2);
        if (next !== undefined) {
            setRate(0);
            seek(next + 0.25 / fps);
        }
    };
    const markAt = () => frameOf(now()) / fps;
    const under = (t: number) =>
        segments.findIndex((s) => t >= s.start && t < s.end);
    const markIn = () => {
        const t = markAt();
        const i = segments.findIndex((s) => s.end > t);
        if (i === -1) return;
        const floor = segments[i - 1]?.end ?? 0;
        commit(
            segments.map((s, j) =>
                j === i ? { ...s, start: Math.max(t, floor) } : s,
            ),
        );
    };
    const markOut = () => {
        const t = markAt();
        const i = segments.findLastIndex((s) => s.start < t);
        if (i === -1) return;
        const ceiling = segments[i + 1]?.start ?? refDuration;
        commit(
            segments.map((s, j) =>
                j === i ? { ...s, end: Math.min(t, ceiling) } : s,
            ),
        );
    };
    const blade = () => {
        const t = markAt();
        const i = under(t);
        const s = segments[i];
        if (!s || t - s.start < MIN_PART || s.end - t < MIN_PART) return;
        commit([
            ...segments.slice(0, i),
            { ...s, end: t },
            { ...s, start: t },
            ...segments.slice(i + 1),
        ]);
    };
    const [selected, setSelected] = useState<number | null>(null);
    const active = () => {
        const i = under(now());
        return i !== -1 ? i : selected;
    };
    const remove = () => {
        const i = active();
        if (i === null || segments.length < 2) return;
        commit(segments.filter((_, j) => j !== i));
    };
    // `frames` > 0: the release a frame later against the film
    const nudge = (frames: number) => {
        const i = active();
        if (i === null || !segments[i]) return;
        commit(
            segments.map((s, j) =>
                j === i ? { ...s, offset: s.offset - frames * frame } : s,
            ),
        );
    };
    const kHeld = useRef(false);
    const shuttle = (direction: 1 | -1) => {
        if (kHeld.current) return step(direction);
        const r = rate.current;
        if (direction > 0) setRate(r <= 0 ? 1 : Math.min(16, r * 2));
        else setRate(r >= 0 ? -1 : Math.max(-16, r * 2));
    };

    // Fresh each render: every handler sees the current parts.
    const keys = useRef<(e: KeyboardEvent) => void>(() => {});
    keys.current = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (
            target &&
            (target.tagName === "INPUT" ||
                target.tagName === "TEXTAREA" ||
                target.tagName === "SELECT" ||
                target.isContentEditable)
        )
            return;
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        let handled = true;
        if (mod && key === "z") (e.shiftKey ? redo : undo)();
        else if (mod && key === "y") redo();
        else if (mod) handled = false;
        else if (key === "j") shuttle(-1);
        else if (key === "l") shuttle(1);
        else if (key === "k") {
            kHeld.current = true;
            setRate(0);
        } else if (key === " ") setRate(rate.current === 0 ? 1 : 0);
        else if (key === "ArrowLeft")
            e.altKey
                ? nudge(e.shiftKey ? -10 : -1)
                : step(e.shiftKey ? -Math.round(fps) : -1);
        else if (key === "ArrowRight")
            e.altKey
                ? nudge(e.shiftKey ? 10 : 1)
                : step(e.shiftKey ? Math.round(fps) : 1);
        else if (key === "ArrowUp") jumpCut(-1);
        else if (key === "ArrowDown") jumpCut(1);
        else if (key === "Home") {
            setRate(0);
            seek(0);
        } else if (key === "End") {
            setRate(0);
            seek(refDuration - frame);
        } else if (key === "i") markIn();
        else if (key === "o") markOut();
        else if (key === "b") blade();
        else if (key === ",") nudge(-1);
        else if (key === ".") nudge(1);
        else if (key === "Delete" || key === "Backspace") remove();
        else if (key === "a") setAudio((a) => (a === "vf" ? "vo" : "vf"));
        else handled = false;
        if (handled) e.preventDefault();
    };
    useEffect(() => {
        const down = (e: KeyboardEvent) => keys.current(e);
        const up = (e: KeyboardEvent) => {
            if (e.key.toLowerCase() === "k") kHeld.current = false;
        };
        window.addEventListener("keydown", down);
        window.addEventListener("keyup", up);
        return () => {
            window.removeEventListener("keydown", down);
            window.removeEventListener("keyup", up);
        };
    }, []);

    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const act = async (path: string, body: unknown, done: string) => {
        setBusy(true);
        setMessage(null);
        try {
            await post(path, body);
            setMessage(done);
            reload();
        } catch (cause) {
            setMessage(cause instanceof Error ? cause.message : "Échec.");
        } finally {
            setBusy(false);
        }
    };

    const t = time;
    const release = releaseAt(t);
    const current = under(t);
    const editable = job.state === "edit-review" || job.state === "ready";
    const gaps = segments.reduce(
        (sum, s, i) => sum + (s.start - (segments[i - 1]?.end ?? 0)),
        0,
    );
    const changed =
        JSON.stringify(segments) !== JSON.stringify(job.plan ?? job.proposed);

    return (
        <>
            <header className="edit-heading">
                <div>
                    <p className="mono muted">AUTRE MONTAGE · VF</p>
                    <h1>{job.title}</h1>
                    <p className="mono muted edit-release">{job.release}</p>
                </div>
                <span className="edit-state">
                    {STATE_LABELS[job.state] ?? job.state}
                </span>
            </header>
            {job.note && <p className="muted edit-note">{job.note}</p>}
            {job.state === "ready" && job.plan && (
                <div className="edit-banner">
                    <p>
                        Le fichier recalé est prêt. Il ne remplace le film
                        qu'après validation ; l'original est gardé 7 jours.
                    </p>
                    <div className="edit-actions">
                        <button
                            type="button"
                            className="edit-primary"
                            disabled={busy}
                            onClick={() =>
                                act(
                                    "/api/requests/mux/apply",
                                    { key: String(job.tmdbId) },
                                    "Remplacement demandé.",
                                )
                            }
                        >
                            Remplacer le fichier du film
                        </button>
                    </div>
                </div>
            )}

            {job.previews ? (
                <div className="edit-viewer">
                    <figure>
                        {/* biome-ignore lint/a11y/useMediaCaption: silent picture previews, no dialogue track to caption */}
                        <video
                            ref={filmVideo}
                            src={job.previews.ref}
                            preload="auto"
                            playsInline
                            onClick={() => setRate(rate.current === 0 ? 1 : 0)}
                        />
                        <figcaption>
                            <span>Film · bibliothèque</span>
                            <span className="mono">{timecode(t, fps)}</span>
                        </figcaption>
                    </figure>
                    <figure className={release === null ? "is-gap" : ""}>
                        {/* biome-ignore lint/a11y/useMediaCaption: silent picture previews, no dialogue track to caption */}
                        <video
                            ref={releaseVideo}
                            src={job.previews.cand}
                            preload="auto"
                            playsInline
                        />
                        {release === null && (
                            <div className="edit-gap">
                                Pas dans la release ·{" "}
                                {fill === "vo" ? "VO du film" : "silence"}
                            </div>
                        )}
                        <figcaption>
                            <span>Release VF</span>
                            <span className="mono">
                                {release === null
                                    ? "—"
                                    : timecode(release, fps)}
                            </span>
                        </figcaption>
                    </figure>
                </div>
            ) : (
                <p className="edit-error">
                    Les aperçus n'ont pas pu être faits : les parties restent
                    modifiables par leurs valeurs.
                </p>
            )}

            <div className="edit-transport">
                <div
                    className="edit-buttons"
                    role="toolbar"
                    aria-label="Lecture"
                >
                    <button
                        type="button"
                        onClick={() => jumpCut(-1)}
                        title="Coupe précédente (↑)"
                    >
                        ⇤
                    </button>
                    <button
                        type="button"
                        onClick={() => step(-1)}
                        title="Image précédente (←)"
                    >
                        ◂
                    </button>
                    <button
                        type="button"
                        onClick={() => shuttle(-1)}
                        title="Arrière (J)"
                    >
                        J ◀
                    </button>
                    <button
                        type="button"
                        onClick={() => setRate(0)}
                        title="Stop (K)"
                    >
                        K ■
                    </button>
                    <button
                        type="button"
                        onClick={() => shuttle(1)}
                        title="Avant (L)"
                    >
                        ▶ L
                    </button>
                    <button
                        type="button"
                        onClick={() => step(1)}
                        title="Image suivante (→)"
                    >
                        ▸
                    </button>
                    <button
                        type="button"
                        onClick={() => jumpCut(1)}
                        title="Coupe suivante (↓)"
                    >
                        ⇥
                    </button>
                </div>
                <span className="mono edit-rate">
                    {shownRate === 0
                        ? "Arrêt"
                        : `${shownRate > 0 ? "▶" : "◀"} ${Math.abs(shownRate)}×`}
                </span>
                <fieldset className="edit-buttons" aria-label="Son">
                    <button
                        type="button"
                        aria-pressed={audio === "vf"}
                        onClick={() => setAudio("vf")}
                    >
                        Son VF calée
                    </button>
                    <button
                        type="button"
                        aria-pressed={audio === "vo"}
                        onClick={() => setAudio("vo")}
                    >
                        VO du film
                    </button>
                </fieldset>
            </div>

            <p className="mono edit-readout">
                {current === -1
                    ? "Entre deux parties : la release n'a pas ce passage."
                    : `Partie ${current + 1}/${segments.length} · décalage ${signed(segments[current]?.offset ?? 0)} s`}
            </p>

            <Overview job={job} segments={segments} time={t} seek={seek} />
            <Detail
                segments={segments}
                time={t}
                fps={fps}
                seek={seek}
                duration={refDuration}
            />

            <div
                className="edit-buttons edit-tools"
                role="toolbar"
                aria-label="Montage"
            >
                <button
                    type="button"
                    disabled={!editable}
                    onClick={markIn}
                    title="Début de partie ici (I)"
                >
                    I · début ici
                </button>
                <button
                    type="button"
                    disabled={!editable}
                    onClick={markOut}
                    title="Fin de partie ici (O)"
                >
                    O · fin ici
                </button>
                <button
                    type="button"
                    disabled={!editable}
                    onClick={blade}
                    title="Couper ici (B)"
                >
                    B · couper
                </button>
                <button
                    type="button"
                    disabled={!editable}
                    onClick={() => nudge(-1)}
                    title="Release une image plus tôt (,)"
                >
                    , release −1 img
                </button>
                <button
                    type="button"
                    disabled={!editable}
                    onClick={() => nudge(1)}
                    title="Release une image plus tard (.)"
                >
                    . release +1 img
                </button>
                <button
                    type="button"
                    disabled={!editable}
                    onClick={remove}
                    title="Retirer la partie (Suppr)"
                >
                    Retirer
                </button>
                <button type="button" onClick={undo} title="Annuler (Ctrl+Z)">
                    ↶
                </button>
                <button
                    type="button"
                    onClick={redo}
                    title="Rétablir (Ctrl+Maj+Z)"
                >
                    ↷
                </button>
            </div>

            <div className="edit-table-wrap">
                <table className="edit-table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Début (film)</th>
                            <th>Fin (film)</th>
                            <th>Décalage (s)</th>
                            <th>Dans la release</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {segments.map((s, i) => (
                            <tr
                                key={s.start}
                                className={
                                    i === current
                                        ? "is-current"
                                        : i === selected
                                          ? "is-selected"
                                          : ""
                                }
                                onClick={() => setSelected(i)}
                            >
                                <td className="mono">{i + 1}</td>
                                <td>
                                    <NumberCell
                                        value={s.start}
                                        disabled={!editable}
                                        label={timecode(s.start, fps)}
                                        onChange={(v) =>
                                            commit(
                                                segments.map((x, j) =>
                                                    j === i
                                                        ? { ...x, start: v }
                                                        : x,
                                                ),
                                            )
                                        }
                                    />
                                </td>
                                <td>
                                    <NumberCell
                                        value={s.end}
                                        disabled={!editable}
                                        label={timecode(s.end, fps)}
                                        onChange={(v) =>
                                            commit(
                                                segments.map((x, j) =>
                                                    j === i
                                                        ? { ...x, end: v }
                                                        : x,
                                                ),
                                            )
                                        }
                                    />
                                </td>
                                <td>
                                    <NumberCell
                                        value={s.offset}
                                        disabled={!editable}
                                        label={`${signed(s.offset / frame)} img`}
                                        onChange={(v) =>
                                            commit(
                                                segments.map((x, j) =>
                                                    j === i
                                                        ? { ...x, offset: v }
                                                        : x,
                                                ),
                                            )
                                        }
                                    />
                                </td>
                                <td className="mono muted">
                                    {timecode(
                                        Math.max(
                                            0,
                                            (s.start - s.offset) * speed,
                                        ),
                                        fps,
                                    )}{" "}
                                    →{" "}
                                    {timecode(
                                        Math.max(0, (s.end - s.offset) * speed),
                                        fps,
                                    )}
                                </td>
                                <td>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setRate(0);
                                            seek(s.start + 0.25 / fps);
                                        }}
                                    >
                                        Aller
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <section className="edit-apply">
                <fieldset className="edit-buttons" disabled={!editable}>
                    <legend className="muted">
                        Passages absents de la release ({gaps.toFixed(1)} s)
                    </legend>
                    <button
                        type="button"
                        aria-pressed={fill === "vo"}
                        onClick={() => setFill("vo")}
                    >
                        VO du film
                    </button>
                    <button
                        type="button"
                        aria-pressed={fill === "silence"}
                        onClick={() => setFill("silence")}
                    >
                        Silence
                    </button>
                </fieldset>
                <div className="edit-actions">
                    <button
                        type="button"
                        disabled={!editable || !changed}
                        onClick={() => commit(job.plan ?? job.proposed)}
                    >
                        Revenir à {job.plan ? "l'envoi" : "la proposition"}
                    </button>
                    {job.plan && (
                        <button
                            type="button"
                            disabled={!editable}
                            onClick={() => commit(job.proposed)}
                        >
                            Proposition d'origine
                        </button>
                    )}
                    <button
                        type="button"
                        className="edit-primary"
                        disabled={!editable || busy || segments.length === 0}
                        onClick={() =>
                            act(
                                "/api/edits/place",
                                { tmdbId: job.tmdbId, segments, fill },
                                "Calage envoyé : le PC prépare le fichier.",
                            )
                        }
                    >
                        Caler la VF ({segments.length}{" "}
                        {segments.length > 1 ? "parties" : "partie"})
                    </button>
                    <button
                        type="button"
                        disabled={!editable || busy}
                        onClick={() => {
                            if (
                                window.confirm(
                                    "Écarter cette release ? Son téléchargement et les aperçus seront supprimés.",
                                )
                            )
                                void act(
                                    "/api/requests/mux/discard",
                                    { key: String(job.tmdbId) },
                                    "Release écartée.",
                                );
                        }}
                    >
                        Écarter
                    </button>
                </div>
                {message && (
                    <p role="status" className="edit-message">
                        {message}
                    </p>
                )}
            </section>

            <details className="edit-help">
                <summary>Raccourcis</summary>
                <dl>
                    <dt>J · K · L</dt>
                    <dd>
                        Arrière, stop, avant ; J ou L encore : 2×, 4×, 8×, 16×
                    </dd>
                    <dt>K + J / L</dt>
                    <dd>Une image, K maintenu</dd>
                    <dt>Espace</dt>
                    <dd>Lecture / arrêt</dd>
                    <dt>← →</dt>
                    <dd>Une image ; Maj : une seconde</dd>
                    <dt>↑ ↓</dt>
                    <dd>Coupe précédente / suivante</dd>
                    <dt>I · O</dt>
                    <dd>Début / fin de partie à la tête de lecture</dd>
                    <dt>B</dt>
                    <dd>Couper la partie à la tête de lecture</dd>
                    <dt>, · . (ou Alt + ← →)</dt>
                    <dd>
                        Release une image plus tôt / plus tard ; Alt + Maj : 10
                    </dd>
                    <dt>Suppr</dt>
                    <dd>
                        Retirer la partie : le passage prend la VO ou le silence
                    </dd>
                    <dt>A</dt>
                    <dd>Son VF calée / VO</dd>
                    <dt>Ctrl + Z · Ctrl + Maj + Z</dt>
                    <dd>Annuler / rétablir</dd>
                </dl>
            </details>
        </>
    );
};

// A value in seconds, typed in; applied on Enter or leaving the field.
const NumberCell = ({
    value,
    label,
    disabled,
    onChange,
}: {
    value: number;
    label: string;
    disabled: boolean;
    onChange: (value: number) => void;
}) => {
    const [text, setText] = useState(value.toFixed(3));
    useEffect(() => setText(value.toFixed(3)), [value]);
    const apply = () => {
        const parsed = Number(text.replace(",", "."));
        if (Number.isFinite(parsed) && ms(parsed) !== ms(value))
            onChange(parsed);
        else setText(value.toFixed(3));
    };
    return (
        <label className="edit-cell">
            <input
                inputMode="decimal"
                value={text}
                disabled={disabled}
                onChange={(e) => setText(e.target.value)}
                onBlur={apply}
                onKeyDown={(e) => {
                    if (e.key === "Enter")
                        (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") {
                        setText(value.toFixed(3));
                        (e.target as HTMLInputElement).blur();
                    }
                }}
            />
            <span className="mono muted">{label}</span>
        </label>
    );
};

const usePointerSeek = (
    toTime: (x: number, width: number) => number,
    seek: (t: number) => void,
) => {
    const dragging = useRef(false);
    const at = (e: ReactPointerEvent<SVGSVGElement>) => {
        const box = e.currentTarget.getBoundingClientRect();
        seek(toTime(e.clientX - box.left, box.width));
    };
    return {
        onPointerDown: (e: ReactPointerEvent<SVGSVGElement>) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            at(e);
        },
        onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => {
            if (dragging.current) at(e);
        },
        onPointerUp: () => {
            dragging.current = false;
        },
    };
};

// The whole film: each 120 s window's measured offset, the parts as placed,
// what the release lacks hatched.
const Overview = ({
    job,
    segments,
    time,
    seek,
}: {
    job: EditJobView;
    segments: Segments;
    time: number;
    seek: (t: number) => void;
}) => {
    const W = 1000;
    const H = 120;
    const duration = job.refDuration;
    const offsets = [
        ...job.fits.map((f) => f.offsetSeconds),
        ...segments.map((s) => s.offset),
    ];
    const low = Math.min(...offsets, 0) - 2;
    const high = Math.max(...offsets, 0) + 2;
    const x = (t: number) => (t / duration) * W;
    const y = (o: number) => H - 8 - ((o - low) / (high - low)) * (H - 16);
    const pointer = usePointerSeek(
        (px, width) => (px / width) * duration,
        seek,
    );
    const marks = Array.from(
        { length: Math.floor(duration / 600) + 1 },
        (_, i) => i * 600,
    );
    return (
        <figure className="edit-overview">
            <svg
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="none"
                role="img"
                aria-label="Décalage mesuré le long du film, et les parties placées"
                {...pointer}
            >
                <defs>
                    <pattern
                        id="edit-hatch"
                        width="6"
                        height="6"
                        patternUnits="userSpaceOnUse"
                        patternTransform="rotate(45)"
                    >
                        <line
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="6"
                            className="edit-hatch-line"
                        />
                    </pattern>
                </defs>
                {marks.map((m) => (
                    <line
                        key={m}
                        x1={x(m)}
                        x2={x(m)}
                        y1={0}
                        y2={H}
                        className="edit-grid"
                    />
                ))}
                {segments.map((s, i) => {
                    const gapFrom = segments[i - 1]?.end ?? 0;
                    return s.start - gapFrom > 0.01 ? (
                        <rect
                            key={`gap-${s.start}`}
                            x={x(gapFrom)}
                            width={Math.max(1.5, x(s.start) - x(gapFrom))}
                            y={0}
                            height={H}
                            fill="url(#edit-hatch)"
                            className="edit-gap-band"
                        />
                    ) : null;
                })}
                {job.fits.map((f) => (
                    <line
                        key={f.at}
                        x1={x(f.at)}
                        x2={x(f.at + 120)}
                        y1={y(f.offsetSeconds)}
                        y2={y(f.offsetSeconds)}
                        className="edit-fit"
                        style={{ opacity: Math.max(0.2, Math.min(1, f.r)) }}
                    />
                ))}
                {segments.map((s) => (
                    <line
                        key={s.start}
                        x1={x(s.start)}
                        x2={x(s.end)}
                        y1={y(s.offset)}
                        y2={y(s.offset)}
                        className="edit-part"
                    />
                ))}
                <line
                    x1={x(time)}
                    x2={x(time)}
                    y1={0}
                    y2={H}
                    className="edit-playhead"
                />
            </svg>
            <figcaption className="mono muted">
                <span>
                    Gris : mesuré par fenêtre de 2 min · vert : parties placées
                    · hachures : absent de la release
                </span>
                <span>
                    {signed(low)} s ↔ {signed(high)} s
                </span>
            </figcaption>
        </figure>
    );
};

// Twenty seconds around the playhead, a tick a second: where a cut sits to
// the frame.
const Detail = ({
    segments,
    time,
    fps,
    seek,
    duration,
}: {
    segments: Segments;
    time: number;
    fps: number;
    seek: (t: number) => void;
    duration: number;
}) => {
    const W = 1000;
    const H = 44;
    const span = 20;
    const from = time - span / 2;
    const x = (t: number) => ((t - from) / span) * W;
    const pointer = usePointerSeek(
        (px, width) =>
            Math.max(0, Math.min(duration, from + (px / width) * span)),
        seek,
    );
    const ticks = Array.from(
        { length: span + 2 },
        (_, i) => Math.floor(from) + i,
    );
    return (
        <figure className="edit-detail">
            <svg
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="none"
                role="img"
                aria-label="Les parties autour de la tête de lecture"
                {...pointer}
            >
                <rect
                    x={0}
                    y={10}
                    width={W}
                    height={20}
                    fill="url(#edit-hatch)"
                    className="edit-gap-band"
                />
                {segments
                    .filter((s) => s.end > from && s.start < from + span)
                    .map((s) => (
                        <rect
                            key={s.start}
                            x={Math.max(0, x(s.start))}
                            width={Math.max(
                                0,
                                Math.min(W, x(s.end)) - Math.max(0, x(s.start)),
                            )}
                            y={10}
                            height={20}
                            className={`edit-part-block ${segments.indexOf(s) % 2 ? "is-odd" : ""}`}
                        />
                    ))}
                {segments
                    .flatMap((s) => [s.start, s.end])
                    .filter((c) => c > from && c < from + span)
                    .map((c) => (
                        <line
                            key={`cut-${c}`}
                            x1={x(c)}
                            x2={x(c)}
                            y1={4}
                            y2={36}
                            className="edit-cut"
                        />
                    ))}
                {ticks
                    .filter((t) => t >= 0 && t <= duration)
                    .map((t) => (
                        <line
                            key={t}
                            x1={x(t)}
                            x2={x(t)}
                            y1={t % 5 === 0 ? 32 : 36}
                            y2={H}
                            className="edit-tick"
                        />
                    ))}
                <line
                    x1={W / 2}
                    x2={W / 2}
                    y1={0}
                    y2={H}
                    className="edit-playhead"
                />
            </svg>
            <figcaption className="mono muted">
                ±10 s · une graduation par seconde ·{" "}
                {Math.round(fps * 1000) / 1000} img/s
            </figcaption>
        </figure>
    );
};
