// A whole Blu-ray turned into clean 1080p files (docs/features/brdisk-encode.md).
// Pure: which release passes but for being a disc, which of a disc's playlists
// are worth looking at, what to call what comes out, how ffmpeg encodes it, and
// whether the result is right. BrDisc runs the jobs, scripts/brdisk.ts reads the
// disc and encodes on the PC.

import type { Release } from "./frenchMux";

// A single-layer disc is 25 GB, a dual-layer 50; past 60 there's more than one.
export const MAX_DISC_SIZE = 60 * 2 ** 30;
// And under 15 GB it isn't a disc at all: Usenet carries placeholder posts of a
// few megabytes that Radarr still parses as BR-DISK, and the smallest-first
// tiebreak below would put one ahead of every real disc (Sonic the Hedgehog 2,
// 2026-11-10: a 9.6 MB "Full.BD.UHD" taken over the real ones).
export const MIN_DISC_SIZE = 15 * 2 ** 30;
const MIN_SEEDERS = 3;

// Radarr's own verdict decides, as for the 4K downscale. Two rejections are
// ours to fix: the disc itself, which we encode, and a cutoff already met,
// which only says the library has the film -- the premise of a French request.
// A size rejection is the quality's own limit, which our cap replaces.
const DISC_ONLY =
    /^BR-DISK is not wanted in profile$|^Existing file meets cutoff|is larger than maximum allowed/;
const NOT_WANTED_DISC = /^BR-DISK is not wanted in profile$/;

// Radarr calls a UHD disc BR-DISK too, and only the title says which it is.
// A 4K disc is 3840x2160 HDR, so none of this holds: no scaler, no tone
// mapping, and `checkFeature` would turn the encode down after hours of work
// (Sonic the Hedgehog 2's "Full.BD.UHD-66.1" was picked up on the first pass,
// 2026-11-10). The server doesn't want 4K anyway.
const UHD_TAG = /\b(2160p|4k|uhd|uhd-?\d+)\b/i;
const words = (title: string) => title.replace(/[._]/g, " ");

export const isUhdDisc = (title: string) => UHD_TAG.test(words(title));

export const passesButForDisc = (release: Release): boolean => {
    const rejections = release.rejections ?? [];
    return (
        release.quality === "BR-DISK" &&
        !isUhdDisc(release.title) &&
        rejections.some((r) => NOT_WANTED_DISC.test(r)) &&
        rejections.every((r) => DISC_ONLY.test(r))
    );
};

// The disc to fetch, or null. A real 1080p disc first of all -- a post too
// small to hold one, or a 4K disc this can't encode, is not a candidate at any
// score. Then the profile's own preference (its custom format score), then
// Usenet, which doesn't depend on anyone seeding, then the smallest of what's
// left: a disc is big enough without taking the biggest.
export const pickDiscRelease = (
    releases: ReadonlyArray<Release>,
    movieId: number,
    tried: ReadonlyArray<string>,
    protocols: ReadonlyArray<string>,
): Release | null =>
    releases
        .filter(
            (r) =>
                r.mappedMovieId === movieId &&
                !tried.includes(r.title) &&
                protocols.includes(r.protocol) &&
                r.url !== null &&
                r.size >= MIN_DISC_SIZE &&
                r.size <= MAX_DISC_SIZE &&
                (r.protocol !== "torrent" || (r.seeders ?? 0) >= MIN_SEEDERS) &&
                passesButForDisc(r),
        )
        .sort(
            (a, b) =>
                (b.customFormatScore ?? 0) - (a.customFormatScore ?? 0) ||
                (a.protocol === "usenet" ? 0 : 1) -
                    (b.protocol === "usenet" ? 0 : 1) ||
                a.size - b.size,
        )[0] ?? null;

// `BDMV/PLAYLIST/00800.mpls` is the bluray protocol's playlist 800. Sorted, so
// a disc is always read in the same order and two runs agree.
const MPLS = /^(\d{5})\.mpls$/i;

