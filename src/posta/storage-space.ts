// Browser quota is an estimate, shared by workspace and media. Missing APIs
// must never prevent an import; leave a little headroom for the workspace.
import { importExceedsProjectLimit } from "./project-limits";
export type StorageSpace = Readonly<{ usage: number; quota: number }>;
type SpaceManager = { estimate?: () => Promise<StorageEstimate> };

export async function readSpace(
  storage: SpaceManager | undefined = typeof navigator === "undefined" ? undefined : navigator.storage,
): Promise<StorageSpace | null> {
  try {
    const result = await storage?.estimate?.();
    if (typeof result?.usage !== "number" || typeof result.quota !== "number" ||
      !Number.isFinite(result.usage) || !Number.isFinite(result.quota) || result.usage < 0 || result.quota <= 0) return null;
    return { usage: result.usage, quota: result.quota };
  } catch { return null; }
}

export const fits = (bytes: number, space: StorageSpace | null): boolean =>
  space === null || bytes * 1.05 <= Math.max(0, space.quota - space.usage);

export const nearlyFull = (space: StorageSpace | null): boolean =>
  space !== null && space.usage / space.quota >= 0.8;

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${Number((bytes / 1e9).toFixed(1))} GB`;
  if (bytes >= 1e6) return `${Number((bytes / 1e6).toFixed(1))} MB`;
  if (bytes >= 1e3) return `${Number((bytes / 1e3).toFixed(1))} KB`;
  return `${bytes} B`;
}

/** Also used before Posta prepares a batch (which can convert a video). */
export async function checkImportSpace(files: readonly File[], projectBytes = 0): Promise<string | null> {
  const bytes = files.reduce((total, file) => total + file.size, 0);
  if (importExceedsProjectLimit(projectBytes, bytes)) return `${files.length === 1 ? "This file would" : "These files would"} take this project over the 500 MB limit. Remove some media or choose smaller files.`;
  if (fits(bytes, await readSpace())) return null;
  const subject = files.length === 1
    ? `This ${formatBytes(bytes)} ${files[0]!.type.startsWith("video/") ? "video" : "file"} doesn't fit`
    : `These files (${formatBytes(bytes)}) don't fit`;
  return `${subject} in the space this browser has left for Posta. Open Storage to free deleted files, or free up disk space and try again.`;
}
