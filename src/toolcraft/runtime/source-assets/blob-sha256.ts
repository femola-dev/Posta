import { hashBlobSlices } from "./blob-sha256-slices";

/** Posta: transfer bounded byte chunks; WebKit can copy an entire posted Blob. */
export function hashLargeBlob(blob: Blob, signal?: AbortSignal, progress?: (value: number) => void): Promise<string> {
  signal?.throwIfAborted();
  let worker: Worker;
  try { worker = new Worker(new URL("./blob-sha256.worker.ts", import.meta.url), { type: "module" }); }
  catch { return hashBlobSlices(blob, signal, progress); }
  return new Promise((resolve, reject) => {
    let settled = false;
    let offset = 0;
    const finish = (error?: unknown, digest?: string) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      signal?.removeEventListener("abort", abort);
      if (error) reject(error); else resolve(digest!);
    };
    const abort = () => finish(signal?.reason ?? new DOMException("Upload cancelled.", "AbortError"));
    const send = async () => {
      try {
        signal?.throwIfAborted();
        const end = Math.min(blob.size, offset + 4 * 1024 * 1024);
        const chunk = await blob.slice(offset, end).arrayBuffer();
        if (settled) return;
        offset = end;
        worker.postMessage({ chunk, final: end === blob.size }, [chunk]);
      } catch (error) { finish(error); }
    };
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<{ digest?: string; error?: string }>) => {
      if (data.error) finish(new Error(data.error));
      else if (data.digest) { progress?.(1); finish(undefined, data.digest); }
      else { progress?.(offset / blob.size); void send(); }
    };
    worker.onerror = (event) => { event.preventDefault(); finish(new Error(event.message || "Couldn't read this file.")); };
    void send();
  });
}
