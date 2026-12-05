// A prepared French file's tracks (docs/features/french-audio-mux.md,
// "Pistes"): played on #/encodages/pistes before it replaces the film, each
// audio one heard over the picture, each text subtitle read on it, and the
// ones an admin unticks left out of the swap. A release's second French
// track can be the audio description; nothing in its tags says so, an ear
// does. Pure: what ffprobe says, what the page's player is sent, what may
// be kept, and how ffmpeg leaves the rest out.

export type TrackKind = "video" | "audio" | "subtitle" | "other";

export interface MuxTrack {
    // the stream's index in the file, as ffmpeg maps it (0:N)
    readonly index: number;
    readonly kind: TrackKind;
    readonly codec: string | null;
    // ffprobe's: "High", "Main 10"; and its level (H.264 41, HEVC 123)
    readonly profile: string | null;
    readonly level: number | null;
    readonly language: string | null;
    readonly title: string | null;
    readonly channels: number | null;
    readonly width: number | null;
    readonly height: number | null;
    readonly default: boolean;
    readonly forced: boolean;
}

const text = (value: unknown) =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : null;
const count = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;

// `ffprobe -show_streams -show_format -of json`.
export const tracksOfProbe = (
    probe: unknown,
): { readonly duration: number | null; readonly tracks: MuxTrack[] } => {
    const root = (probe ?? {}) as {
        streams?: unknown;
        format?: { duration?: unknown };
    };
    const streams = Array.isArray(root.streams) ? root.streams : [];
    const duration = Number(root.format?.duration);
    return {
        duration: Number.isFinite(duration) && duration > 0 ? duration : null,
        tracks: streams.flatMap((raw) => {
            const s = (raw ?? {}) as Record<string, unknown>;
            const index = count(s.index);
            if (index === null) return [];
            const tags = (s.tags ?? {}) as Record<string, unknown>;
            const disposition = (s.disposition ?? {}) as Record<
                string,
                unknown
            >;
            // a cover picture is a "video" stream too, and not a track
            const picture = disposition.attached_pic === 1;
            const kind: TrackKind =
                s.codec_type === "video" && !picture
                    ? "video"
                    : s.codec_type === "audio"
                      ? "audio"
                      : s.codec_type === "subtitle"
                        ? "subtitle"
                        : "other";
            return [
                {
                    index,
                    kind,
                    codec: text(s.codec_name),
                    profile: text(s.profile),
                    level: count(s.level),
                    language: text(tags.language),
                    title: text(tags.title),
                    channels: count(s.channels),
                    width: count(s.width),
                    height: count(s.height),
                    default: disposition.default === 1,
                    forced: disposition.forced === 1,
                },
            ];
        }),
    };
};

// The picture's codec as a browser asks about it (MediaSource
// .isTypeSupported), when it's one a browser might play as it is: H.264,
// or HEVC (iPhones, Macs, most recent Android phones). Null: only the
// light picture plays.
export const browserCodec = (t: MuxTrack): string | null => {
    const level = t.level !== null && t.level > 0 ? t.level : null;
    if (t.codec === "h264") {
        const profile =
            t.profile === "High"
                ? "6400"
                : t.profile === "Main"
                  ? "4d40"
                  : t.profile === "Baseline" ||
                      t.profile === "Constrained Baseline"
                    ? "42e0"
                    : null;
        return profile
            ? `avc1.${profile}${(level ?? 41).toString(16).padStart(2, "0")}`
            : null;
    }
    if (t.codec === "hevc") {
        const profile =
            t.profile === "Main"
                ? "1.6"
                : t.profile === "Main 10"
                  ? "2.4"
                  : null;
        return profile ? `hvc1.${profile}.L${level ?? 120}.B0` : null;
    }
    return null;
};

// The light picture: what every browser plays.
export const PROXY_CODEC = "avc1.4d401f";
export const AUDIO_CODEC = "mp4a.40.2";
export const SLICE_SECONDS = 10;

export type Slice =
    | {
          readonly kind: "video";
          readonly mode: "direct" | "proxy";
          // HEVC copied is tagged hvc1, the tag Apple's players want
          readonly hevc: boolean;
          readonly index: number;
          readonly from: number;
      }
    | { readonly kind: "audio"; readonly index: number; readonly from: number };

