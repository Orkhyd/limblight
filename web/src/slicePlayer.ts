// The player of #/encodages/pistes (src/muxTracks.ts, sliceArgs): a film
// that isn't a file a browser can open (MKV, a sound it can't play, several
// sounds), played anyway. Media Source Extensions (ManagedMediaSource on an
// iPhone) fed slices of a few seconds asked of the bot as playback goes:
// the picture as it is when the browser can play it, else made light, and
// the sound chosen, apart, so another sound is a few seconds' fetch and the
// picture plays on.

import { AUDIO_CODEC, PROXY_CODEC, SLICE_SECONDS } from "../../src/muxTracks";

export type PictureMode = "direct" | "proxy";
type Kind = "video" | "audio";

// what's kept ahead of the playhead, and behind it
const AHEAD = 30;
const BEHIND = 20;

type MediaSourceClass = typeof MediaSource;

const mediaSource = (): MediaSourceClass | null =>
    (window as unknown as { ManagedMediaSource?: MediaSourceClass })
        .ManagedMediaSource ??
    window.MediaSource ??
    null;

export const canStream = () => mediaSource() !== null;

// The picture can go as it is: this browser says it plays its codec.
export const playsDirect = (codec: string | null) => {
    const source = mediaSource();
    return (
        source !== null &&
        codec !== null &&
        source.isTypeSupported(`video/mp4; codecs="${codec}"`)
    );
};

// Where what's buffered around `t` ends (t itself when nothing is).
const bufferedEnd = (ranges: TimeRanges, t: number) => {
    for (let i = 0; i < ranges.length; i++)
        if (ranges.start(i) <= t + 0.25 && ranges.end(i) > t)
            return ranges.end(i);
    return t;
};

export class SlicePlayer {
    private readonly source: MediaSource;
    private readonly url: string;
    private readonly buffers: Partial<Record<Kind, SourceBuffer>> = {};
    private readonly loading: Record<Kind, AbortController | null> = {
        video: null,
        audio: null,
    };
    private readonly last: Record<Kind, number | null> = {
        video: null,
        audio: null,
    };
    // where the last slice asked for ends: the next starts there exactly.
    // Overlapping would cost frames: a browser drops the old ones from the
    // new slice's first on, and those that hang on them, a hole.
    private readonly next: Record<Kind, number | null> = {
        video: null,
        audio: null,
    };
    private readonly failures: Record<Kind, number> = { video: 0, audio: 0 };
    private audio: number;
    private closed = false;
    private readonly cleanup: Array<() => void> = [];

    constructor(
        private readonly video: HTMLVideoElement,
        private readonly film: {
            readonly tmdbId: number;
            readonly duration: number;
            readonly mode: PictureMode;
            readonly codec: string | null;
        },
        audio: number,
        private readonly onTrouble: (message: string) => void,
    ) {
        this.audio = audio;
        const Source = mediaSource();
        if (!Source) throw new Error("Media Source Extensions unavailable");
        this.source = new Source();
        // ManagedMediaSource plays only with AirPlay off, or another source
        if (Source !== window.MediaSource) video.disableRemotePlayback = true;
        this.url = URL.createObjectURL(this.source);
        video.src = this.url;
        this.source.addEventListener("sourceopen", () => this.open(), {
            once: true,
        });
        const listen = (target: EventTarget, name: string, f: () => void) => {
            target.addEventListener(name, f);
            this.cleanup.push(() => target.removeEventListener(name, f));
        };
        const tick = () => this.tick();
        for (const name of ["timeupdate", "play", "waiting"])
            listen(video, name, tick);
        listen(video, "seeking", () => this.seeking());
        // ManagedMediaSource drops what it likes when memory runs short
        listen(this.source, "bufferedchange", tick);
        listen(this.source, "startstreaming", tick);
    }

    private open() {
        if (this.closed) return;
        this.source.duration = this.film.duration;
        const codec =
            this.film.mode === "direct" && this.film.codec
                ? this.film.codec
                : PROXY_CODEC;
        try {
            this.buffers.video = this.source.addSourceBuffer(
                `video/mp4; codecs="${codec}"`,
            );
            this.buffers.audio = this.source.addSourceBuffer(
                `audio/mp4; codecs="${AUDIO_CODEC}"`,
            );
        } catch {
            this.onTrouble("picture");
            return;
        }
        for (const buffer of Object.values(this.buffers)) {
            const tick = () => this.tick();
            buffer.addEventListener("updateend", tick);
            this.cleanup.push(() =>
                buffer.removeEventListener("updateend", tick),
            );
        }
        this.tick();
    }

    // Another sound: what's buffered of the last one goes, the picture stays.
    setAudio(index: number) {
        if (index === this.audio) return;
        this.audio = index;
        this.loading.audio?.abort();
        this.loading.audio = null;
        this.last.audio = null;
        this.next.audio = null;
        const buffer = this.buffers.audio;
        if (!buffer) return;
        const clear = () => {
            if (this.closed || this.source.readyState === "closed") return;
            if (buffer.updating) {
                buffer.addEventListener("updateend", clear, { once: true });
                return;
            }
            buffer.remove(0, this.film.duration);
        };
        clear();
    }