export const playlistNumbers = (
    files: ReadonlyArray<string>,
): ReadonlyArray<number> =>
    [
        ...new Set(
            files.flatMap((f) => {
                const match = MPLS.exec(f);
                return match ? [Number(match[1])] : [];
            }),
        ),
    ].sort((a, b) => a - b);

// A release carries the disc either as a folder, with `BDMV/` at its root or
// one level down, or as a single image. ffmpeg reads both the same way --
// libbluray opens a UDF image through libudfread, so nothing has to be
// mounted and the worker needs no privileges -- and only finding the disc and
// listing its playlists differ (Notorious, 2026-11-10: the only French
// release there is came as a 41 GB .iso).
const DISC_IMAGE = /\.(iso|img)$/i;

export const isDiscImage = (name: string) => DISC_IMAGE.test(name.trim());

// A disc image's table of contents, as `7z l -slt` prints it: one `Path = …`
// a file, the image's own path first. 7-Zip is what reads it, rather than
// libarchive, which only knows an image's ISO 9660 side and lists a BD-ROM's
// UDF as empty (checked on Notorious's image, 2026-11-10).
const LISTED_PATH = /^Path = (.+)$/;

export const listedPaths = (
    lines: ReadonlyArray<string>,
): ReadonlyArray<string> =>
    lines.flatMap((line) => {
        const match = LISTED_PATH.exec(line.trimEnd());
        return match?.[1] === undefined ? [] : [match[1]];
    });

// The playlists of an image's table of contents, as `playlistNumbers` reads a
// folder's own entries. A listing gives whole paths -- `BDMV/PLAYLIST/00800.
// MPLS`, sometimes `./BDMV/…`, upper case as a disc writes it -- so the
// playlist's own name is what's taken out of each. The disc's own backup copy
// of every playlist, under `BDMV/BACKUP/`, is left out: it would double each
// one.
const IN_PLAYLIST_DIR = /(?:^|\/)BDMV\/PLAYLIST\/([^/]+)$/i;

export const playlistNumbersInListing = (
    paths: ReadonlyArray<string>,
): ReadonlyArray<number> =>
    playlistNumbers(
        paths.flatMap((path) => {
            const match = IN_PLAYLIST_DIR.exec(path.trim());
            return match?.[1] === undefined ? [] : [match[1]];
        }),
    );

export interface DiscStream {
    readonly index: number;
    readonly type: string;
    readonly codec: string;
    readonly channels: number | null;
    readonly language: string | null;
    readonly width: number | null;
    readonly height: number | null;
}

export interface DiscTitle {
    readonly playlist: number;
    readonly durationSeconds: number;
    readonly streams: ReadonlyArray<DiscStream>;
}

// biome-ignore lint/suspicious/noExplicitAny: raw ffprobe JSON
export const parseTitle = (playlist: number, json: any): DiscTitle => ({
    playlist,
    durationSeconds: Number(json.format?.duration ?? 0),
    // biome-ignore lint/suspicious/noExplicitAny: raw ffprobe JSON
    streams: (json.streams ?? []).map((s: any) => ({
        index: Number(s.index),
        type: String(s.codec_type ?? ""),
        codec: String(s.codec_name ?? ""),
        channels: typeof s.channels === "number" ? s.channels : null,
        language:
            typeof s.tags?.language === "string" && s.tags.language !== "und"
                ? String(s.tags.language)
                : null,
        width: typeof s.width === "number" ? s.width : null,
        height: typeof s.height === "number" ? s.height : null,
    })),
});

// ffmpeg's bluray protocol exposes the transport stream without the audio
// languages stored in the playlist. libbluray's own title listing has them.
export const playlistAudioLanguages = (
    listing: string,
): ReadonlyMap<number, ReadonlyArray<string | null>> => {
    const languages = new Map<number, ReadonlyArray<string | null>>();
    let playlist: number | null = null;
    for (const line of listing.split("\n")) {
        const title = /\(playlist: (\d+)\.mpls\)/.exec(line);
        if (title?.[1] !== undefined) playlist = Number(title[1]);
        const audio = /^\s*AUD:\s*(.*)$/.exec(line);
        if (playlist !== null && audio?.[1] !== undefined) {
            languages.set(
                playlist,
                audio[1]
                    .trim()
                    .split(/\s+/)
                    .map((code) =>
                        /^[a-z]{3}$/.test(code) && code !== "und" ? code : null,
                    ),
            );
        }
    }
    return languages;
};

