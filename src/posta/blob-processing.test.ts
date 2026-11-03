import { createHash } from "node:crypto";
import { deflateSync } from "fflate";
import { describe, expect, it } from "vitest";
import { bytesToHex, createSha256 } from "../toolcraft/runtime/source-assets/sha256";
import { hashBlobSlices } from "../toolcraft/runtime/source-assets/blob-sha256-slices";
import { inflateEntrySlices } from "./inflate-project-entry";

describe("bounded file processing", () => {
  it("preserves SHA-256 across arbitrary chunk and padding boundaries", () => {
    for (const length of [0, 1, 55, 56, 63, 64, 65, 4097]) {
      const bytes = Uint8Array.from({ length }, (_, i) => i % 251);
      const hash = createSha256();
      for (let start = 0; start < bytes.length; start += 17) hash.update(bytes.subarray(start, start + 17));
      expect(bytesToHex(hash.digest())).toBe(createHash("sha256").update(bytes).digest("hex"));
    }
  });
  it("hashes file slices without a whole-file read, and honours cancellation", async () => {
    const bytes = new Uint8Array(4 * 1024 * 1024 + 73).fill(37);
    const blob = new Blob([bytes]);
    blob.arrayBuffer = () => { throw new Error("whole file read"); };
    expect(await hashBlobSlices(blob)).toBe(createHash("sha256").update(bytes).digest("hex"));
    const controller = new AbortController();
    await expect(hashBlobSlices(blob, controller.signal, () => controller.abort())).rejects.toMatchObject({ name: "AbortError" });
  });
  it("rejects actual expansion beyond declared size and truncated output", async () => {
    const compressed = new Blob([deflateSync(new Uint8Array(2 * 1024 * 1024).fill(32))]);
    await expect(inflateEntrySlices(compressed, 1)).rejects.toThrow("exceeds");
    await expect(inflateEntrySlices(compressed, 3 * 1024 * 1024)).rejects.toThrow("does not match");
    const read = await inflateEntrySlices(compressed, 2 * 1024 * 1024);
    expect(read.size).toBe(2 * 1024 * 1024);
    expect(new Uint8Array(await read.arrayBuffer()).every((byte) => byte === 32)).toBe(true);
  });
});
