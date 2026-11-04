// The decoder (fflate) loads only when a compressed entry is opened here.
const inflateEntrySlices = (blob: Blob, limit: number) => import("./inflate-project-entry").then((module) => module.inflateEntrySlices(blob, limit));

export function inflateProjectEntry(blob: Blob, limit: number): Promise<Blob> {
  if (blob.size <= 64 * 1024 && limit <= 256 * 1024) return inflateEntrySlices(blob, limit);
  let worker: Worker;
  try { worker = new Worker(new URL("./inflate-project-entry.worker.ts", import.meta.url), { type: "module" }); }
  catch { return inflateEntrySlices(blob, limit); }
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<{ blob?: Blob; error?: string }>) => {
      worker.terminate();
      if (data.blob) resolve(data.blob); else reject(new Error(data.error ?? "Couldn't expand the file."));
    };
    worker.onerror = (event) => {
      event.preventDefault(); worker.terminate();
      reject(new Error(event.message || "Couldn't expand the file."));
    };
    try { worker.postMessage({ blob, limit }); }
    catch (error) { worker.terminate(); reject(error); }
  });
}
