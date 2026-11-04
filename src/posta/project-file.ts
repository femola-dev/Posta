// A .posta file is a ZIP: a deflated manifest and uncompressed media Blobs.
// The ZIP headers are small byte arrays; media stays backed by IndexedDB / the
// chosen File. Saving and opening a video must not make a second video buffer.
// fflate's deflate loads only when a project is saved.
const encoder = new TextEncoder(), decoder = new TextDecoder();
const strToU8 = (text: string): Uint8Array<ArrayBuffer> => encoder.encode(text) as Uint8Array<ArrayBuffer>;
const strFromU8 = (bytes: Uint8Array): string => decoder.decode(bytes);
import { inflateProjectEntry } from "./inflate-project-worker";
import { collectToolcraftMediaResourceRefs } from "@/toolcraft/runtime/source-assets/repository/resource-reachability";
import { exceedsProjectLimit, projectLimitMessage } from "./project-limits";

export const projectFileExtension = ".posta";
export const projectFileAccept = ".posta,.zip,application/zip";
export type ProjectResource = Readonly<{ blob: Blob; contentType: string; dependencies: readonly string[]; ref: string }>;
export type PostaProject = Readonly<{
  savedAt: string;
  missingRefs: readonly string[];
  postaVersion: string;
  resources: readonly ProjectResource[];
  settings: Readonly<Record<string, string>>;
  workspace: Readonly<Record<string, unknown>>;
}>;
export class ProjectFileError extends Error { override name = "ProjectFileError"; }
const notAProject = "This file isn't a Posta project. Choose a .posta file saved from Posta.";
const damaged = "This project file is damaged and can't be opened.";
const missing = "This project file is missing some of its media and can't be opened.";
const maxZip = 0xffff_ffff;
const tooLarge = "This project is larger than 4 GB, so it can't be saved as one file yet. Remove some videos and try again.";
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isRef = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.trim() === value;

export function workspaceResourceRefs(workspace: unknown): ReadonlySet<string> {
  return isRecord(workspace) && isRecord(workspace.state) ? collectToolcraftMediaResourceRefs(workspace.state.mediaAssets) : new Set();
}

export async function gatherProjectResources(roots: Iterable<string>, get: (ref: string) => Promise<Omit<ProjectResource, "ref"> | null>) {
  const pending = [...roots], seen = new Set<string>();
  const resources: ProjectResource[] = [], missingRefs: string[] = [];
  for (let index = 0; index < pending.length; index++) {
    const ref = pending[index]!;
    if (seen.has(ref)) continue;
    seen.add(ref);
    const entry = await get(ref);
    if (!entry) { missingRefs.push(ref); continue; }
    resources.push({ blob: entry.blob, contentType: entry.contentType, dependencies: [...entry.dependencies], ref });
    pending.push(...entry.dependencies);
  }
  return { missingRefs: missingRefs.sort(), resources };
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb8_8320 : 0);
  return crc >>> 0;
});
/** An unfinished CRC can be fed another chunk. Finalize with xor -1. */
export function crc32(bytes: Uint8Array, crc = 0xffff_ffff): number {
  // An index loop: the byte iterator was several times slower on big media.
  for (let index = 0, length = bytes.length; index < length; index++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[index]!) & 255]!;
  return crc >>> 0;
}

