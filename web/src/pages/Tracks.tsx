import { useEffect, useRef, useState } from "react";
import type { MuxTrack } from "../../../src/muxTracks";
import { trackLabel } from "../../../src/muxTracks";
import { applyMux, discardMux } from "../api";
import { resilientFetch } from "../resilient";
import { href } from "../router";
import {
    canStream,
    type PictureMode,
    playsDirect,
    SlicePlayer,
} from "../slicePlayer";
import "./Tracks.css";

// A ready French file before it replaces the film (src/muxTracks.ts), in
// one view that holds on a phone: the film playing, its sounds and
// subtitles switched over the picture, and the tracks kept or left out of
// the swap. The picture goes as it is when the browser plays it, else
// light (web/src/slicePlayer.ts).

interface Probed {
    readonly title: string;
    readonly release: string;
    readonly duration: number | null;
    readonly tracks: ReadonlyArray<MuxTrack>;
    readonly videoCodec: string | null;
}

interface Cue {
    readonly start: number;
    readonly end: number;
    readonly text: string;
}

const KINDS: Record<MuxTrack["kind"], string> = {
    video: "Image",
    audio: "Son",
    subtitle: "Sous-titres",
    other: "Autre",
};

const isPicture = (t: MuxTrack) =>
    t.codec === "hdmv_pgs_subtitle" ||
    t.codec === "dvd_subtitle" ||
    t.codec === "dvb_subtitle";

const LANGUAGES: Record<string, string> = {
    fre: "Français",
    fra: "Français",
    eng: "Anglais",
    ger: "Allemand",
    deu: "Allemand",
    spa: "Espagnol",
    ita: "Italien",
    jpn: "Japonais",
};

// A chip's name: the track's title, else its language.
const chip = (t: MuxTrack) =>
    t.title ??
    (t.language ? (LANGUAGES[t.language] ?? t.language) : `Piste ${t.index}`);

const layout = (t: MuxTrack) =>
    t.channels === 6
        ? "5.1"
        : t.channels === 8
          ? "7.1"
          : t.channels === 2
            ? "stéréo"
            : t.channels === 1
              ? "mono"
              : null;

// The sound heard first: a French one, since that's what is checked.
const firstAudio = (tracks: ReadonlyArray<MuxTrack>) => {
    const audio = tracks.filter((t) => t.kind === "audio");
    return (
        audio.find((t) => t.language === "fre" || t.language === "fra") ??
        audio.find((t) => t.default) ??
        audio[0]
    )?.index;
};

