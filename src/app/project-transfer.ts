// Browser side of project files. Read the live store first, even if browser
// saving failed or the editor crashed; otherwise use the IndexedDB workspace.
import { createToolcraftPersistenceSnapshot, parseToolcraftPersistenceSnapshotResult } from "@/toolcraft/runtime/composition/public-persistence";
import { prepareToolcraftPersistenceFlush } from "@/toolcraft/runtime/react/app-shell/persistence-flush-preparation";
import { createIndexedDbToolcraftBinaryAssetRepository } from "@/toolcraft/runtime/source-assets/repository/indexeddb-binary-asset-repository";
import { readToolcraftPersistedResourceRefs } from "@/toolcraft/runtime/state/persistence-resource-refs";
import { getToolcraftWorkspaceStorage } from "@/toolcraft/runtime/state/persistence-storage";
import type { ToolcraftExternalStore } from "@/toolcraft/runtime/state/toolcraft-external-store";
import { clearLastDownload, recordDocumentName, recordLastCopy, recordLastDownload } from "../posta/backup-status";
import { gatherProjectResources, projectFileName, readProjectArchive, ProjectFileError, workspaceResourceRefs, writeProjectArchive, type PostaProject } from "../posta/project-file";
import { record } from "../posta/read-values";
import { defaultBackground, postaTargets, readDeck, slideDefaults } from "../posta/slide-model";
import { checkImportSpace, fits, formatBytes, readSpace } from "../posta/storage-space";
import { exceedsProjectLimit, importExceedsProjectLimit, projectLimitMessage } from "../posta/project-limits";
import { requestPersistentStorage } from "../posta/storage-persistence";
import { latestPostaVersion } from "../posta/versions";
import { isWorkSetting, readWorkSettings } from "../posta/work-settings";
import { appSchema } from "./app-schema";
import { installedWorkspaceStorage, workspaceKey } from "./workspace-storage-setup";
import { forgetProjectSaveTarget, projectFileSaver } from "./project-save-target";
import type { ProjectSaveResult } from "../posta/project-file-save";
import { areToolcraftBinaryAssetDescriptorsEqual, describeToolcraftBinaryAsset } from "@/toolcraft/runtime/source-assets/repository/binary-asset-repository";

let workspaceStore: ToolcraftExternalStore | null = null;
let opening = false;
const openingListeners = new Set<() => void>();
export const isOpeningProject = () => opening;
export function subscribeProjectOpening(listener: () => void): () => void {
  openingListeners.add(listener);
  return () => { openingListeners.delete(listener); };
}
function setOpening(value: boolean): void {
  opening = value;
  for (const listener of openingListeners) listener();
}
export function registerWorkspaceStore(store: ToolcraftExternalStore): void { workspaceStore = store; }
export function openProjectRepository() {
  return createIndexedDbToolcraftBinaryAssetRepository({
    getPersistedResourceRefs: () => readToolcraftPersistedResourceRefs(() => getToolcraftWorkspaceStorage()),
  });
}
export function readWorkspace(prepare = false): Record<string, unknown> | null {
  if (workspaceStore) {
    if (prepare) prepareToolcraftPersistenceFlush(workspaceStore);
    // getState includes a text edit / drag still being authored.
    const state = workspaceStore.getState();
    const snapshot = createToolcraftPersistenceSnapshot(state, state.schema.persistence);
    if (snapshot) return JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
  }
  try {
    const raw = installedWorkspaceStorage()?.getItem(workspaceKey);
    return raw ? JSON.parse(raw) as Record<string, unknown> : null;
  } catch { return null; }
}

/** Default work can include the initial deck migration and panel setup. */
export function workspaceIsDefault(workspace: unknown): boolean {
  const state = record(record(workspace).state), values = record(state.values);
  if (Array.isArray(state.mediaAssets) && state.mediaAssets.length) return false;
  const deck = readDeck(values);
  if (deck.format !== "reel" || deck.background !== defaultBackground || deck.slides.length !== 1) return false;
  const { id: _id, ...slide } = deck.slides[0]!;
  if (JSON.stringify(slide) !== JSON.stringify(slideDefaults)) return false;
  const size = record(record(state.canvas).size);
  if (size.width !== undefined && (size.width !== 1080 || size.height !== 1920)) return false;
  const defaults = workspaceStore?.getState().defaults ?? {};
  return Object.entries(values).every(([key, value]) => {
    if (key === postaTargets.deck || key === postaTargets.selection) return true;
    if (key === postaTargets.layout) return value === null || Object.keys(record(value)).length === 0;
    return JSON.stringify(value) === JSON.stringify(defaults[key]);
  });
}
function readSettings(): Record<string, string> {
  try { return readWorkSettings(localStorage); } catch { return {}; }
}

