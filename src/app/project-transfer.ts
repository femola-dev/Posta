// Download project / Open project, and the crash screen's backup and reset.
// The file format is src/posta/project-file.ts. The workspace comes from the
// live store when there is one, so a download still has the latest edits when
// saving to localStorage has failed (storage full); otherwise from the last
// save. The stored files come straight from the runtime's IndexedDB store.

import {
  createToolcraftPersistenceSnapshot,
  getToolcraftPersistenceKey,
  parseToolcraftPersistenceSnapshotResult,
} from "@/toolcraft/runtime/composition/public-persistence";
import type { ToolcraftBinaryAssetRepository } from "@/toolcraft/runtime/source-assets/repository/binary-asset-repository";
import { createIndexedDbToolcraftBinaryAssetRepository } from "@/toolcraft/runtime/source-assets/repository/indexeddb-binary-asset-repository";
import { readToolcraftPersistedResourceRefs } from "@/toolcraft/runtime/state/persistence-resource-refs";
import type { ToolcraftExternalStore } from "@/toolcraft/runtime/state/toolcraft-external-store";

import {
  gatherProjectResources,
  projectFileName,
  readProjectArchive,
  ProjectFileError,
  workspaceResourceRefs,
  writeProjectArchive,
  type PostaProject,
} from "../posta/project-file";
import { requestPersistentStorage } from "../posta/storage-persistence";
import { latestPostaVersion } from "../posta/versions";
import { appSchema } from "./app-schema";

const workspaceKey = getToolcraftPersistenceKey(appSchema.persistence)!;

// Posta's own localStorage entries travel with a project (ruler guides),
// except what describes this device rather than the work, and the flag of
// 1.3.8.0's one-time switch to Reel, which deck-migrations.ts replaced.
const settingsPrefix = "posta:";
const deviceOnlyKeys = new Set(["posta:installed-fonts:v1", "posta:reel-default:v1"]);
const isProjectSetting = (key: string) => key.startsWith(settingsPrefix) && !deviceOnlyKeys.has(key);

let workspaceStore: ToolcraftExternalStore | null = null;

/**
 * The editor registers its store (EditorHosts.tsx). It stays registered after
 * a crash unmounts the editor, so the crash screen's backup has the edits too.
 */
export function registerWorkspaceStore(store: ToolcraftExternalStore): void {
  workspaceStore = store;
}

function openRepository(): ToolcraftBinaryAssetRepository | null {
  try {
    return createIndexedDbToolcraftBinaryAssetRepository({
      getPersistedResourceRefs: () => readToolcraftPersistedResourceRefs(() => window.localStorage),
    });
  } catch {
    return null;
  }
}

function readWorkspace(): Record<string, unknown> | null {
  if (workspaceStore) {
    try {
      const state = workspaceStore.getCommittedState();
      const snapshot = createToolcraftPersistenceSnapshot(state, state.schema.persistence);
      if (snapshot) return JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    } catch {
      // Fall back to the last save.
    }
  }
  try {
    const raw = localStorage.getItem(workspaceKey);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function readSettings(): Record<string, string> {
  const settings: Record<string, string> = {};
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      const value = key === null ? null : localStorage.getItem(key);
      if (key !== null && value !== null && isProjectSetting(key)) settings[key] = value;
    }
  } catch {
    // Settings are a nicety; the workspace is what matters.
  }
  return settings;
}

export async function createProjectFile(): Promise<{ blob: Blob; fileName: string; missing: number }> {
  const workspace = readWorkspace();
  if (!workspace) throw new ProjectFileError("There is no saved work in this browser to download.");
  const repository = openRepository();
  try {
    const { missingRefs, resources } = await gatherProjectResources(workspaceResourceRefs(workspace), async (ref) => {
      // Stored files are Blobs; the zip needs their bytes.
      const entry = repository ? await repository.get(ref) : null;
      return entry ? { bytes: new Uint8Array(await entry.blob.arrayBuffer()), contentType: entry.contentType, dependencies: entry.dependencies } : null;
    });
    const project: PostaProject = {
      exportedAt: new Date().toISOString(),
      missingRefs,
      postaVersion: latestPostaVersion,
      resources,
      settings: readSettings(),
      workspace,
    };
    const bytes = writeProjectArchive(project);
    return {
      blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/zip" }),
      fileName: projectFileName(new Date()),
      missing: missingRefs.length,
    };
  } finally {
    await repository?.dispose();
  }
}

