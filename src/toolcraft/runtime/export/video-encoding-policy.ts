import type { ToolcraftVideoExportFormat } from "./artifact-export-settings";
import { ToolcraftArtifactExportError } from "./export-error";

// Posta: raised from 96 MiB so a minute of high-bitrate video fits.
export const TOOLCRAFT_MAX_VIDEO_ARTIFACT_BYTES = 256 * 1024 * 1024;

export type ToolcraftVideoCodec = "avc" | "vp8" | "vp9";

export type ToolcraftVideoEncodingSupport = Readonly<{
  avc: boolean;
  vp8: boolean;
  vp9: boolean;
}>;

export type ToolcraftVideoEncodingPolicy = Readonly<{
  bitrate: number;
  codec: ToolcraftVideoCodec;
  extension: ".mp4" | ".webm";
  mediaType: "video/mp4" | "video/webm";
}>;

type ToolcraftVideoEncodingCandidate = Readonly<{
  codec: ToolcraftVideoCodec;
  extension: ".mp4" | ".webm";
  mediaType: "video/mp4" | "video/webm";
}>;

const mp4Candidate: ToolcraftVideoEncodingCandidate = Object.freeze({
  codec: "avc",
  extension: ".mp4",
  mediaType: "video/mp4",
});
const webmCandidates: readonly ToolcraftVideoEncodingCandidate[] = Object.freeze([
  Object.freeze({ codec: "vp9", extension: ".webm", mediaType: "video/webm" }),
  Object.freeze({ codec: "vp8", extension: ".webm", mediaType: "video/webm" }),
]);

/**
 * Posta: Instagram re-encodes every upload, so the file it gets must already
 * be clean, or its encoder compounds the blockiness. About 0.25 bits per
 * pixel per frame: ~15 Mbps for a 1080 × 1920 Reel at 30 fps, ~60 Mbps at 4K
 * (was 0.05, capped at 12 Mbps: ~3 Mbps for a Reel). A long video gets the
 * most that still fits the file-size limit.
 */
export function getToolcraftVideoExportBitrate(
  width: number,
  height: number,
  durationSeconds?: number,
): number {
  const target = Math.max(8_000_000, Math.min(60_000_000, Math.round(width * height * 30 * 0.25)));
  if (!durationSeconds || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return target;
  const fits = Math.floor((TOOLCRAFT_MAX_VIDEO_ARTIFACT_BYTES * 8) / (durationSeconds * 1.1));
  return Math.min(target, fits);
}

function assertArtifactBudget(bitrate: number, durationSeconds: number): void {
  const projectedBytes = (bitrate * durationSeconds * 1.1) / 8;
  if (bitrate < 2_000_000 || projectedBytes > TOOLCRAFT_MAX_VIDEO_ARTIFACT_BYTES) {
    throw new ToolcraftArtifactExportError({
      code: "video-artifact-too-large",
      message: "This video would be too large to save. Shorten it or lower the resolution.",
    });
  }
}

export function resolveToolcraftVideoEncodingPolicy({
  durationSeconds,
  height,
  requestedFormat,
  support,
  width,
}: Readonly<{
  durationSeconds: number;
  height: number;
  requestedFormat: ToolcraftVideoExportFormat;
  support: ToolcraftVideoEncodingSupport;
  width: number;
}>): ToolcraftVideoEncodingPolicy {
  const bitrate = getToolcraftVideoExportBitrate(width, height, durationSeconds);
  assertArtifactBudget(bitrate, durationSeconds);
  const candidates =
    requestedFormat === "mp4"
      ? [mp4Candidate, ...webmCandidates]
      : [...webmCandidates, mp4Candidate];
  const candidate = candidates.find((item) => support[item.codec]);

  if (!candidate) {
    throw new ToolcraftArtifactExportError({
      code: "video-encoder-unavailable",
      message: "This browser can't encode video. Try a recent Chrome, Edge or Safari.",
    });
  }

  return Object.freeze({ ...candidate, bitrate });
}
