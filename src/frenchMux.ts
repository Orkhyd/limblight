// Adding French audio to a film we keep (docs/features/french-audio-mux.md).
// Pure: which release to fetch and which tracks to compare. FrenchMux runs
// the jobs, scripts/mux-prepare.ts does the heavy work.

import type { EditFit, EditReview } from "./editReview";

export interface Release {
    readonly title: string;
    readonly size: number;
    readonly seeders: number | null;
    readonly protocol: string;
    readonly quality: string;
    readonly languages: ReadonlyArray<string>;
    readonly mappedMovieId: number | null;
    // a magnet, or Prowlarr's link to a magnet, a .torrent or an .nzb
    readonly url: string | null;
    // Radarr's verdict, when it was Radarr that listed it
    readonly approved?: boolean;
    readonly rejections?: ReadonlyArray<string>;
    readonly customFormatScore?: number;
}

// Only the audio is kept, so a big release is just a longer wait.
export const MAX_FILM_SIZE = 15 * 2 ** 30;
// A 1080p season is 30 to 60 GB; this keeps a whole series out.
export const MAX_SEASON_SIZE = 80 * 2 ** 30;
const MIN_SEEDERS = 3;
const FRENCH_TAG = /\b(true)?french\b|\bvf[fiq2]\b|\bfr\b/i;
const MULTI_TAG = /\bmulti\b/i;
// No 4K: the server doesn't want it, whatever else the release has.
const UHD_TAG = /\b(2160p|4k|uhd)\b/i;
const RESOLUTIONS = [1080, 720, 576, 480];
// "Subs.EN.FR": a release name saying French subtitles, not audio
const SUBTITLES_TAG = /\b(multi)?subs?\b/i;
// a whole disc: what Radarr calls BR-DISK, in names Prowlarr doesn't sort
const DISC_TAG = /\b(complete bluray|bdmv|bd(25|50)|iso)\b/i;

const words = (title: string) => title.replace(/[._]/g, " ");

export const saysFrench = (title: string) => FRENCH_TAG.test(words(title));

const isFrench = (release: Release) =>
    saysFrench(release.title) || release.languages.includes("French");

// A release of this film that says it has French audio, by a protocol we can
// fetch. A MULTi first: it also carries the original, so the two can be
// compared original against original. Then Usenet, which doesn't depend on
// anyone seeding, then the best picture up to 1080p, since it may be kept, then
// the smallest.
export const pickRelease = (
    releases: ReadonlyArray<Release>,
    movieId: number,
    tried: ReadonlyArray<string> = [],
    protocols: ReadonlyArray<string> = ["torrent"],
    maxSize = MAX_FILM_SIZE,
): Release | null =>
    releases
        .filter(
            (r) =>
                r.mappedMovieId === movieId &&
                !tried.includes(r.title) &&
                protocols.includes(r.protocol) &&
                r.url !== null &&
                r.size <= maxSize &&
                (r.protocol !== "torrent" || (r.seeders ?? 0) >= MIN_SEEDERS) &&
                r.quality !== "BR-DISK" &&
                !SUBTITLES_TAG.test(words(r.title)) &&
                !DISC_TAG.test(words(r.title)) &&
                !UHD_TAG.test(words(r.title)) &&
                isFrench(r),
        )
        .sort((a, b) => {
            const multi = (r: Release) =>
                MULTI_TAG.test(words(r.title)) ? 0 : 1;
            const usenet = (r: Release) => (r.protocol === "usenet" ? 0 : 1);
            const resolution = (r: Release) => {
                const at = RESOLUTIONS.findIndex((height) =>
                    words(r.title).includes(`${height}p`),
                );
                return at === -1 ? RESOLUTIONS.length : at;
            };
            return (
                multi(a) - multi(b) ||
                usenet(a) - usenet(b) ||
                resolution(a) - resolution(b) ||
                a.size - b.size
            );
        })[0] ?? null;

// Accents and punctuation aside: "Les.Enchaines.1946" is "Les Enchaînés".
export const plain = (text: string) =>
    text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

// Whether a release found by name is this film. Prowlarr knows nothing of
// films, so it takes the whole title and the year, a year off at most: a
// release is often dated by its country's release. A longer title of the same
// year still passes: the measuring is what turns another film down.
export const namesFilm = (release: string, title: string, year: number) => {
    const name = ` ${plain(release)} `;
    return (
        name.includes(` ${plain(title)} `) &&
        [year - 1, year, year + 1].some((y) => name.includes(` ${y} `))
    );
};

export interface AudioStream {
    // among the file's audio streams, from 0
    readonly index: number;
    readonly language: string | null;
}

const isFrenchTrack = (s: AudioStream) =>
    s.language === "fre" || s.language === "fra" || s.language === "fr";

export interface TrackChoice {
    // the release's track to add
    readonly french: number;
    // its track to measure against the film's: the same language if it can
    // be told, the French itself otherwise
    readonly measure: number;
    // the film's track to measure it against: its first isn't always the
    // original, Bookish opens on the German
    readonly reference: number;
    // no track says French: only the release's name does
    readonly assumed: boolean;
}