export async function createProjectFile() {
  const workspace = readWorkspace(true);
  if (!workspace) throw new ProjectFileError("There is no saved work in this browser to download.");
  let repository: ReturnType<typeof openProjectRepository> | null = null;
  try { repository = openProjectRepository(); } catch { /* Still rescue work without media storage. */ }
  try {
    const { resources, missingRefs } = await gatherProjectResources(workspaceResourceRefs(workspace), async (ref) => {
      try { return repository ? await repository.get(ref) : null; }
      catch { return null; } // Rescue the workspace even when media storage is blocked.
    });
    const blob = await writeProjectArchive({ savedAt: new Date().toISOString(), postaVersion: latestPostaVersion, workspace, settings: readSettings(), resources, missingRefs });
    return { blob, fileName: projectFileName(new Date()), missing: missingRefs.length, workspace };
  } finally { await repository?.dispose().catch(() => undefined); }
}

export type SavedProjectResult = ProjectSaveResult & { missing?: number };
let saving: Promise<SavedProjectResult> | null = null;
export function saveProject({ saveAs = false, downloadOnly = false }: { saveAs?: boolean; downloadOnly?: boolean } = {}): Promise<SavedProjectResult> {
  if (saving) return saving;
  let built: Awaited<ReturnType<typeof createProjectFile>> | undefined;
  // save() requests the picker / permission now, before building the archive
  // would consume the user activation that opened this Save action.
  saving = projectFileSaver.save(async () => {
    built = await createProjectFile();
    return built.blob;
  }, { saveAs, downloadOnly }).then((result) => {
    if (result.status === "saved" && built) { recordLastCopy(built.workspace, new Date(), "file"); clearLastDownload(); }
    // A download may or may not be kept: the chip says "Downloaded", never "saved".
    if (result.status === "downloaded" && built) recordLastDownload(built.workspace);
    if (result.status !== "cancelled") recordDocumentName(result.fileName);
    return { ...result, missing: built?.missing ?? 0 };
  }).finally(() => { saving = null; });
  return saving;
}

export function projectSaveMessage(result: SavedProjectResult): string {
  if (result.status === "cancelled") return "";
  const message = result.status === "saved" ? `Saved to ${result.fileName}.` : "Download started. Posta can't confirm whether you saved the file.";
  return result.missing ? `${message} ${projectMissingMessage(result.missing)}` : message;
}

export async function readProjectFile(file: Blob): Promise<PostaProject> {
  const project = await readProjectArchive(file);
  const parsed = parseToolcraftPersistenceSnapshotResult(appSchema, JSON.stringify(project.workspace));
  if (parsed.kind === "incompatible-version") throw new ProjectFileError("This project was saved by a version of Posta that can't open here. Open it in the latest Posta.");
  if (parsed.kind !== "current") throw new ProjectFileError("This project file is damaged and can't be opened.");
  return project;
}

export async function projectResourceSize(): Promise<number> {
  const repository = openProjectRepository();
  try {
    if (repository.describe) {
      const pending = [...workspaceResourceRefs(readWorkspace())], seen = new Set<string>();
      let bytes = 0;
      for (let index = 0; index < pending.length; index++) {
        const ref = pending[index]!;
        if (seen.has(ref)) continue;
        seen.add(ref);
        const entry = await repository.describe(ref);
        if (entry) { bytes += entry.size; pending.push(...entry.dependencies); }
      }
      return bytes;
    }
    const { resources } = await gatherProjectResources(workspaceResourceRefs(readWorkspace()), (ref) => repository.get(ref));
    return resources.reduce((sum, resource) => sum + resource.blob.size, 0);
  } finally { await repository.dispose(); }
}

/** Current library files (including unplaced media) plus workspace/settings. */
export async function projectSize(): Promise<number> {
  return await projectResourceSize() + new TextEncoder().encode(JSON.stringify({ workspace: readWorkspace(), settings: readSettings() })).length;
}

