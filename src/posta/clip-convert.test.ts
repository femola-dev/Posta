import { describe, expect, it } from "vitest";

import { convertArgs, convertedName, coreFiles } from "./clip-convert";

describe("convertArgs", () => {
  const args = convertArgs("/input/clip.mov", "output.mp4");
  const after = (flag: string) => args[args.indexOf(flag) + 1];

  it("reads the input and writes the output last", () => {
    expect(after("-i")).toBe("/input/clip.mov");
    expect(args.at(-1)).toBe("output.mp4");
  });

  it("keeps the first video and the first audio track when there is one", () => {
    expect(args.join(" ")).toContain("-map 0:v:0 -map 0:a:0?");
  });

  it("encodes 8-bit 4:2:0 H.264 at crf 19, at most 1920 px, with even sizes", () => {
    expect(after("-c:v")).toBe("libx264");
    expect(after("-crf")).toBe("19");
    expect(after("-vf")).toContain("format=yuv420p");
    expect(after("-vf")).toContain("min(1920,iw)");
    expect(after("-vf")).toContain("force_divisible_by=2");
  });

  it("writes AAC audio and a fast-start MP4", () => {
    expect(after("-c:a")).toBe("aac");
    expect(after("-movflags")).toBe("+faststart");
  });
});

describe("converter files", () => {
  it("names the converted file after the original", () => {
    expect(convertedName("Stock 4K.mov")).toBe("Stock 4K (converted).mp4");
  });

  it("pins every core file to a SHA-256 digest", () => {
    for (const file of coreFiles) expect(file.sha256).toMatch(/^[0-9a-f]{64}$/u);
  });
});