export const playlistDurations = (
    listing: string,
): ReadonlyMap<number, number> => {
    const durations = new Map<number, number>();
    for (const line of listing.split("\n")) {
        const match =
            /duration:\s+(\d+):(\d+):(\d+).*\(playlist:\s+(\d+)\.mpls\)/.exec(
                line,
            );
        if (match)
            durations.set(
                Number(match[4]),
                Number(match[1]) * 3600 +
                    Number(match[2]) * 60 +
                    Number(match[3]),
            );
    }
    return durations;
};

export const withAudioLanguages = (
    title: DiscTitle,
    languages: ReadonlyArray<string | null> | undefined,
): DiscTitle => {
    const audio = title.streams.filter((s) => s.type === "audio");
    // Never shift labels onto the wrong streams when the two readers differ.
    if (languages === undefined || languages.length !== audio.length)
        return title;
    let at = 0;
    return {
        ...title,
        streams: title.streams.map((stream) => {
            if (stream.type !== "audio") return stream;
            const language = languages[at++];
            return { ...stream, language: stream.language ?? language ?? null };
        }),
    };
};

// Shorter than this and it's a logo, a menu loop or a warning card.
export const MIN_EXTRA_SECONDS = 60;
// A feature film, as against a long featurette.
export const MIN_FEATURE_SECONDS = 60 * 60;
// A disc carries the same title under many playlists -- the feature alone, the
// feature with its intro, a "play all" of the extras. Two of the same length
// to the second are the same thing: keep the lowest playlist, which is the
// plainest.
const SAME_SECONDS = 1;

export const dedupeTitles = (
    titles: ReadonlyArray<DiscTitle>,
): ReadonlyArray<DiscTitle> => {
    const kept: DiscTitle[] = [];
    for (const title of [...titles].sort((a, b) => a.playlist - b.playlist)) {
        const same = kept.some(
            (k) =>
                Math.abs(k.durationSeconds - title.durationSeconds) <=
                SAME_SECONDS,
        );
        if (!same) kept.push(title);
    }
    return kept;
};

// What could be the film: long enough, and with a picture. The longest first,
// so a disc whose feature can't be told from its audio still starts with the
// likeliest.
export const featureCandidates = (
    titles: ReadonlyArray<DiscTitle>,
): ReadonlyArray<DiscTitle> =>
    titles
        .filter(
            (t) =>
                t.durationSeconds >= MIN_FEATURE_SECONDS &&
                t.streams.some((s) => s.type === "video"),
        )
        .sort((a, b) => b.durationSeconds - a.durationSeconds);

// A box set's disc can carry hours of extras, and the library is not the place
// to find that out.
export const MAX_EXTRAS = 20;
export const MAX_EXTRAS_BYTES = 10 * 2 ** 30;

// Everything that isn't the film and isn't a scrap, longest first: if the cap
// cuts the list short, it keeps the ones worth watching. Nothing of an hour or
// more: that is a feature, and on a box set's disc it is the other film (the
// Notorious disc's 97 minutes were filed as its first extra, 2026-11-10).
export const extraTitles = (
    titles: ReadonlyArray<DiscTitle>,
    feature: DiscTitle,
): ReadonlyArray<DiscTitle> =>
    titles
        .filter(
            (t) =>
                t.playlist !== feature.playlist &&
                t.durationSeconds >= MIN_EXTRA_SECONDS &&
                t.durationSeconds < feature.durationSeconds &&
                t.durationSeconds < MIN_FEATURE_SECONDS &&
                t.streams.some((s) => s.type === "video"),
        )
        .sort((a, b) => b.durationSeconds - a.durationSeconds)
        .slice(0, MAX_EXTRAS);