/** Used by every upload path, including batches before video preparation. */
export async function checkProjectImport(files: readonly File[]): Promise<string | null> {
  // Reject a clearly oversized batch without opening IndexedDB or decoding it.
  if (importExceedsProjectLimit(0, files.reduce((sum, file) => sum + file.size, 0))) return checkImportSpace(files);
  try {
    return await checkImportSpace(files, await projectSize());
  } catch {
    return "Couldn't check this project's size. Reload and try again.";
  }
}

/** `name`: the opened file's name, shown on the File menu chip. */
export async function restoreProject(project: PostaProject, name?: string): Promise<void> {
  const bytes = project.resources.reduce((total, resource) => total + resource.blob.size, 0);
  const metadataBytes = new TextEncoder().encode(JSON.stringify({ ...project, resources: [] })).length;
  if (exceedsProjectLimit(bytes + metadataBytes)) throw new ProjectFileError(projectLimitMessage);
  const storage = installedWorkspaceStorage();
  if (!storage || storage.unavailable) throw new ProjectFileError("This browser can't store media for Posta, so the project can't be opened here.");
  let repository: ReturnType<typeof openProjectRepository> | null = null;
  let lease: Awaited<ReturnType<ReturnType<typeof openProjectRepository>["beginLease"]>> | null = null;
  try {
    if (project.resources.length) {
      try {
        repository = openProjectRepository();
      } catch { throw new ProjectFileError("This browser can't store media for Posta, so the project can't be opened here."); }
      // Matching files already in this browser need no duplicate staging.
      const incoming = [];
      for (const resource of project.resources) {
        const stored = repository.describe ? await repository.describe(resource.ref) : await repository.get(resource.ref).then((entry) => entry && describeToolcraftBinaryAsset(entry));
        if (!stored || !areToolcraftBinaryAssetDescriptorsEqual(stored, describeToolcraftBinaryAsset({ ...resource, durable: true }))) incoming.push(resource);
      }
      const needed = incoming.reduce((sum, resource) => sum + resource.blob.size, 0) + metadataBytes;
      if (!fits(needed, await readSpace())) throw new ProjectFileError(`Opening this project needs about ${formatBytes(needed)} of additional browser space. Use Storage to free deleted files, or free disk space and try again. Your current work was kept.`);
      if (incoming.length) {
        lease = await repository.beginLease(`posta-open-project-${crypto.randomUUID()}`);
        for (const resource of incoming) await lease.put(resource.ref, resource.blob, { contentType: resource.contentType, dependencies: resource.dependencies, durable: true });
        await lease.commit();
      }
    } else if (!fits(metadataBytes, await readSpace())) {
      throw new ProjectFileError("There isn't enough browser space for this project's slides. Free disk space and try again. Your current work was kept.");
    }
    setOpening(true);
    storage.replacing = true;
    // A file-input import supplies bytes, not permission to overwrite its
    // original disk file. The next Save must choose this project's own file.
    await forgetProjectSaveTarget();
    await storage.replaceItem(workspaceKey, JSON.stringify(project.workspace));
    // Settings may be blocked even though IndexedDB works; don't turn a
    // completed workspace replacement into a false "current work kept" error.
    try {
      for (const key of Object.keys(readSettings())) localStorage.removeItem(key);
      for (const [key, value] of Object.entries(project.settings)) if (isWorkSetting(key)) localStorage.setItem(key, value);
      sessionStorage.setItem("posta:opened-copy", "1");
    } catch { /* The workspace and its media are the essential part. */ }
    const savedAt = new Date(project.savedAt);
    recordLastCopy(project.workspace, Number.isFinite(savedAt.getTime()) ? savedAt : new Date(), "opened");
    clearLastDownload();
    if (name) recordDocumentName(name);
  } catch (error) {
    setOpening(false);
    storage.replacing = false;
    await lease?.rollback().catch(() => undefined);
    if (error instanceof ProjectFileError) throw error;
    throw new ProjectFileError("Couldn't open the project, so your current work was kept. The browser may be out of storage space.");
  } finally { await repository?.dispose().catch(() => undefined); }
  await Promise.race([requestPersistentStorage(), new Promise((resolve) => window.setTimeout(resolve, 1_000))]);
  window.location.reload();
}

export function projectMissingMessage(missing: number): string {
  return `${missing === 1 ? "One file" : `${missing} files`} this project uses had already been lost from this browser, so the copy doesn't include ${missing === 1 ? "it" : "them"}.`;
}