// Resource refs name their content (a hash), so a file's CRC never changes:
// later saves, and saves after opening a project, reuse it instead of
// re-reading every photo and video. Keyed with the size as a cheap guard.
const resourceCrcs = new Map<string, number>();
const crcKey = (ref: string, size: number) => `${ref}:${size}`;
async function resourceCrc32(ref: string, blob: Blob): Promise<number> {
  const key = crcKey(ref, blob.size);
  const known = resourceCrcs.get(key);
  if (known !== undefined) return known;
  const crc = await blobCrc32(blob);
  resourceCrcs.set(key, crc);
  return crc;
}
/** Tests: forget the CRCs learned so far. */
export function clearResourceCrcCache(): void { resourceCrcs.clear(); }
export async function blobCrc32(blob: Blob): Promise<number> {
  const chunkSize = 256 * 1024;
  const readSize = 4 * 1024 * 1024;
  let crc = 0xffff_ffff;
  let yieldedAt = Date.now();
  // Some WebKit builds fail I/O on large Blob streams. Scan bounded slices
  // instead: at most 4 MB of bytes, each byte read once, never a media buffer.
  for (let start = 0; start < blob.size; start += readSize) {
    const bytes = new Uint8Array(await blob.slice(start, start + readSize).arrayBuffer());
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      crc = crc32(bytes.subarray(offset, offset + chunkSize), crc);
      // Resolved reads can stay in microtasks without letting the UI paint.
      if (Date.now() - yieldedAt >= 8) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        yieldedAt = Date.now();
      }
    }
  }
  return (crc ^ 0xffff_ffff) >>> 0;
}

type ZipEntry = { name: Uint8Array<ArrayBuffer>; crc: number; method: number; size: number; compressed: number; offset: number };
const header = (size: number) => { const bytes = new Uint8Array(size); return { bytes, view: new DataView(bytes.buffer) }; };
function zipHeader(entry: ZipEntry, central: boolean): Uint8Array<ArrayBuffer> {
  const { bytes, view } = header((central ? 46 : 30) + entry.name.length);
  view.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
  const shift = central ? 2 : 0;
  if (central) { view.setUint16(4, 20, true); view.setUint32(42, entry.offset, true); }
  view.setUint16(central ? 6 : 4, 20, true);
  // UTF-8 names, Jan 1 1980 (valid DOS date), no data descriptors.
  view.setUint16(central ? 8 : 6, 0x800, true);
  view.setUint16(central ? 10 : 8, entry.method, true);
  view.setUint16(central ? 14 : 12, 33, true);
  view.setUint32(14 + shift, entry.crc, true);
  view.setUint32(18 + shift, entry.compressed, true);
  view.setUint32(22 + shift, entry.size, true);
  view.setUint16(26 + shift, entry.name.length, true);
  bytes.set(entry.name, central ? 46 : 30);
  return bytes;
}

export async function writeProjectArchive(project: PostaProject): Promise<Blob> {
  // Check before reading any media, including with synthetic sizes in tests.
  if (project.resources.reduce((sum, resource) => sum + resource.blob.size, 0) >= maxZip || project.resources.length >= 65534) throw new ProjectFileError(tooLarge);
  const unique = [...new Map(project.resources.map((resource) => [resource.ref, resource])).values()];
  const resources = unique.map(({ blob, ...resource }) => ({ ...resource, path: `media/${resource.ref}`, size: blob.size }));
  const manifest = strToU8(JSON.stringify({ ...project, format: "posta-project", formatVersion: 2, resources }));
  if (exceedsProjectLimit(manifest.length + unique.reduce((sum, resource) => sum + resource.blob.size, 0))) throw new ProjectFileError(projectLimitMessage);
  const { deflateSync } = await import("fflate");
  const compressed = deflateSync(manifest);
  const expectedSize = unique.reduce((sum, resource) => sum + resource.blob.size + 76 + 2 * strToU8(`media/${resource.ref}`).length, 0)
    + compressed.length + 76 + 2 * "project.json".length + 22;
  if (exceedsProjectLimit(expectedSize)) throw new ProjectFileError(projectLimitMessage);
  if (expectedSize > maxZip) throw new ProjectFileError(tooLarge);
  const parts: BlobPart[] = [], directory: BlobPart[] = [];
  let offset = 0;
  const add = async (path: string, blob: Blob, method: number, size = blob.size, crc?: number) => {
    const name = strToU8(path);
    if (name.length > 65535) throw new ProjectFileError(tooLarge);
    const entry: ZipEntry = { name, crc: crc ?? await blobCrc32(blob), method, size, compressed: blob.size, offset };
    const local = zipHeader(entry, false);
    parts.push(local, blob);
    directory.push(zipHeader(entry, true));
    offset += local.length + blob.size;
  };
  for (const resource of unique) await add(`media/${resource.ref}`, resource.blob, 0, resource.blob.size, await resourceCrc32(resource.ref, resource.blob));
  await add("project.json", new Blob([compressed]), 8, manifest.length, (crc32(manifest) ^ 0xffff_ffff) >>> 0);
  const central = new Blob(directory);
  if (offset + central.size + 22 > maxZip) throw new ProjectFileError(tooLarge);
  const end = header(22);
  end.view.setUint32(0, 0x06054b50, true);
  end.view.setUint16(8, unique.length + 1, true);
  end.view.setUint16(10, unique.length + 1, true);
  end.view.setUint32(12, central.size, true);
  end.view.setUint32(16, offset, true);
  return new Blob([...parts, central, end.bytes], { type: "application/zip" });
}

