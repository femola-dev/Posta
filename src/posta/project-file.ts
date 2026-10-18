// A Posta project file: the whole workspace in one download, so work saved in
// one browser can be kept safe or opened in another. It is a zip (fflate)
// with a ".posta" extension (Safari unpacks downloaded ".zip" files) holding:
//
//   project.json   the saved workspace (the same JSON the app keeps in
//                  localStorage), Posta's own browser settings (ruler guides)
//                  and a list of the stored files
//   resources/<n>  each stored file's bytes: slide media, logos and uploaded
//                  fonts, exactly as the app keeps them in IndexedDB
//
// Framework-independent: the browser side (reading the store and IndexedDB,
// downloading, restoring) is src/app/project-transfer.ts.

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

import { collectToolcraftMediaResourceRefs } from "@/toolcraft/runtime/source-assets/repository/resource-reachability";

export const projectFileExtension = ".posta";
export const projectFileAccept = ".posta,.zip,application/zip";

const manifestPath = "project.json";
const projectFormat = "posta-project";
const projectFormatVersion = 1;

export type ProjectResource = Readonly<{
  bytes: Uint8Array;
  contentType: string;
  dependencies: readonly string[];
  ref: string;
}>;

export type PostaProject = Readonly<{
  exportedAt: string;
  /** Saved files the workspace refers to that this browser no longer had. */
  missingRefs: readonly string[];
  postaVersion: string;
  resources: readonly ProjectResource[];
  /** Posta's own localStorage entries (key → raw value), e.g. ruler guides. */
  settings: Readonly<Record<string, string>>;
  /** The persisted workspace payload: `{ version, state }`. */
  workspace: Readonly<Record<string, unknown>>;
}>;

/** A project file that can't be opened; `message` is shown to the user. */
export class ProjectFileError extends Error {
  override name = "ProjectFileError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRef(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value;
}

/** The stored files a persisted workspace payload refers to. */
export function workspaceResourceRefs(workspace: unknown): ReadonlySet<string> {
  if (!isRecord(workspace) || !isRecord(workspace.state)) return new Set();
  return collectToolcraftMediaResourceRefs(workspace.state.mediaAssets);
}

/**
 * Reads every file `roots` needs (dependencies too) with `get`. Refs the
 * store doesn't have are reported as missing instead of failing the export:
 * the rest of the work is still worth keeping.
 */
export async function gatherProjectResources(
  roots: Iterable<string>,
  get: (ref: string) => Promise<Omit<ProjectResource, "ref"> | null>,
): Promise<{ missingRefs: string[]; resources: ProjectResource[] }> {
  const pending = [...roots];
  const seen = new Set<string>();
  const resources: ProjectResource[] = [];
  const missingRefs: string[] = [];
  while (pending.length > 0) {
    const ref = pending.shift()!;
    if (seen.has(ref)) continue;
    seen.add(ref);
    const entry = await get(ref);
    if (!entry) {
      missingRefs.push(ref);
      continue;
    }
    resources.push({ bytes: entry.bytes, contentType: entry.contentType, dependencies: [...entry.dependencies], ref });
    pending.push(...entry.dependencies);
  }
  return { missingRefs: missingRefs.sort(), resources };
}

export function writeProjectArchive(project: PostaProject): Uint8Array {
  const files: Zippable = {};
  const resources = project.resources.map((resource, index) => {
    const path = `resources/${index}`;
    // Photos, videos and font files are already compressed: store them as is.
    files[path] = [resource.bytes, { level: 0 }];
    return { contentType: resource.contentType, dependencies: resource.dependencies, path, ref: resource.ref };
  });
  const manifest = {
    exportedAt: project.exportedAt,
    format: projectFormat,
    formatVersion: projectFormatVersion,
    missingRefs: project.missingRefs,
    postaVersion: project.postaVersion,
    resources,
    settings: project.settings,
    workspace: project.workspace,
  };
  files[manifestPath] = [strToU8(JSON.stringify(manifest)), { level: 6 }];
  return zipSync(files);
}

const notAProject = "This file isn't a Posta project. Choose a .posta file made with Download project.";

export function readProjectArchive(bytes: Uint8Array): PostaProject {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new ProjectFileError(notAProject);
  }
  const manifestBytes = files[manifestPath];
  if (!manifestBytes) throw new ProjectFileError(notAProject);
  let manifest: unknown;
  try {
    manifest = JSON.parse(strFromU8(manifestBytes));
  } catch {
    throw new ProjectFileError(notAProject);
  }
  if (!isRecord(manifest) || manifest.format !== projectFormat || typeof manifest.formatVersion !== "number") {
    throw new ProjectFileError(notAProject);
  }
  if (manifest.formatVersion > projectFormatVersion) {
    throw new ProjectFileError("This project was saved by a newer version of Posta. Open it in the latest Posta.");
  }
  if (!isRecord(manifest.workspace) || !Array.isArray(manifest.resources) || !isRecord(manifest.settings)) {
    throw new ProjectFileError("This project file is damaged and can't be opened.");
  }

  const resources: ProjectResource[] = [];
  for (const entry of manifest.resources) {
    if (
      !isRecord(entry) ||
      !isRef(entry.ref) ||
      typeof entry.path !== "string" ||
      typeof entry.contentType !== "string" ||
      entry.contentType.trim() === "" ||
      !Array.isArray(entry.dependencies) ||
      !entry.dependencies.every(isRef)
    ) {
      throw new ProjectFileError("This project file is damaged and can't be opened.");
    }
    const data = files[entry.path];
    if (!data) throw new ProjectFileError("This project file is missing some of its media and can't be opened.");
    resources.push({ bytes: data, contentType: entry.contentType, dependencies: entry.dependencies as string[], ref: entry.ref });
  }

  const settings: Record<string, string> = {};
  for (const [key, value] of Object.entries(manifest.settings)) {
    if (typeof value === "string") settings[key] = value;
  }

  return {
    exportedAt: typeof manifest.exportedAt === "string" ? manifest.exportedAt : "",
    missingRefs: Array.isArray(manifest.missingRefs) ? manifest.missingRefs.filter(isRef) : [],
    postaVersion: typeof manifest.postaVersion === "string" ? manifest.postaVersion : "",
    resources,
    settings,
    workspace: manifest.workspace,
  };
}

/** "posta-project-2026-10-17.posta" */
export function projectFileName(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `posta-project-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}${projectFileExtension}`;
}