// "Notorious (1946) - 03 - 12m.mkv". A BDMV says nothing about what an extra
// is, so its place in the list and its runtime are all a viewer can be told.
export const extraName = (
    film: string,
    rank: number,
    durationSeconds: number,
): string => {
    const minutes = Math.max(1, Math.round(durationSeconds / 60));
    return `${film} - ${String(rank).padStart(2, "0")} - ${minutes}m.mkv`;
};

// Plex reads a Featurettes folder in a film's own folder as its local extras,
// and Radarr's rescan leaves the folder alone.
export const EXTRAS_DIR = "Featurettes";

const FRENCH = new Set(["fre", "fra", "fr"]);

// The film's languages: French, and the one it was made in. Everything else a
// disc carries -- Spanish, Portuguese -- is dropped. Never guess that the
// first untagged track is the main mix: Notorious's first two are German.
export const audioToKeep = (
    streams: ReadonlyArray<DiscStream>,
    original: string | null,
): ReadonlyArray<number> => {
    const audio = streams.filter((s) => s.type === "audio");
    const wanted = audio.filter(
        (s) =>
            s.language !== null &&
            (FRENCH.has(s.language) ||
                (original !== null && s.language === original)),
    );
    return wanted.map((s) => audio.findIndex((a) => a.index === s.index));
};

// PGS in the same two languages; an untagged one is anyone's guess, so it goes.
export const subtitlesToKeep = (
    streams: ReadonlyArray<DiscStream>,
    original: string | null,
): ReadonlyArray<number> => {
    const subs = streams.filter((s) => s.type === "subtitle");
    return subs.flatMap((s, i) =>
        s.language !== null &&
        (FRENCH.has(s.language) ||
            (original !== null && s.language === original))
            ? [i]
            : [],
    );
};

// A Blu-ray's audio is lossless PCM, DTS-HD or TrueHD, or a DTS at 1.5 Mbps,
// and often 5.1: a stereo DTS alone costs 1.1 GB for a film. The server is
// listened to in stereo, so every track becomes Opus stereo at 128k, about
// 95 MB for 100 minutes. Only a stereo Opus is already that and is copied.
export const OPUS_BITRATE = "128k";

export const reencodesAudio = (
    codec: string,
    channels: number | null,
): boolean => !(codec === "opus" && channels !== null && channels <= 2);

export const FEATURE_CRF = 20;
export const FEATURE_PRESET = "medium";
export const EXTRA_CQ = 26;

const NVENC = (cq: number) => [
    "-c:v",
    "hevc_nvenc",
    "-preset",
    "p5",
    "-tune",
    "hq",
    "-rc",
    "vbr",
    "-cq",
    String(cq),
    "-b:v",
    "0",
    "-profile:v",
    "main10",
    "-pix_fmt",
    "p010le",
];

// A Blu-ray is already 1920x1080 BT.709, so there's nothing to scale and
// nothing to tone-map: only the codec changes. An interlaced disc is woven
// back with bwdif at the same frame rate, which a film on Blu-ray shouldn't
// need -- the job says so when it happens.
export const featureArgs = (
    disc: string,
    playlist: number,
    output: string,
    title: DiscTitle,
    original: string | null,
    interlaced: boolean,
): ReadonlyArray<string> => {
    const audio = audioToKeep(title.streams, original);
    const subs = subtitlesToKeep(title.streams, original);
    const streams = title.streams.filter((s) => s.type === "audio");
    return [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-playlist",
        String(playlist),
        "-i",
        `bluray:${disc}`,
        ...(interlaced ? ["-vf", "bwdif=mode=send_frame"] : []),
        "-map",
        "0:v:0",
        ...audio.flatMap((i) => ["-map", `0:a:${i}`]),
        ...subs.flatMap((i) => ["-map", `0:s:${i}`]),
        "-map_chapters",
        "0",
        "-c:v",
        "libx265",
        "-preset",
        FEATURE_PRESET,
        "-crf",
        String(FEATURE_CRF),
        "-pix_fmt",
        "yuv420p10le",
        "-x265-params",
        "pools=16:frame-threads=4:log-level=error",
        "-c:a",
        "copy",
        ...audio.flatMap((i, at) => {
            const language = streams[i]?.language;
            return language == null
                ? []
                : [`-metadata:s:a:${at}`, `language=${language}`];
        }),
        ...audio.flatMap((i, at) => {
            const track = streams[i];
            if (
                track === undefined ||
                !reencodesAudio(track.codec, track.channels)
            ) {
                return [];
            }
            return [
                `-c:a:${at}`,
                "libopus",
                `-b:a:${at}`,
                OPUS_BITRATE,
                `-ac:a:${at}`,
                "2",
            ];
        }),
        "-c:s",
        "copy",
        "-f",
        "matroska",
        output,
    ];
};