// `film`: the film's own audio streams. A file with no track tagged French
// isn't used, unless it has a single untagged track and its name says French,
// as old rips do: `assumed`, since measuring can't tell a mislabelled track,
// English lines up just as well.
export const chooseTracks = (
    candidate: ReadonlyArray<AudioStream>,
    film: ReadonlyArray<AudioStream>,
    namedFrench = false,
): TrackChoice | null => {
    const french = candidate.find(isFrenchTrack);
    if (french === undefined) {
        const [only] = candidate;
        return namedFrench && only && candidate.length === 1 && !only.language
            ? {
                  french: only.index,
                  measure: only.index,
                  reference: film[0]?.index ?? 0,
                  assumed: true,
              }
            : null;
    }
    const others = candidate.filter((s) => !isFrenchTrack(s));
    // A language both have, English first: it's what most films were made in.
    const shared = [...others]
        .sort(
            (a, b) =>
                Number(b.language === "eng") - Number(a.language === "eng"),
        )
        .find((s) => film.some((f) => f.language === s.language && s.language));
    const original =
        shared ?? others.find((s) => s.language === "eng") ?? others[0];
    const reference = film.find(
        (f) => shared && f.language === shared.language,
    );
    return {
        french: french.index,
        measure: (original ?? french).index,
        reference: (reference ?? film[0])?.index ?? 0,
        assumed: false,
    };
};

export interface VideoInfo {
    readonly codec: string;
    readonly width: number;
    readonly height: number;
    // the whole file's, bits per second: close enough to compare two films
    readonly bitrate: number;
}

// What a bit is worth against h264, roughly.
const CODEC_WORTH: Readonly<Record<string, number>> = {
    hevc: 1.5,
    av1: 2,
    mpeg4: 0.7,
    mpeg2video: 0.5,
};
const MAX_WIDTH = 1920;
const MAX_HEIGHT = 1088;
// Clearly better, or it isn't worth trading the video we know for.
const BETTER_BY = 1.3;

const worth = (v: VideoInfo) => v.bitrate * (CODEC_WORTH[v.codec] ?? 1);

// Whether a release's picture beats the film's: never past 1080p, never
// narrower, and clearly more data for the codec.
export const betterVideo = (film: VideoInfo, release: VideoInfo): boolean =>
    release.width <= MAX_WIDTH &&
    release.height <= MAX_HEIGHT &&
    release.width >= film.width * 0.9 &&
    worth(release) >= worth(film) * BETTER_BY;

// The filter bringing a release's audio to the film's time: `speed` is how much
// faster it plays, `offset` what to add to its timestamps once at the film's
// speed. atempo keeps the voices' pitch as it is, which is the safe side: some
// PAL dubs were pitch-corrected, and undoing that would deepen them.
export const retimeFilter = (speed: number, offset: number) => {
    const tempo = `atempo=${(1 / speed).toFixed(6)}`;
    return offset < 0
        ? `${tempo},atrim=start=${-offset},asetpts=PTS-STARTPTS`
        : `${tempo},adelay=${Math.round(offset * 1000)}:all=1`;
};

export const MUX_STATES = [
    "downloading",
    "preparing",
    "ready",
    "refused",
    "failed",
    // an admin validated it: waiting to swap, swapped, original deleted
    "applying",
    "applied",
    "purged",
    // an admin asked for the original back
    "restoring",
    // another edit of the film, kept until an admin places its parts
    "edit-review",
] as const;
export type MuxState = (typeof MUX_STATES)[number];

export interface MuxJob {
    readonly tmdbId: number;
    readonly title: string;
    readonly release: string;
    // SABnzbd's id for a Usenet download; a torrent goes by the job's tag
    readonly nzoId: string | null;
    // every release fetched so far, this one included
    readonly tried: ReadonlyArray<string>;
    // the ones measured and refused, or turned down by an admin: "Réessayer"
    // skips those, not one that merely failed to download
    readonly rejected: ReadonlyArray<string>;
    // how far the download got, and when it last moved
    readonly progress: number;
    readonly progressAt: Date;
    readonly state: MuxState;
    // why it was refused or failed, or what was measured
    readonly note: string | null;
    readonly offsetSeconds: number | null;
    // the prepared file, as the bot's container sees it
    readonly output: string | null;
    // the film's file it was made from: swapping anything else would lose
    // what changed since
    readonly source: {
        readonly path: string;
        readonly size: number;
    } | null;
    // another edit of the film, kept for an admin to place (src/editReview.ts)
    readonly edit?: EditReview | null;
    // the prepared file's streams an admin kept (src/muxTracks.ts); null or
    // absent: all of them
    readonly keep?: ReadonlyArray<number> | null;
    readonly at: Date;
}

// A release with no seeds left can sit at 7% forever. Long enough for a lone
// seeder to come back for the evening.
export const STALL_MS = 6 * 60 * 60 * 1000;
// One that never started has nothing to come back to: a tracker that's gone,
// seeds that were only an indexer's old count.
export const NEVER_STARTED_MS = 60 * 60 * 1000;

