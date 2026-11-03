import { Inflate } from "fflate";
import { maxProjectBytes } from "./project-limits";

/** Limit actual output, including for ZIP headers that lie about their size. */
export async function inflateEntrySlices(blob: Blob, limit: number): Promise<Blob> {
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > maxProjectBytes) throw new Error("Invalid expanded size.");
  let size = 0;
  const parts: BlobPart[] = [];
  const inflate = new Inflate((bytes) => {
    size += bytes.length;
    if (size > limit) throw new Error("Expanded size exceeds the entry limit.");
    parts.push(new Blob([bytes]));
  });
  let yieldedAt = Date.now();
  // DEFLATE can expand ~1,032 times. Feeding only 1 KB at a time bounds
  // the decoder's temporary output too, before its callback checks the limit.
  for (let start = 0; start < blob.size; start += 256 * 1024) {
    const bytes = new Uint8Array(await blob.slice(start, start + 256 * 1024).arrayBuffer());
    for (let offset = 0; offset < bytes.length; offset += 1024) {
      const end = Math.min(bytes.length, offset + 1024);
      inflate.push(bytes.subarray(offset, end), start + end === blob.size);
      if (Date.now() - yieldedAt >= 8) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        yieldedAt = Date.now();
      }
    }
  }
  if (!blob.size) inflate.push(new Uint8Array(), true);
  if (size !== limit) throw new Error("Expanded size does not match the entry.");
  return new Blob(parts);
}
