import { bytesToHex, createSha256 } from "./sha256";

/** Posta: a bounded fallback also works when workers are unavailable. */
export async function hashBlobSlices(blob: Blob, signal?: AbortSignal, progress?: (value: number) => void): Promise<string> {
  const hash = createSha256();
  let yieldedAt = Date.now();
  for (let start = 0; start < blob.size; start += 4 * 1024 * 1024) {
    signal?.throwIfAborted();
    const bytes = new Uint8Array(await blob.slice(start, start + 4 * 1024 * 1024).arrayBuffer());
    for (let offset = 0; offset < bytes.length; offset += 64 * 1024) {
      signal?.throwIfAborted();
      hash.update(bytes.subarray(offset, offset + 64 * 1024));
      if (Date.now() - yieldedAt >= 8) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        yieldedAt = Date.now();
      }
    }
    progress?.(Math.min(1, (start + bytes.length) / blob.size));
  }
  signal?.throwIfAborted();
  return bytesToHex(hash.digest());
}

