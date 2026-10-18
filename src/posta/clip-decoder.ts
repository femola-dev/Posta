// Frame-accurate video decoding for slide clips, built on Mediabunny (already
// used for MP4 export). It reads MP4, fragmented MP4 (most downloads and
// screen recorders), MOV, WebM and MKV straight from the uploaded file, a
// piece at a time, so long or large videos never load into memory whole.
// WebCodecs decodes, and frameAt(t) returns the exact frame shown at time t.
// Preview playback and every exported frame use it, so both see the same
// pixels. Sequential requests (playback, export) keep decoding forward from
// the current frame instead of restarting at a keyframe.

import type { Input, InputVideoTrack, VideoSample, VideoSampleSink } from "mediabunny";

type Mediabunny = typeof import("mediabunny");

// Mediabunny loads on first use, so the editor starts without it (MP4 export
// imports it the same way).
let mediabunny: Promise<Mediabunny> | null = null;
function loadMediabunny(): Promise<Mediabunny> {
  mediabunny ??= import("mediabunny");
  mediabunny.catch(() => { mediabunny = null; });
  return mediabunny;
}

export type ClipRotation = 0 | 90 | 180 | 270;

export type ClipInfo = Readonly<{
  codec: string;
  durationSeconds: number;
  // Display size, after rotation.
  height: number;
  rotation: ClipRotation;
  width: number;
}>;

export class ClipDecodeError extends Error {}

/**
 * The file is a fine video, but this browser has no decoder for its format
 * (e.g. H.264 4:2:2 10-bit stock footage in Dia or Safari). Such a file can
 * be converted once (clip-convert.ts) instead of refused.
 */
export class ClipUnsupportedError extends ClipDecodeError {}

// Seeks further ahead than this restart at the target instead of decoding
// every frame in between.
const maxForwardDecodeSeconds = 2;
const epsilon = 1e-6;

const codecNames: Readonly<Record<string, string>> = {
  av1: "AV1",
  avc: "H.264",
  hevc: "HEVC (H.265)",
  vp8: "VP8",
  vp9: "VP9",
};

// H.264 profiles Mac and PC hardware decoders handle: Baseline, Main, Extended
// and High (8-bit 4:2:0). High 10, 4:2:2 and 4:4:4 (stock and camera footage)
// decode in software; on a Mac, Chrome would otherwise pick the hardware
// decoder and fail with "Unsupported configuration".
const hardwareAvcProfiles = new Set([66, 77, 88, 100]);

type Acceleration = "no-preference" | "prefer-software";

export function initialAcceleration(codecString: string | null): Acceleration {
  const avc = /^avc[13]\.([0-9a-f]{2})/iu.exec(codecString ?? "");
  return avc && !hardwareAvcProfiles.has(Number.parseInt(avc[1]!, 16)) ? "prefer-software" : "no-preference";
}

