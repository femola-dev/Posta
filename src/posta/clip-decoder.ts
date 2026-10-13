// Frame-accurate video decoding for slide clips: mp4-demux reads the MP4/MOV,
// WebCodecs VideoDecoder decodes, and frameAt(t) returns the exact frame shown
// at time t. Preview playback and every exported MP4 frame use it, so both see
// the same pixels. Sequential requests (playback, export) keep decoding forward
// from the current position instead of restarting at a keyframe.

import { demuxMp4, Mp4DemuxError } from "./mp4-demux";

export type ClipRotation = 0 | 90 | 180 | 270;

export type ClipInfo = Readonly<{
  codec: string;
  durationSeconds: number;
  height: number;
  rotation: ClipRotation;
  width: number;
}>;

export class ClipDecodeError extends Error {}

type EncodedSample = Readonly<{
  data: Uint8Array;
  durationUs: number;
  isKey: boolean;
  timestampUs: number;
}>;

type Demuxed = Readonly<{
  config: VideoDecoderConfig;
  info: ClipInfo;
  // Decode order, as stored in the file.
  samples: readonly EncodedSample[];
}>;

const timestampTolerance = 500;

function demux(bytes: ArrayBuffer): Demuxed {
  let track;
  try {
    track = demuxMp4(bytes);
  } catch (error) {
    if (error instanceof Mp4DemuxError) throw new ClipDecodeError(error.message);
    throw new ClipDecodeError("This video file could not be read. Re-export it as H.264 MP4.");
  }
  return {
    config: {
      codec: track.codec,
      codedHeight: track.height,
      codedWidth: track.width,
      description: track.description,
      optimizeForLatency: true,
    },
    info: {
      codec: track.codec,
      durationSeconds: track.durationSeconds,
      height: track.height,
      rotation: track.rotation,
      width: track.width,
    },
    samples: track.samples.map((sample) => ({
      data: new Uint8Array(bytes, sample.byteOffset, sample.byteLength),
      durationUs: sample.durationUs,
      isKey: sample.isKey,
      timestampUs: sample.timestampUs,
    })),
  };
}

export class ClipDecoder {
  readonly info: ClipInfo;
  readonly #config: VideoDecoderConfig;
  readonly #samples: readonly EncodedSample[];
  // Presentation timestamps, ascending, for mapping a time to its frame.
  readonly #presentation: readonly number[];
  #decoder: VideoDecoder | null = null;
  #nextIndex = 0;
  #pending: VideoFrame[] = [];
  #current: VideoFrame | null = null;
  #error: Error | null = null;
  #wake: (() => void) | null = null;
  #queue: Promise<void> = Promise.resolve();
  #closed = false;
  // Set after an end-of-file flush: the decoder then needs a fresh keyframe.
  #exhausted = false;

  private constructor(demuxed: Demuxed) {
    this.info = demuxed.info;
    this.#config = demuxed.config;
    this.#samples = demuxed.samples;
    this.#presentation = demuxed.samples.map((s) => s.timestampUs).sort((a, b) => a - b);
  }

  static async open(bytes: ArrayBuffer): Promise<ClipDecoder> {
    if (typeof VideoDecoder === "undefined") {
      throw new ClipDecodeError("This browser cannot decode video. Use Google Chrome.");
    }
    const demuxed = demux(bytes);
    const support = await VideoDecoder.isConfigSupported(demuxed.config);
    if (!support.supported) {
      throw new ClipDecodeError(
        `This browser cannot decode ${demuxed.info.codec} video. Re-export the clip as H.264 (Most Compatible) and upload it again.`,
      );
    }
    return new ClipDecoder(demuxed);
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
    this.#closed = true;
    this.#reset(null);
    this.#current?.close();
    this.#current = null;
  }