type ReadEntry = { crc: number; method: number; size: number; compressed: number; offset: number; flags: number; name: string; limit: number };
async function zipDirectory(file: Blob): Promise<Map<string, ReadEntry>> {
  const tailStart = Math.max(0, file.size - 65535 - 22);
  const tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && (tail.getUint32(end, true) !== 0x06054b50 || end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)) end--;
  if (end < 0) {
    const signature = new DataView(await file.slice(0, 4).arrayBuffer());
    throw new ProjectFileError(signature.byteLength === 4 && signature.getUint32(0, true) === 0x04034b50 ? damaged : notAProject);
  }
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (tail.getUint32(end + 4, true) !== 0 || tail.getUint16(end + 8, true) !== count || count === 65535 || start + size !== tailStart + end) throw new ProjectFileError(damaged);
  const bytes = new Uint8Array(await file.slice(start, start + size).arrayBuffer());
  const view = new DataView(bytes.buffer), entries = new Map<string, ReadEntry>();
  let at = 0;
  for (let index = 0; index < count; index++) {
    if (at + 46 > size || view.getUint32(at, true) !== 0x02014b50) throw new ProjectFileError(damaged);
    const nameSize = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true);
    if (at + 46 + nameSize + extra + comment > size) throw new ProjectFileError(damaged);
    const name = strFromU8(bytes.subarray(at + 46, at + 46 + nameSize));
    const entry = { name, limit: start, flags: view.getUint16(at + 8, true), method: view.getUint16(at + 10, true), crc: view.getUint32(at + 16, true), compressed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), offset: view.getUint32(at + 42, true) };
    if (entries.has(name) || entry.flags & 1 || ![0, 8].includes(entry.method) || entry.offset + 30 + entry.compressed > start || view.getUint16(at + 34, true) !== 0) throw new ProjectFileError(damaged);
    entries.set(name, entry);
    at += 46 + nameSize + extra + comment;
  }
  if (at !== size) throw new ProjectFileError(damaged);
  // Re-zipped projects may be small on disk but much larger when inflated.
  // Check declared expanded sizes before reading or inflating any member.
  if (exceedsProjectLimit([...entries.values()].reduce((total, entry) => total + entry.size, 0))) throw new ProjectFileError(projectLimitMessage);
  return entries;
}

async function readEntry(file: Blob, entry: ReadEntry): Promise<Blob> {
  const local = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer());
  if (local.byteLength !== 30 || local.getUint32(0, true) !== 0x04034b50 || local.getUint16(8, true) !== entry.method || local.getUint16(6, true) !== entry.flags) throw new ProjectFileError(damaged);
  const nameSize = local.getUint16(26, true), extra = local.getUint16(28, true);
  const name = strFromU8(new Uint8Array(await file.slice(entry.offset + 30, entry.offset + 30 + nameSize).arrayBuffer()));
  const start = entry.offset + 30 + nameSize + extra;
  if (name !== entry.name || start + entry.compressed > entry.limit) throw new ProjectFileError(damaged);
  if (!(entry.flags & 8) && (local.getUint32(14, true) !== entry.crc || local.getUint32(18, true) !== entry.compressed || local.getUint32(22, true) !== entry.size)) throw new ProjectFileError(damaged);
  const slice = file.slice(start, start + entry.compressed);
  const blob = entry.method === 0 ? slice : await inflateProjectEntry(slice, entry.size);
  if (blob.size !== entry.size || await blobCrc32(blob) !== entry.crc) throw new ProjectFileError(damaged);
  return blob;
}