// ffmpeg writing a few seconds of the film from `from` for the page's
// player (Media Source Extensions): one track, as fragmented MP4 keeping
// the film's own times (-copyts, and frag_discont+delay_moov so the
// fragments say so), so a slice lands where it belongs on the timeline
// and the picture and the sound, fetched apart, meet. The picture is
// copied as it is (from the keyframe before `from`), or made light; the
// sound is made stereo AAC, the one thing every browser plays.
export const sliceArgs = (
    input: string,
    slice: Slice,
    seconds = SLICE_SECONDS,
): ReadonlyArray<string> => {
    const from = Math.max(0, slice.from);
    const fragments =
        "frag_keyframe+empty_moov+default_base_moof+frag_discont+delay_moov";
    const codec =
        slice.kind === "audio"
            ? [
                  "-ac",
                  "2",
                  "-c:a",
                  "aac",
                  "-b:a",
                  "160k",
                  "-frag_duration",
                  "2000000",
              ]
            : slice.mode === "direct"
              ? ["-c:v", "copy", ...(slice.hevc ? ["-tag:v", "hvc1"] : [])]
              : [
                    "-vf",
                    "scale=-2:480,format=yuv420p",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-profile:v",
                    "main",
                    "-level",
                    "3.1",
                    "-crf",
                    "28",
                ];
    return [
        "-hide_banner",
        "-loglevel",
        "error",
        "-copyts",
        "-ss",
        from.toFixed(3),
        "-i",
        input,
        "-to",
        (from + seconds).toFixed(3),
        "-map",
        `0:${slice.index}`,
        ...codec,
        "-f",
        "mp4",
        "-movflags",
        fragments,
        "pipe:1",
    ];
};

// What an admin ticked, if it makes a film: its picture, and something to
// hear. In the file's order; null when it doesn't.
export const keptTracks = (
    tracks: ReadonlyArray<MuxTrack>,
    raw: unknown,
): ReadonlyArray<number> | null => {
    if (!Array.isArray(raw)) return null;
    const known = new Set(tracks.map((t) => t.index));
    const keep = new Set(
        raw.filter((i): i is number => typeof i === "number" && known.has(i)),
    );
    if (keep.size !== raw.length) return null;
    const kept = tracks.filter((t) => keep.has(t.index));
    const whole =
        tracks
            .filter((t) => t.kind === "video")
            .every((t) => keep.has(t.index)) &&
        kept.some((t) => t.kind === "audio");
    return whole ? kept.map((t) => t.index) : null;
};

// The audio that plays first: the one that already did, if kept, else the
// first French one kept, else the first kept.
export const defaultAudio = (
    tracks: ReadonlyArray<MuxTrack>,
    keep: ReadonlyArray<number>,
): number | null => {
    const audio = tracks.filter(
        (t) => t.kind === "audio" && keep.includes(t.index),
    );
    return (
        (
            audio.find((t) => t.default) ??
            audio.find((t) => t.language === "fre" || t.language === "fra") ??
            audio[0]
        )?.index ?? null
    );
};

// ffmpeg writing `output` from `input` with only `keep`, untouched (stream
// copy). `output` is the swap's hidden partial, whose name says nothing of
// its format: the prepared file's does.
export const remuxArgs = (
    input: string,
    output: string,
    tracks: ReadonlyArray<MuxTrack>,
    keep: ReadonlyArray<number>,
): ReadonlyArray<string> => {
    const kept = tracks.filter((t) => keep.includes(t.index));
    const first = defaultAudio(tracks, keep);
    const audio = kept.filter((t) => t.kind === "audio");
    return [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        input,
        ...kept.flatMap((t) => ["-map", `0:${t.index}`]),
        "-map_metadata",
        "0",
        "-map_chapters",
        "0",
        "-c",
        "copy",
        ...audio.flatMap((t, i) => [
            `-disposition:a:${i}`,
            t.index === first ? "default" : "0",
        ]),
        "-f",
        /\.mp4$|\.m4v$/i.test(input) ? "mp4" : "matroska",
        output,
    ];
};

// What a track is, in a line: "VF · fre · eac3 5.1".
export const trackLabel = (t: MuxTrack): string => {
    const layout =
        t.channels === null
            ? null
            : t.channels === 6
              ? "5.1"
              : t.channels === 8
                ? "7.1"
                : t.channels === 2
                  ? "stéréo"
                  : t.channels === 1
                    ? "mono"
                    : `${t.channels} canaux`;
    return [
        t.title,
        t.language,
        t.codec,
        t.kind === "video" && t.width && t.height
            ? `${t.width}×${t.height}`
            : null,
        t.kind === "audio" ? layout : null,
    ]
        .filter((part): part is string => part !== null)
        .join(" · ");
};