    private seeking() {
        const t = this.video.currentTime;
        for (const kind of ["video", "audio"] as const) {
            const buffer = this.buffers[kind];
            if (buffer && bufferedEnd(buffer.buffered, t) === t) {
                this.loading[kind]?.abort();
                this.loading[kind] = null;
                this.last[kind] = null;
                this.next[kind] = null;
            }
        }
        this.tick();
    }

    private tick() {
        for (const kind of ["video", "audio"] as const) this.feed(kind);
    }

    private feed(kind: Kind) {
        const buffer = this.buffers[kind];
        if (
            this.closed ||
            !buffer ||
            buffer.updating ||
            this.loading[kind] ||
            this.source.readyState === "closed"
        )
            return;
        const t = this.video.currentTime;
        const ranges = buffer.buffered;
        this.ending();
        // what's long past goes first, phones have little room
        if (ranges.length > 0 && ranges.start(0) < t - BEHIND - 5) {
            buffer.remove(0, t - BEHIND);
            return;
        }
        const end = bufferedEnd(ranges, t);
        if (end - t > AHEAD || end >= this.film.duration - 0.2) return;
        const cursor = this.next[kind];
        let from =
            cursor !== null && cursor > t && Math.abs(cursor - end) < 1.5
                ? cursor
                : end;
        // a slice that brought nothing new: past it
        const last = this.last[kind];
        if (last !== null && Math.abs(from - last) <= 0.5)
            from = last + SLICE_SECONDS;
        if (from >= this.film.duration) return;
        this.last[kind] = from;
        this.next[kind] = from + SLICE_SECONDS;
        void this.load(kind, buffer, from);
    }

    // Both at the film's end: said so, and it ends rather than waits.
    private ending() {
        const t = this.video.currentTime;
        const buffers = Object.values(this.buffers);
        if (
            this.source.readyState === "open" &&
            buffers.length === 2 &&
            buffers.every(
                (b) =>
                    !b.updating &&
                    bufferedEnd(b.buffered, t) >= this.film.duration - 0.5,
            )
        )
            this.source.endOfStream();
    }

    private async load(kind: Kind, buffer: SourceBuffer, from: number) {
        const control = new AbortController();
        this.loading[kind] = control;
        const params = new URLSearchParams({
            tmdbId: String(this.film.tmdbId),
            kind,
            from: from.toFixed(3),
            ...(kind === "audio"
                ? { stream: String(this.audio) }
                : { mode: this.film.mode }),
        });
        try {
            const res = await fetch(`/api/mux/slice?${params}`, {
                signal: control.signal,
                credentials: "same-origin",
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.arrayBuffer();
            if (control.signal.aborted || this.closed) return;
            await this.append(buffer, data);
            this.failures[kind] = 0;
        } catch (e) {
            if (control.signal.aborted || this.closed) return;
            if ((e as Error).name === "QuotaExceededError") {
                // full: let go of more behind, try again
                this.last[kind] = null;
                this.next[kind] = null;
                const t = this.video.currentTime;
                if (!buffer.updating && t > 5) buffer.remove(0, t - 5);
            } else {
                this.failures[kind] += 1;
                this.last[kind] = null;
                this.next[kind] = null;
                if (this.failures[kind] >= 3) {
                    this.onTrouble(kind === "video" ? "picture" : "sound");
                    return;
                }
                await new Promise((r) => setTimeout(r, 1500));
            }
        } finally {
            if (this.loading[kind] === control) this.loading[kind] = null;
        }
        this.tick();
    }

    private append(buffer: SourceBuffer, data: ArrayBuffer) {
        return new Promise<void>((resolve, reject) => {
            const go = () => {
                if (this.closed || this.source.readyState === "closed")
                    return resolve();
                if (buffer.updating) {
                    buffer.addEventListener("updateend", go, { once: true });
                    return;
                }
                const done = () => {
                    buffer.removeEventListener("error", failed);
                    resolve();
                };
                const failed = () => {
                    buffer.removeEventListener("updateend", done);
                    reject(new Error("append failed"));
                };
                buffer.addEventListener("updateend", done, { once: true });
                buffer.addEventListener("error", failed, { once: true });
                try {
                    buffer.appendBuffer(data);
                } catch (e) {
                    buffer.removeEventListener("updateend", done);
                    buffer.removeEventListener("error", failed);
                    reject(e);
                }
            };
            go();
        });
    }

    close() {
        this.closed = true;
        for (const control of Object.values(this.loading)) control?.abort();
        for (const f of this.cleanup) f();
        this.video.removeAttribute("src");
        this.video.load();
        URL.revokeObjectURL(this.url);
    }
}