export async function readProjectArchive(file: Blob): Promise<PostaProject> {
  try {
    if (exceedsProjectLimit(file.size)) throw new ProjectFileError(projectLimitMessage);
    const entries = await zipDirectory(file), manifestEntry = entries.get("project.json");
    if (!manifestEntry) throw new ProjectFileError(notAProject);
    const manifest: unknown = JSON.parse(await (await readEntry(file, manifestEntry)).text());
    if (!isRecord(manifest)) throw new ProjectFileError(damaged);
    if (manifest.format !== "posta-project") throw new ProjectFileError(notAProject);
    if (typeof manifest.formatVersion === "number" && manifest.formatVersion > 2) throw new ProjectFileError("This project was saved by a newer version of Posta. Open it in the latest Posta.");
    if (![1, 2].includes(manifest.formatVersion as number) || !isRecord(manifest.workspace) || !isRecord(manifest.settings) || !Array.isArray(manifest.resources) || !Array.isArray(manifest.missingRefs) || !manifest.missingRefs.every(isRef)) throw new ProjectFileError(damaged);
    const resources: ProjectResource[] = [], seen = new Set<string>(), consumed = new Set(["project.json"]);
    for (const resource of manifest.resources) {
      if (!isRecord(resource) || !isRef(resource.ref) || seen.has(resource.ref) || typeof resource.path !== "string" || typeof resource.contentType !== "string" || !resource.contentType.trim() || !Array.isArray(resource.dependencies) || !resource.dependencies.every(isRef) || resource.dependencies.includes(resource.ref)) throw new ProjectFileError(damaged);
      seen.add(resource.ref);
      const entry = entries.get(resource.path);
      if (!entry) throw new ProjectFileError(missing);
      const blob = await readEntry(file, entry);
      // Verified against the file's CRC above; the next save can reuse it.
      if (entry.method === 0) resourceCrcs.set(crcKey(resource.ref, blob.size), entry.crc);
      consumed.add(resource.path);
      if (manifest.formatVersion === 2 && resource.size !== blob.size) throw new ProjectFileError(damaged);
      resources.push({ ref: resource.ref, blob: blob.slice(0, blob.size, resource.contentType), contentType: resource.contentType, dependencies: resource.dependencies });
    }
    const missingRefs = new Set(manifest.missingRefs as string[]);
    for (const ref of [...workspaceResourceRefs(manifest.workspace), ...resources.flatMap((resource) => [...resource.dependencies])]) {
      if (!seen.has(ref) && !missingRefs.has(ref)) throw new ProjectFileError(missing);
    }
    // Finder can add metadata entries. Validate their CRC too, even though
    // they aren't part of the project and never go into browser storage.
    for (const [path, entry] of entries) if (!consumed.has(path)) await readEntry(file, entry);
    const settings: Record<string, string> = {};
    for (const [key, value] of Object.entries(manifest.settings)) {
      if (typeof value !== "string") throw new ProjectFileError(damaged);
      settings[key] = value;
    }
    return { savedAt: String(manifest.savedAt ?? manifest.exportedAt ?? ""), postaVersion: String(manifest.postaVersion ?? ""), workspace: manifest.workspace, settings, resources, missingRefs: manifest.missingRefs };
  } catch (error) {
    if (error instanceof ProjectFileError) throw error;
    throw new ProjectFileError(damaged);
  }
}

export function projectFileName(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `posta-project-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}${projectFileExtension}`;
}