  #targetTimestamp(timeSeconds: number): number {
    const t = Math.max(0, timeSeconds) * 1e6;
    const times = this.#presentation;
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (times[mid]! <= t + timestampTolerance) lo = mid;
      else hi = mid - 1;
    }
    return times[lo]!;
  }

  #keyIndexFor(timestampUs: number): number {
    const decodeIndex = this.#samples.findIndex(
      (s) => Math.abs(s.timestampUs - timestampUs) < timestampTolerance,
    );
    for (let i = Math.max(0, decodeIndex); i >= 0; i -= 1) {
      if (this.#samples[i]!.isKey) return i;
    }
    return 0;
  }

  #reset(startIndex: number | null): void {
    for (const frame of this.#pending) frame.close();
    this.#pending = [];
    if (this.#decoder && this.#decoder.state !== "closed") this.#decoder.close();
    this.#decoder = null;
    this.#error = null;
    if (startIndex === null || this.#closed) return;
    const decoder = new VideoDecoder({
      error: (error) => {
        this.#error = new ClipDecodeError(`Video decoding failed: ${error.message}`);
        this.#wake?.();
      },
      output: (frame) => {
        if (this.#decoder !== decoder) {
          frame.close();
          return;
        }
        this.#pending.push(frame);
        this.#wake?.();
      },
    });
    decoder.configure(this.#config);
    this.#decoder = decoder;
    this.#nextIndex = startIndex;
    this.#exhausted = false;
  }

  #waitForDecoder(): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(done, 50);
      function done() {
        clearTimeout(timer);
        resolve();
      }
      this.#wake = done;
    });
  }

  async #seek(timeSeconds: number, signal?: AbortSignal): Promise<void> {
    if (this.#closed) throw new ClipDecodeError("The clip was closed.");
    const target = this.#targetTimestamp(timeSeconds);
    const current = this.#current;
    if (current && Math.abs(current.timestamp - target) < timestampTolerance) return;

    const keyIndex = this.#keyIndexFor(target);
    const behind = current !== null && target < current.timestamp;
    const farAhead = this.#nextIndex <= keyIndex;
    if (!this.#decoder || this.#exhausted || behind || farAhead) this.#reset(keyIndex);

    let flushed = false;
    for (;;) {
      signal?.throwIfAborted();
      if (this.#error) throw this.#error;
      // Drop frames that are already in the past.
      while (this.#pending.length > 1 && this.#pending[1]!.timestamp <= target + timestampTolerance) {
        this.#pending.shift()!.close();
      }
      const reached = this.#pending.find((f) => f.timestamp >= target - timestampTolerance);
      if (reached || (flushed && this.#pending.length > 0)) {
        const index = this.#pending.findIndex((f) => f.timestamp > target + timestampTolerance);
        const take = index === -1 ? this.#pending.length - 1 : Math.max(0, index - 1);
        const frame = this.#pending[take]!;
        for (const stale of this.#pending.splice(0, take + 1)) {
          if (stale !== frame) stale.close();
        }
        this.#current?.close();
        this.#current = frame;
        return;
      }
      const decoder = this.#decoder!;
      if (flushed) {
        throw new ClipDecodeError("The requested video frame could not be decoded.");
      }
      if (this.#nextIndex < this.#samples.length) {
        if (decoder.decodeQueueSize < 6 && this.#pending.length < 6) {
          const sample = this.#samples[this.#nextIndex]!;
          this.#nextIndex += 1;
          decoder.decode(
            new EncodedVideoChunk({
              data: sample.data,
              duration: sample.durationUs,
              timestamp: sample.timestampUs,
              type: sample.isKey ? "key" : "delta",
            }),
          );
          continue;
        }
        await this.#waitForDecoder();
        continue;
      }
      // End of the file: flush out the frames still held for reordering.
      await decoder.flush();
      flushed = true;
      this.#exhausted = true;
    }
  }
}

const clipCache = new Map<string, Promise<ClipDecoder>>();

// One decoder per purpose and file, so export seeking never disturbs preview
// playback position.
export function openClip(url: string, purpose: "export" | "preview"): Promise<ClipDecoder> {
  const key = `${purpose}|${url}`;
  let clip = clipCache.get(key);
  if (!clip) {
    clip = fetch(url)
      .then((response) => response.arrayBuffer())
      .then((bytes) => ClipDecoder.open(bytes));
    clip.catch(() => clipCache.delete(key));
    clipCache.set(key, clip);
  }
  return clip;
}

export function closeClipsExcept(activeUrls: ReadonlySet<string>): void {
  for (const [key, clip] of clipCache) {
    const url = key.slice(key.indexOf("|") + 1);
    if (!activeUrls.has(url)) {
      clipCache.delete(key);
      void clip.then((decoder) => decoder.close(), () => undefined);
    }
  }
}