// Bonuses, not the film: one stereo track, no subtitles, a cheaper preset.
export const extraArgs = (
    disc: string,
    playlist: number,
    output: string,
): ReadonlyArray<string> => [
    "-nostdin",
    "-v",
    "error",
    "-y",
    "-playlist",
    String(playlist),
    "-i",
    `bluray:${disc}`,
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    ...NVENC(EXTRA_CQ),
    "-c:a",
    "ac3",
    "-b:a",
    "192k",
    "-ac",
    "2",
    "-f",
    "matroska",
    output,
];

export const MAX_DURATION_GAP_SECONDS = 2;

// What came out has the last word, as for the downscale: HEVC, no bigger than
// 1080p, as long as the title, smaller than it, and carrying what was asked
// for.
export const checkFeature = (
    title: DiscTitle,
    wanted: { readonly audio: number; readonly subtitles: number },
    output: DiscTitle,
    outputBytes: number,
    titleBytes: number,
): string | null => {
    const video = output.streams.find((s) => s.type === "video");
    if (video === undefined) return "aucune piste vidéo";
    if (video.codec !== "hevc") return `vidéo en ${video.codec}, pas en HEVC`;
    if ((video.width ?? 0) > 1920 || (video.height ?? 0) > 1080) {
        return `vidéo en ${video.width}x${video.height}`;
    }
    const gap = Math.abs(output.durationSeconds - title.durationSeconds);
    if (gap > MAX_DURATION_GAP_SECONDS) {
        return `durée ${output.durationSeconds} s contre ${title.durationSeconds} s`;
    }
    const audio = output.streams.filter((s) => s.type === "audio").length;
    if (audio < wanted.audio) {
        return `${audio} piste(s) audio sur ${wanted.audio}`;
    }
    const subs = output.streams.filter((s) => s.type === "subtitle").length;
    if (subs < wanted.subtitles) {
        return `${subs} sous-titre(s) sur ${wanted.subtitles}`;
    }
    if (titleBytes > 0 && outputBytes >= titleBytes) {
        return "l'encodage est plus gros que le disque";
    }
    return null;
};

export type BrDiskResult =
    | {
          readonly kind: "ready";
          readonly feature: string;
          readonly playlist: number;
          readonly extras: ReadonlyArray<string>;
          readonly interlaced: boolean;
          readonly seconds: number;
      }
    | { readonly kind: "refused"; readonly reason: string };

export const BRDISK_STATES = [
    "downloading",
    "encoding",
    "placing",
    // encoded, the extras in the library, the film waiting for an admin
    "ready",
    "refused",
    "failed",
    "done",
] as const;
export type BrDiskState = (typeof BRDISK_STATES)[number];

export interface BrDiskJob {
    readonly tmdbId: number;
    readonly manual?: boolean;
    readonly title: string;
    readonly release: string;
    readonly nzoId: string | null;
    readonly tried: ReadonlyArray<string>;
    readonly progress: number;
    readonly progressAt: Date;
    readonly state: BrDiskState;
    readonly note: string | null;
    // the encoded feature, as the bot's container sees it
    readonly feature: string | null;
    readonly extras: ReadonlyArray<string>;
    readonly misses: number;
    readonly at: Date;
}