export const TracksPage = ({ tmdbId }: { tmdbId: number }) => {
    const [probed, setProbed] = useState<Probed | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [keep, setKeep] = useState<ReadonlySet<number>>(new Set());
    const [mode, setMode] = useState<PictureMode>("direct");
    const [audio, setAudio] = useState<number | null>(null);
    const [subtitle, setSubtitle] = useState<number | null>(null);
    const [cueState, setCueState] = useState<
        Readonly<Record<number, "loading" | "ready" | "failed">>
    >({});
    const [trouble, setTrouble] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const video = useRef<HTMLVideoElement>(null);
    const player = useRef<SlicePlayer | null>(null);
    const textTracks = useRef(new Map<number, TextTrack>());
    // where the last player was, for the next
    const resume = useRef({ at: 0, playing: false });

    useEffect(() => {
        let gone = false;
        resilientFetch(`/api/mux/tracks?tmdbId=${tmdbId}`)
            .then(async (res) => {
                if (res.status === 404)
                    throw new Error(
                        "Plus de fichier prêt pour ce film : déjà remplacé ou écarté.",
                    );
                if (!res.ok) throw new Error(`Échec (${res.status})`);
                return (await res.json()) as Probed;
            })
            .then((data) => {
                if (gone) return;
                setProbed(data);
                setKeep(new Set(data.tracks.map((t) => t.index)));
                setAudio(firstAudio(data.tracks) ?? null);
                setMode(playsDirect(data.videoCodec) ? "direct" : "proxy");
            })
            .catch((e: Error) => !gone && setError(e.message));
        return () => {
            gone = true;
        };
    }, [tmdbId]);

    // The player, made again when the picture changes mode; where it was
    // and whether it played carry over.
    // biome-ignore lint/correctness/useExhaustiveDependencies: audio is set apart, below
    useEffect(() => {
        const element = video.current;
        if (!probed?.duration || !element || audio === null || !canStream())
            return;
        const { at, playing } = resume.current;
        const made = new SlicePlayer(
            element,
            {
                tmdbId,
                duration: probed.duration,
                mode,
                codec: probed.videoCodec,
            },
            audio,
            (what) => {
                if (what === "picture" && mode === "direct") {
                    setTrouble(
                        "Ce navigateur ne lit pas l'image originale : image allégée.",
                    );
                    setMode("proxy");
                } else
                    setTrouble(
                        what === "picture"
                            ? "L'image ne vient pas. Réessaie dans un moment."
                            : "Le son ne vient pas. Réessaie dans un moment.",
                    );
            },
        );
        player.current = made;
        const carryOn = () => {
            if (at > 0) element.currentTime = at;
            if (playing) element.play().catch(() => undefined);
        };
        element.addEventListener("loadedmetadata", carryOn, { once: true });
        // a picture the browser said it plays, and doesn't
        const failed = () => {
            if (mode === "direct" && element.error) {
                setTrouble(
                    "Ce navigateur ne lit pas l'image originale : image allégée.",
                );
                setMode("proxy");
            }
        };
        element.addEventListener("error", failed);
        return () => {
            element.removeEventListener("error", failed);
            element.removeEventListener("loadedmetadata", carryOn);
            resume.current = {
                at: element.currentTime,
                playing: !element.paused,
            };
            made.close();
            if (player.current === made) player.current = null;
        };
    }, [probed, mode, tmdbId]);

    useEffect(() => {
        if (audio !== null) player.current?.setAudio(audio);
    }, [audio]);

    // A subtitle shown by the browser itself (a text track of cues), so it
    // stays in full screen too.
    const showSubtitle = (index: number | null) => {
        setSubtitle(index);
        for (const [i, track] of textTracks.current)
            track.mode = i === index ? "showing" : "disabled";
        const element = video.current;
        const t = probed?.tracks.find((x) => x.index === index);
        if (index === null || !element || !t || textTracks.current.has(index))
            return;
        if (cueState[index] === "loading") return;
        setCueState((s) => ({ ...s, [index]: "loading" }));
        resilientFetch(`/api/mux/subtitles?tmdbId=${tmdbId}&stream=${index}`)
            .then(async (res) => {
                if (!res.ok) throw new Error();
                return ((await res.json()) as { cues: Cue[] | null }).cues;
            })
            .then((cues) => {
                const track = element.addTextTrack(
                    "subtitles",
                    chip(t),
                    t.language ?? "",
                );
                for (const c of cues ?? [])
                    if (c.end > c.start)
                        track.addCue(new VTTCue(c.start, c.end, c.text));
                textTracks.current.set(index, track);
                setSubtitle((current) => {
                    track.mode = current === index ? "showing" : "disabled";
                    return current;
                });
                setCueState((s) => ({ ...s, [index]: "ready" }));
            })
            .catch(() => setCueState((s) => ({ ...s, [index]: "failed" })));
    };

    if (error)
        return (
            <main className="tracks-page">
                <p className="tracks-back">
                    <a href={href.encodes}>← Encodages</a>
                </p>
                <p className="tracks-error">{error}</p>
            </main>
        );
    if (!probed)
        return (
            <main className="tracks-page">
                <p className="muted">Lecture des pistes…</p>
            </main>
        );

    const audios = probed.tracks.filter((t) => t.kind === "audio");
    const subtitles = probed.tracks.filter((t) => t.kind === "subtitle");
    const direct = playsDirect(probed.videoCodec);
    const audioKept = audios.some((t) => keep.has(t.index));
    const dropped = probed.tracks.length - keep.size;
    const toggle = (index: number) =>
        setKeep((k) => {
            const next = new Set(k);
            if (next.has(index)) next.delete(index);
            else next.add(index);
            return next;
        });
    const act = (go: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        go()
            .then(() => {
                location.hash = href.encodes;
            })
            .catch((e: Error) => {
                setTrouble(e.message);
                setBusy(false);
            });
    };
    const replace = () => {
        if (
            window.confirm(
                dropped > 0
                    ? `Remplacer le fichier de « ${probed.title} », sans ${dropped} piste${dropped > 1 ? "s" : ""} ? L'original est gardé 7 jours.`
                    : `Remplacer le fichier de « ${probed.title} » ? L'original est gardé 7 jours.`,
            )
        )
            act(() =>
                applyMux(
                    String(tmdbId),
                    probed.tracks
                        .filter((t) => keep.has(t.index))
                        .map((t) => t.index),
                ),
            );
    };
    const discard = () => {
        if (
            window.confirm(
                `Écarter la VF préparée pour « ${probed.title} » ? Le prochain essai prendra une autre release.`,
            )
        )
            act(() => discardMux(String(tmdbId)));
    };

    return (
        <main className="tracks-page">
            <header className="tracks-head">
                <p className="tracks-back">
                    <a href={href.encodes}>← Encodages</a>
                </p>
                <h1>{probed.title}</h1>
                <p className="mono muted tracks-release">{probed.release}</p>
            </header>
            <div className="tracks-layout">
                <div className="tracks-player">
                    {canStream() && probed.duration ? (
                        // biome-ignore lint/a11y/useMediaCaption: the film's own subtitles are added as text tracks
                        <video
                            ref={video}
                            controls
                            playsInline
                            preload="auto"
                        />
                    ) : (
                        <p className="tracks-error">
                            Ce navigateur ne sait pas lire ce lecteur.
                        </p>
                    )}
                    {trouble && <p className="tracks-note">{trouble}</p>}
                </div>
                <div className="tracks-side">
                    <section className="tracks-group">
                        <h2>Son</h2>
                        <div className="tracks-chips">
                            {audios.map((t) => (
                                <button
                                    key={t.index}
                                    type="button"
                                    aria-pressed={audio === t.index}
                                    onClick={() => setAudio(t.index)}
                                >
                                    <span>{chip(t)}</span>
                                    <small className="mono">
                                        {[t.language, t.codec, layout(t)]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </small>
                                </button>
                            ))}
                        </div>
                    </section>
                    {subtitles.length > 0 && (
                        <section className="tracks-group">
                            <h2>Sous-titres</h2>
                            <div className="tracks-chips">
                                <button
                                    type="button"
                                    aria-pressed={subtitle === null}
                                    onClick={() => showSubtitle(null)}
                                >
                                    <span>Aucun</span>
                                </button>
                                {subtitles.map((t) => (
                                    <button
                                        key={t.index}
                                        type="button"
                                        aria-pressed={subtitle === t.index}
                                        disabled={isPicture(t)}
                                        onClick={() => showSubtitle(t.index)}
                                    >
                                        <span>{chip(t)}</span>
                                        <small className="mono">
                                            {isPicture(t)
                                                ? "en images, illisible ici"
                                                : cueState[t.index] ===
                                                    "loading"
                                                  ? "lecture…"
                                                  : cueState[t.index] ===
                                                      "failed"
                                                    ? "échec"
                                                    : [
                                                          t.language,
                                                          t.forced
                                                              ? "forcés"
                                                              : null,
                                                      ]
                                                          .filter(Boolean)
                                                          .join(" · ")}
                                        </small>
                                    </button>
                                ))}
                            </div>
                        </section>
                    )}
                    <section className="tracks-group">
                        <h2>Image</h2>
                        <div className="tracks-chips">
                            <button
                                type="button"
                                aria-pressed={mode === "direct"}
                                disabled={!direct}
                                onClick={() => {
                                    setTrouble(null);
                                    setMode("direct");
                                }}
                            >
                                <span>Originale</span>
                                <small className="mono">
                                    {direct ? "telle quelle" : "illisible ici"}
                                </small>
                            </button>
                            <button
                                type="button"
                                aria-pressed={mode === "proxy"}
                                onClick={() => setMode("proxy")}
                            >
                                <span>Allégée</span>
                                <small className="mono">480p, plus léger</small>
                            </button>
                        </div>
                    </section>
                    <section className="tracks-group">
                        <h2>Garder dans le fichier</h2>
                        <ul className="tracks-keep">
                            {probed.tracks.map((t) => (
                                <li key={t.index}>
                                    <label
                                        className={
                                            keep.has(t.index)
                                                ? undefined
                                                : "tracks-keep--dropped"
                                        }
                                    >
                                        <input
                                            type="checkbox"
                                            checked={keep.has(t.index)}
                                            disabled={
                                                t.kind === "video" || busy
                                            }
                                            onChange={() => toggle(t.index)}
                                        />
                                        <span className="mono muted">
                                            {KINDS[t.kind]}
                                        </span>
                                        <span>
                                            {trackLabel(t) ||
                                                `Piste ${t.index}`}
                                        </span>
                                        {t.default && (
                                            <span className="tracks-flag mono">
                                                par défaut
                                            </span>
                                        )}
                                    </label>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            </div>
            <div className="tracks-actions">
                {!audioKept && (
                    <span className="muted">Garde au moins un son.</span>
                )}
                <button type="button" disabled={busy} onClick={discard}>
                    Écarter
                </button>
                <button
                    type="button"
                    className="tracks-go"
                    disabled={busy || !audioKept}
                    onClick={replace}
                >
                    {busy
                        ? "…"
                        : dropped > 0
                          ? `Remplacer, sans ${dropped} piste${dropped > 1 ? "s" : ""}`
                          : "Remplacer le fichier"}
                </button>
            </div>
        </main>
    );
};