// Whether to give up on the job's torrent; `progress` null: it's gone.
export const isStalled = (
    job: Pick<MuxJob, "progress" | "progressAt">,
    progress: number | null,
    now: Date,
): boolean =>
    progress === null ||
    (progress <= job.progress &&
        now.getTime() - job.progressAt.getTime() >=
            (progress === 0 ? NEVER_STARTED_MS : STALL_MS));

// The prepared file's name in the film's folder: the film's own, so Plex
// still pairs it with the subtitles beside it, in the prepared container.
export const swappedPath = (filmPath: string) =>
    filmPath.replace(/\.[^./]+$/, ".mkv");

export const ORIGINAL_KEPT_MS = 7 * 24 * 60 * 60 * 1000;

// What scripts/mux-prepare.ts answers, on its last line.
export type PrepareResult =
    | {
          readonly kind: "ready";
          readonly offsetSeconds: number;
          readonly residualSeconds: number;
          readonly output: string;
          // measured original against original, not across two languages
          readonly comparedOriginal: boolean;
          // the pictures agree (null: not looked at, or too little to go on)
          readonly imageConfirmed: boolean | null;
          // whose picture the file has: the release's when it's better
          readonly video: "film" | "release";
          // the audio had to be slowed or sped up, and re-encoded
          readonly resampled: boolean;
          // French by the release's name, no track says so
          readonly assumedFrench: boolean;
      }
    | { readonly kind: "refused"; readonly reason: string }
    // Another edit: kept, with what an admin needs to place its parts.
    // `reason` lets a bot that doesn't know this kind take it as a refusal.
    | {
          readonly kind: "different-edit";
          readonly reason: string;
          readonly fits: ReadonlyArray<EditFit>;
          readonly speed: number;
          readonly refDuration: number;
          readonly candDuration: number;
          readonly fps: number;
          // review-ref.mp4 and review-cand.mp4 are in --out-dir
          readonly preview: boolean;
      };

// Past this the finished file's two tracks are too far apart to offer.
export const MAX_RESIDUAL_SECONDS = 0.1;

// Whether a prepared file takes the film's place with nobody validating it.
// Everything else about it was checked before it could be "ready"; a comparison
// across two languages also needs the pictures to agree, and audio that had to
// change speed, or that's only French by its name, needs an ear on it.
export const swapsAlone = (
    result: PrepareResult,
    automatic: boolean,
): boolean =>
    automatic &&
    result.kind === "ready" &&
    !result.resampled &&
    !result.assumedFrench &&
    (result.comparedOriginal || result.imageConfirmed === true);

// What an admin's "Écarter" leaves as the job's note. The one refusal that
// means someone looked and said no.
export const DISCARDED = "Écartée par un admin.";

// How long a refusal keeps a film out of the automatic pass before it gets
// another go. A refusal is rarely the last word: it can be ours to fix (Rear
// Window was refused by a check we corrected an hour later, and sat there for
// six days), or an indexer's bad day. Only what an admin turned down stays
// turned down.
export const RETRY_REFUSED_AFTER_MS = 24 * 60 * 60 * 1000;

// Whether a job still speaks for its film, so the automatic pass leaves it
// alone: one running always does, one that ended only until it goes stale.
export const jobStillStands = (
    job: {
        readonly state: MuxState;
        readonly note: string | null;
        readonly at: Date;
    },
    now: Date,
): boolean => {
    if (job.state !== "refused" && job.state !== "failed") return true;
    if (job.note === DISCARDED) return true;
    return now.getTime() - job.at.getTime() < RETRY_REFUSED_AFTER_MS;
};

// The films asked for in French that no job speaks for, oldest request first.
// A job that ended gets another go a day later, an admin's "Réessayer" at
// once.
export const unstartedFilms = (
    requests: ReadonlyArray<{
        readonly tmdbId: number;
        readonly qualityProfile: string | null;
    }>,
    jobs: ReadonlyArray<{
        readonly tmdbId: number;
        readonly state: MuxState;
        readonly note: string | null;
        readonly at: Date;
    }>,
    now: Date = new Date(),
): ReadonlyArray<number> => {
    const started = new Set(
        jobs.filter((j) => jobStillStands(j, now)).map((j) => j.tmdbId),
    );
    return [
        ...new Set(
            requests
                .filter(
                    (r) =>
                        r.qualityProfile === "french" && !started.has(r.tmdbId),
                )
                .map((r) => r.tmdbId),
        ),
    ];
};

// How many releases a job goes through by itself before telling an admin.
const MAX_TRIES = 3;

export const triesAnother = (
    tried: ReadonlyArray<string>,
    automatic: boolean,
): boolean => automatic && tried.length < MAX_TRIES;

// Below this a new job would crowd the disk: a film prepared, its original
// kept, and the release itself.
export const MIN_FREE_BYTES = 50 * 2 ** 30;