export async function downloadProject(): Promise<{ missing: number }> {
  const { blob, fileName, missing } = await createProjectFile();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  // Safari starts reading a large blob after click() returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { missing };
}

/** Reads and checks a chosen project file; throws ProjectFileError with a message for the user. */
export async function readProjectFile(file: Blob): Promise<PostaProject> {
  const project = readProjectArchive(new Uint8Array(await file.arrayBuffer()));
  const parsed = parseToolcraftPersistenceSnapshotResult(appSchema, JSON.stringify(project.workspace));
  if (parsed.kind === "incompatible-version") {
    throw new ProjectFileError("This project was saved by a version of Posta that can't open here. Open it in the latest Posta.");
  }
  if (parsed.kind !== "current") throw new ProjectFileError("This project file is damaged and can't be opened.");
  return project;
}

/**
 * Replaces the work in this browser with `project`, then reloads. The files go
 * into IndexedDB first and the workspace last, so a failure (storage full)
 * leaves the current work as it was. Once the saved workspace changes, the
 * running editor stops saving (it sees a newer save), so it can't overwrite
 * the project before the reload.
 */
export async function restoreProject(project: PostaProject): Promise<void> {
  if (project.resources.length > 0) {
    const repository = openRepository();
    if (!repository) throw new ProjectFileError("This browser can't store media for Posta, so the project can't be opened here.");
    try {
      const lease = await repository.beginLease(`posta-open-project-${Date.now()}`);
      try {
        for (const resource of project.resources) {
          await lease.put(resource.ref, new Blob([resource.bytes as Uint8Array<ArrayBuffer>], { type: resource.contentType }), {
            contentType: resource.contentType,
            dependencies: resource.dependencies,
            durable: true,
          });
        }
        await lease.commit();
      } catch (error) {
        await lease.rollback().catch(() => undefined);
        throw error;
      }
      // This repository owner keeps the new files from being cleaned up as
      // unused until the saved workspace below refers to them.
      writeWorkspace(project);
    } finally {
      await repository.dispose();
    }
  } else {
    writeWorkspace(project);
  }
  // Opening a project is a good moment to ask the browser to keep it.
  await Promise.race([requestPersistentStorage(), new Promise((resolve) => window.setTimeout(resolve, 1_000))]);
  window.location.reload();
}

function writeWorkspace(project: PostaProject): void {
  localStorage.setItem(workspaceKey, JSON.stringify(project.workspace));
  for (const key of Object.keys(readSettings())) localStorage.removeItem(key);
  for (const [key, value] of Object.entries(project.settings)) {
    if (isProjectSetting(key)) localStorage.setItem(key, value);
  }
}

/** Crash screen: forget the saved workspace (stored files are cleaned up as unused) and start over. */
export function resetWorkspace(): void {
  try {
    localStorage.removeItem(workspaceKey);
    for (const key of Object.keys(readSettings())) localStorage.removeItem(key);
  } catch {
    // Nothing more can be done without storage.
  }
  window.location.reload();
}

/** Download project for buttons without their own error UI. */
export async function downloadProjectOrReport(): Promise<void> {
  try {
    const { missing } = await downloadProject();
    if (missing > 0) window.alert(projectMissingMessage(missing));
  } catch (error) {
    console.error("Could not download the project.", error);
    window.alert(error instanceof ProjectFileError ? error.message : "Couldn't download the project. Please try again.");
  }
}

export function projectMissingMessage(missing: number): string {
  return `${missing === 1 ? "One file" : `${missing} files`} this project uses had already been lost from this browser, so the download doesn't include ${missing === 1 ? "it" : "them"}.`;
}
