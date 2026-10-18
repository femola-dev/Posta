// Converts a video this browser can't decode into one every browser can:
// H.264 (8-bit 4:2:0) MP4 with AAC audio, at most 1920 px on its long side.
// Stock and camera footage is often H.264 4:2:2 10-bit, which Chrome, Brave
// and Edge decode in software but Dia and Safari can't decode at all. The
// conversion runs once, in the browser, with ffmpeg compiled to WebAssembly;
// the converted file is what gets uploaded, so preview and export use it.
//
// The ffmpeg core (about 31 MB) loads from jsDelivr the first time it's
// needed: it is larger than Cloudflare's 25 MiB limit for one static file, and
// most people never need it.

import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";

const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";

export type ConvertProgress = Readonly<{ fraction: number; stage: "loading" | "converting" }>;

let loaded: Promise<FFmpeg> | null = null;

function loadFfmpeg(): Promise<FFmpeg> {
  loaded ??= (async () => {
    const ffmpeg = new FFmpeg();
    await ffmpeg.load({
      coreURL: await toBlobURL(`${coreBase}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${coreBase}/ffmpeg-core.wasm`, "application/wasm"),
    });
    return ffmpeg;
  })();
  loaded.catch(() => {
    loaded = null;
  });
  return loaded;
}

/** The arguments for one conversion; exported for tests. */
export function convertArgs(input: string, output: string): string[] {
  return [
    "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?",
    // Fit within 1920×1920 (slides are 1080 wide), keep even sizes, 8-bit 4:2:0.
    "-vf", "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "17",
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
  let ffmpeg: FFmpeg;
  try {
    ffmpeg = await loadFfmpeg();
  } catch {
    throw new Error("The video converter couldn't load. Check your connection and try again.");
  }
  signal?.throwIfAborted();
  const stop = () => {
    ffmpeg.terminate();
    loaded = null;
  };
  signal?.addEventListener("abort", stop, { once: true });
  try {
    return await runConversion(ffmpeg, file, onProgress);
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    throw error;
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}

async function runConversion(ffmpeg: FFmpeg, file: File, onProgress: (progress: ConvertProgress) => void): Promise<File> {
  const input = `input${/\.[^.]+$/u.exec(file.name)?.[0] ?? ".mp4"}`;
  const output = "output.mp4";
  const report = ({ progress }: { progress: number }) =>
    onProgress({ fraction: Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0, stage: "converting" });
  ffmpeg.on("progress", report);
  try {
    onProgress({ fraction: 0, stage: "converting" });
    await ffmpeg.writeFile(input, new Uint8Array(await file.arrayBuffer()));
    const code = await ffmpeg.exec(convertArgs(input, output));
    if (code !== 0) throw new Error(`"${file.name}" couldn't be converted (ffmpeg exit ${code}).`);
    const data = await ffmpeg.readFile(output);
    if (typeof data === "string" || data.byteLength === 0) throw new Error(`"${file.name}" couldn't be converted.`);
    return new File([new Uint8Array(data)], convertedName(file.name), { type: "video/mp4" });
  } finally {
    ffmpeg.off("progress", report);
    await ffmpeg.deleteFile(input).catch(() => undefined);
    await ffmpeg.deleteFile(output).catch(() => undefined);
  }
}
