// Converts a video this browser can't decode into one every browser can:
// H.264 (8-bit 4:2:0) MP4 with AAC audio, at most 1920 px on its long side.
// Stock and camera footage is often H.264 4:2:2 10-bit, which Chrome, Brave
// and Edge decode in software but Dia and Safari can't decode at all. The
// conversion runs once, in the browser, with ffmpeg compiled to WebAssembly;
// the converted file is what gets uploaded, so preview and export use it.
//
// The ffmpeg core (about 31 MB) loads from jsDelivr the first time it's
// needed: it is larger than Cloudflare's 25 MiB limit for one static file, and
// most people never need it. Its bytes are checked against the SHA-256 of the
// published release before they run; a mismatch refuses to convert.

import { FFFSType, FFmpeg } from "@ffmpeg/ffmpeg";

const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
// SHA-256 of @ffmpeg/core 0.12.10 dist/esm, as published (jsDelivr's package
// data lists the same digests). Update both with coreBase.
export const coreFiles = [
  { name: "ffmpeg-core.js", sha256: "67a48f11645f85439f3fde4f2119042c16b374b910206b7a7a24f342e28dcae3", type: "text/javascript" },
  { name: "ffmpeg-core.wasm", sha256: "9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7", type: "application/wasm" },
] as const;

// The worker (and its 31 MB of wasm memory) is let go after this long unused.
const idleMs = 60_000;

export type ConvertProgress = Readonly<{ fraction: number; stage: "loading" | "converting" }>;

export class ConverterIntegrityError extends Error {}

let loaded: Promise<FFmpeg> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let running = 0;

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Fetches one core file and returns an object URL for it, only if its SHA-256 matches. */
async function verifiedUrl(file: (typeof coreFiles)[number]): Promise<string> {
  const response = await fetch(`${coreBase}/${file.name}`);
  if (!response.ok) throw new Error(`${file.name}: HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  if (toHex(await crypto.subtle.digest("SHA-256", bytes)) !== file.sha256) {
    throw new ConverterIntegrityError(
      `The video converter downloaded from jsDelivr (${file.name}) doesn't match the published version, so Posta won't run it. Try again later.`,
    );
  }
  return URL.createObjectURL(new Blob([bytes], { type: file.type }));
}

function loadFfmpeg(): Promise<FFmpeg> {
  loaded ??= (async () => {
    const [coreURL, wasmURL] = await Promise.all(coreFiles.map(verifiedUrl));
    const ffmpeg = new FFmpeg();
    try {
      await ffmpeg.load({ coreURL: coreURL!, wasmURL: wasmURL! });
    } finally {
      URL.revokeObjectURL(coreURL!);
      URL.revokeObjectURL(wasmURL!);
    }
    return ffmpeg;
  })();
  loaded.catch(() => {
    loaded = null;
  });
  return loaded;
}

function scheduleIdleTerminate(): void {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const current = loaded;
    if (running > 0 || !current) return;
    loaded = null;
    void current.then((ffmpeg) => ffmpeg.terminate(), () => undefined);
  }, idleMs);
}

/** The arguments for one conversion; exported for tests. */
export function convertArgs(input: string, output: string): string[] {
  return [
    "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?",
    // Fit within 1920×1920 (slides are 1080 wide), keep even sizes, 8-bit 4:2:0.
    "-vf", "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
    // crf 19: visually lossless for slides at about two thirds the size of 17.
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "19",
    "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart",
    output,
  ];
}

export function convertedName(name: string): string {
  return `${name.replace(/\.[^.]+$/u, "")} (converted).mp4`;
}

/**
 * Converts `file`. Aborting `signal` stops ffmpeg at once (it is terminated
 * and loads again next time) and rejects with the signal's reason.
 */
export async function convertClip(file: File, onProgress: (progress: ConvertProgress) => void, signal?: AbortSignal): Promise<File> {
  onProgress({ fraction: 0, stage: "loading" });
  signal?.throwIfAborted();
  clearTimeout(idleTimer);
  running += 1;
  try {
    let ffmpeg: FFmpeg;
    try {
      ffmpeg = await loadFfmpeg();
    } catch (error) {
      if (error instanceof ConverterIntegrityError) throw error;
      throw new Error("The video converter couldn't load. Check your connection and try again.", { cause: error });
    }
    signal?.throwIfAborted();
    const stop = () => {
      ffmpeg.terminate();
      loaded = null;
    };
    signal?.addEventListener("abort", stop, { once: true });
    try {
      return await convertWith(ffmpeg, file, onProgress);
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      throw error;
    } finally {
      signal?.removeEventListener("abort", stop);
    }
  } finally {
    running -= 1;
    scheduleIdleTerminate();
  }
}

async function convertWith(ffmpeg: FFmpeg, file: File, onProgress: (progress: ConvertProgress) => void): Promise<File> {
  // WORKERFS reads the File in place from the worker instead of copying it
  // into the wasm heap first.
  const mountPoint = "/input";
  const input = `${mountPoint}/${file.name}`;
  const output = "output.mp4";
  const report = ({ progress }: { progress: number }) =>
    onProgress({ fraction: Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0, stage: "converting" });
  ffmpeg.on("progress", report);
  let mounted = false;
  try {
    onProgress({ fraction: 0, stage: "converting" });
    await ffmpeg.createDir(mountPoint).catch(() => undefined);
    await ffmpeg.mount(FFFSType.WORKERFS, { files: [file] }, mountPoint);
    mounted = true;
    const code = await ffmpeg.exec(convertArgs(input, output));
    // The exit code means nothing to people; say what to try instead.
    if (code !== 0) throw new Error(`"${file.name}" couldn't be converted. Export it again as an H.264 MP4 from your video app, then upload that.`);
    const data = await ffmpeg.readFile(output);
    if (typeof data === "string" || data.byteLength === 0) throw new Error(`"${file.name}" couldn't be converted.`);
    return new File([new Uint8Array(data)], convertedName(file.name), { type: "video/mp4" });
  } finally {
    ffmpeg.off("progress", report);
    if (mounted) await ffmpeg.unmount(mountPoint).catch(() => undefined);
    await ffmpeg.deleteFile(output).catch(() => undefined);
  }
}