// A decoder that can't run this file (a hardware decoder given a profile it
// lacks) reports it like this; software decoding is then tried instead.
function isUnsupportedDecoder(error: unknown): boolean {
  return /unsupported configuration|not supported|NotSupportedError/iu.test(error instanceof Error ? `${error.name} ${error.message}` : String(error));
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class ClipDecoder {
  readonly info: ClipInfo;
  readonly #mediabunny: Mediabunny;
  readonly #input: Input;
  readonly #track: InputVideoTrack;
  #sink: VideoSampleSink;
  #acceleration: Acceleration;
  // The track's first timestamp: clip time 0.
  readonly #start: number;
  #current: VideoFrame | null = null;
  // Clip-time span the current frame covers.
  #currentStart = Number.NEGATIVE_INFINITY;
  #currentEnd = Number.NEGATIVE_INFINITY;
  // Sequential decoding from the current frame on.
  #iterator: AsyncGenerator<VideoSample, void, unknown> | null = null;
  #lookahead: VideoSample | null = null;
  #ended = false;
  #queue: Promise<void> = Promise.resolve();
  #closed = false;

  private constructor(mediabunny: Mediabunny, input: Input, track: InputVideoTrack, acceleration: Acceleration, start: number, info: ClipInfo) {
    this.#mediabunny = mediabunny;
    this.#input = input;
    this.#track = track;
    this.#acceleration = acceleration;
    this.#sink = new mediabunny.VideoSampleSink(track, { hardwareAcceleration: acceleration });
    this.#start = start;
    this.info = info;
  }

  static async open(file: Blob): Promise<ClipDecoder> {
    if (typeof VideoDecoder === "undefined") {
      throw new ClipDecodeError("This browser cannot decode video. Use Google Chrome.");
    }
    let mb: Mediabunny;
    try {
      mb = await loadMediabunny();
    } catch {
      throw new ClipDecodeError("The video reader couldn't load. Check your connection and reload Posta.");
    }
    const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new ClipDecodeError("This file has no video in it.");
      const codec = (await track.getCodec()) ?? "unknown";
      if (!(await track.canDecode())) {
        throw new ClipUnsupportedError(
          `This browser can't decode ${codecNames[codec] ?? codec} video. Re-export the clip as H.264 MP4 (for example QuickTime > File > Export As > 1080p) and upload it again.`,
        );
      }
      const [start, end, width, height, rotation, codecString] = await Promise.all([
        track.getFirstTimestamp(),
        track.computeDuration(),
        track.getDisplayWidth(),
        track.getDisplayHeight(),
        track.getRotation(),
        track.getCodecParameterString(),
      ]);
      return new ClipDecoder(mb, input, track, initialAcceleration(codecString), start, {
        codec,
        durationSeconds: Math.max(0, end - start),
        height,
        rotation: rotation as ClipRotation,
        width,
      });
    } catch (error) {
      input.dispose();
      if (error instanceof ClipDecodeError) throw error;
      throw new ClipDecodeError(`This video file could not be read (${describeError(error)}). Re-export it as H.264 MP4 and upload it again.`);
    }
  }

  // The decoded frame from the latest completed seek. It stays owned by the
  // decoder and is valid until the next seek or close().
  get frame(): VideoFrame | null {
    return this.#current;
  }

  // Decodes the frame on screen at timeSeconds; read it from `frame`.
  seek(timeSeconds: number, signal?: AbortSignal): Promise<void> {
    const run = this.#queue.then(() => this.#seek(timeSeconds, signal));
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    void this.#stopIterator();
    this.#current?.close();
    this.#current = null;
    this.#input.dispose();
  }

  #show(sample: VideoSample): void {
    const frame = sample.toVideoFrame();
    this.#currentStart = sample.timestamp - this.#start;
    this.#currentEnd = this.#currentStart + Math.max(sample.duration, epsilon);
    sample.close();
    this.#current?.close();
    this.#current = frame;
  }

  async #stopIterator(): Promise<void> {
    this.#lookahead?.close();
    this.#lookahead = null;
    const iterator = this.#iterator;
    this.#iterator = null;
    this.#ended = false;
    await iterator?.return(undefined).catch(() => undefined);
  }

  async #next(): Promise<VideoSample | null> {
    if (this.#lookahead) {
      const sample = this.#lookahead;
      this.#lookahead = null;
      return sample;
    }
    if (!this.#iterator || this.#ended) return null;
    const result = await this.#iterator.next();
    if (result.done) {
      this.#ended = true;
      return null;
    }
    return result.value;
  }

  async #seek(timeSeconds: number, signal?: AbortSignal): Promise<void> {
    const unsupported = (error: unknown): never => {
      throw !signal?.aborted && !this.#closed && isUnsupportedDecoder(error)
        ? new ClipUnsupportedError(`This browser can't decode this video's format (${describeError(error)}).`)
        : error;
    };
    try {
      await this.#seekWith(timeSeconds, signal);
    } catch (error) {
      if (signal?.aborted || this.#closed || this.#acceleration === "prefer-software" || !isUnsupportedDecoder(error)) unsupported(error);
      // The browser's first-choice decoder can't run this file: decode it in
      // software from here on.
      this.#acceleration = "prefer-software";
      await this.#stopIterator();
      this.#sink = new this.#mediabunny.VideoSampleSink(this.#track, { hardwareAcceleration: "prefer-software" });
      await this.#seekWith(timeSeconds, signal).catch(unsupported);
    }
  }

  async #seekWith(timeSeconds: number, signal?: AbortSignal): Promise<void> {
    if (this.#closed) throw new ClipDecodeError("The clip was closed.");
    // Past the end, the last frame stays on screen.
    const target = Math.min(Math.max(0, timeSeconds), Math.max(0, this.info.durationSeconds - epsilon));
    if (this.#current && target >= this.#currentStart && target < this.#currentEnd) return;

    try {
      // Playback and export step forward a frame at a time: keep decoding on.
      const forward = this.#current !== null && this.#iterator !== null
        && target >= this.#currentStart && target - this.#currentEnd < maxForwardDecodeSeconds;
      if (forward) {
        for (;;) {
          signal?.throwIfAborted();
          const sample = await this.#next();
          if (!sample) return; // End of the clip: keep the last frame.
          const start = sample.timestamp - this.#start;
          if (start > target + epsilon) {
            // Not on screen yet: keep it for the next seek.
            this.#lookahead = sample;
            return;
          }
          this.#show(sample);
          if (target < this.#currentEnd) return;
        }
      }

      // Anywhere else: decode the frame at the target, then continue from it.
      await this.#stopIterator();
      signal?.throwIfAborted();
      const sample = await this.#sink.getSample(this.#start + target);
      if (!sample) {
        if (!this.#current) throw new ClipDecodeError("This video has no frame to show.");
        return;
      }
      this.#show(sample);
      this.#iterator = this.#sink.samples(this.#start + this.#currentEnd - epsilon);
      // The iterator may repeat the frame now on screen; skip it.
      const following = await this.#next();
      if (following && following.timestamp - this.#start > this.#currentStart + epsilon) this.#lookahead = following;
      else following?.close();
    } catch (error) {
      if (signal?.aborted || error instanceof ClipDecodeError) throw error;
      throw new ClipDecodeError(`Video decoding failed: ${describeError(error)}`);
    }
  }
}

// Decoders by purpose, consumer and file. Every placement of a clip (the
// slide's own video, each media frame, on every slide) has its own decoder:
// a decoder owns one current frame and closes it on the next seek, so two
// placements sharing one would fight over the position and could draw a
// frame the other had already closed.
const clipCache = new Map<string, Promise<ClipDecoder>>();
// Why a file's clip couldn't open, by URL, so Selection can say so instead
// of leaving a silent black frame.
const clipErrors = new Map<string, string>();

export function readClipError(url: string | null | undefined): string | null {
  return url ? (clipErrors.get(url) ?? null) : null;
}

const clipKey = (purpose: string, consumer: string, url: string) => `${purpose}\u0000${consumer}\u0000${url}`;
const keyUrl = (key: string) => key.slice(key.lastIndexOf("\u0000") + 1);

function openKey(key: string, url: string): Promise<ClipDecoder> {
  let clip = clipCache.get(key);
  if (!clip) {
    // A Blob, not its bytes: Mediabunny reads only the parts it needs.
    clip = fetch(url)
      .then((response) => response.blob())
      .then((blob) => ClipDecoder.open(blob));
    clip.then(
      () => clipErrors.delete(url),
      (error: unknown) => {
        if (clipCache.get(key) === clip) clipCache.delete(key);
        clipErrors.set(url, error instanceof Error ? error.message : String(error));
      },
    );
    clipCache.set(key, clip);
  }
  return clip;
}

function closeKey(key: string): void {
  const clip = clipCache.get(key);
  if (!clip) return;
  clipCache.delete(key);
  void clip.then((decoder) => decoder.close(), () => undefined);
}

/** The preview decoder for one placement; release it when the placement goes. */
export function openPreviewClip(url: string, consumer: string): Promise<ClipDecoder> {
  return openKey(clipKey("preview", consumer, url), url);
}

export function releasePreviewClip(url: string, consumer: string): void {
  closeKey(clipKey("preview", consumer, url));
}

// Export decoders stay open between frames (a video export seeks forward one
// frame at a time) and close once no frame has used them for this long.
const exportIdleMs = 2000;
const exportTimers = new Map<string, ReturnType<typeof setTimeout>>();
const exportUses = new Map<string, number>();

/**
 * Runs `use` with the export decoder for one placement. The decoder is
 * released in `finally`; it closes when unused for a moment, so the frame
 * `use` returns stays valid while that export frame is drawn.
 */
export async function withExportClip<Result>(url: string, consumer: string, use: (clip: ClipDecoder) => Promise<Result>): Promise<Result> {
  const key = clipKey("export", consumer, url);
  clearTimeout(exportTimers.get(key));
  exportTimers.delete(key);
  exportUses.set(key, (exportUses.get(key) ?? 0) + 1);
  try {
    return await use(await openKey(key, url));
  } finally {
    const uses = (exportUses.get(key) ?? 1) - 1;
    if (uses > 0) exportUses.set(key, uses);
    else {
      exportUses.delete(key);
      exportTimers.set(key, setTimeout(() => {
        exportTimers.delete(key);
        if (!exportUses.has(key)) closeKey(key);
      }, exportIdleMs));
    }
  }
}

/** Closes every decoder whose file is no longer on a slide. */
export function closeClipsExcept(activeUrls: ReadonlySet<string>): void {
  for (const key of [...clipCache.keys()]) {
    const url = keyUrl(key);
    if (!activeUrls.has(url)) {
      clipErrors.delete(url);
      if (!exportUses.has(key)) closeKey(key);
    }
  }
}
