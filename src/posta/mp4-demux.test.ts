import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { demuxMp4, Mp4DemuxError } from "./mp4-demux";

function fixture(name: string): ArrayBuffer {
  const bytes = readFileSync(join(process.cwd(), "e2e/fixtures", name));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe("demuxMp4", () => {
  it("reads an H.264 MP4 video track", () => {
    const track = demuxMp4(fixture("posta-clip-h264.mp4"));
    expect(track.codec).toMatch(/^avc1\.[0-9a-f]{6}$/u);
    expect([track.width, track.height]).toEqual([640, 800]);
    expect(track.rotation).toBe(0);
    expect(track.durationSeconds).toBeCloseTo(2, 1);
    expect(track.samples).toHaveLength(60);
    expect(track.samples[0]!.isKey).toBe(true);
    expect(track.description.byteLength).toBeGreaterThan(8);
    const times = track.samples.map((s) => s.timestampUs).sort((a, b) => a - b);
    expect(times[0]).toBe(0);
    expect(times[59]).toBeCloseTo((59 / 30) * 1e6, -3);
  });

  it("reads an HEVC MOV video track", () => {
    const track = demuxMp4(fixture("posta-clip-hevc.mov"));
    expect(track.codec).toMatch(/^(hvc1|hev1)\./u);
    expect(track.samples).toHaveLength(60);
    expect(track.samples.some((s) => s.isKey)).toBe(true);
  });

  it("reports the clockwise rotation from the track matrix", () => {
    const track = demuxMp4(fixture("posta-clip-rotated.mp4"));
    expect([track.width, track.height]).toEqual([800, 640]);
    expect(track.rotation).toBe(90);
  });

  it("points every sample inside the file", () => {
    const buffer = fixture("posta-clip-h264.mp4");
    const track = demuxMp4(buffer);
    for (const sample of track.samples) {
      expect(sample.byteLength).toBeGreaterThan(0);
      expect(sample.byteOffset + sample.byteLength).toBeLessThanOrEqual(buffer.byteLength);
    }
  });

  it("rejects files without a movie header", () => {
    expect(() => demuxMp4(new Uint8Array(64).buffer)).toThrow(Mp4DemuxError);
  });
});
