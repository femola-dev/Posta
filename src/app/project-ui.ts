// One open/save flow for the menu, keyboard, status chip and project drops.
import { useSyncExternalStore } from "react";
import type { PostaProject } from "../posta/project-file";
import { projectSaveMessage, readProjectFile, readWorkspace, restoreProject, saveProject, workspaceIsDefault } from "./project-transfer";
import { projectFileSaver } from "./project-save-target";

type ProjectUI = { saving: boolean; reading: boolean; opening: boolean; pending: { name: string; project: PostaProject } | null; error: string | null; errorTitle: string; message: string | null; fileMenuOpen: boolean; freeUpOpen: boolean };
let state: ProjectUI = { saving: false, reading: false, opening: false, pending: null, error: null, errorTitle: "Can't open project", message: null, fileMenuOpen: false, freeUpOpen: false };
const listeners = new Set<() => void>();
projectFileSaver.subscribe(() => updateProjectUI({ saving: projectFileSaver.getState().saving }));
export function updateProjectUI(patch: Partial<ProjectUI>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}
export function useProjectUI(): ProjectUI {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state);
}
export const projectShortcut = typeof navigator !== "undefined" && /Mac|iPhone|iPad/u.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl+";
export function chooseProject(): void { document.querySelector<HTMLInputElement>("[data-posta-project-input]")?.click(); }
/** Storage lives in the File menu (FileMenu.tsx): showing it opens the menu. */
export function showStorage(): void { updateProjectUI({ fileMenuOpen: true }); }

export async function requestSave(options: { saveAs?: boolean; downloadOnly?: boolean } = {}): Promise<void> {
  if (state.saving || state.opening || state.reading) return;
  updateProjectUI({ saving: true, message: null });
  try {
    const result = await saveProject(options);
    updateProjectUI({ message: projectSaveMessage(result) || null });
  } catch (error) {
    updateProjectUI({ errorTitle: "Can't save project", error: error instanceof Error ? error.message : "Couldn't save the project. Please try again." });
  } finally { updateProjectUI({ saving: false }); }
}
export async function openPendingProject(project = state.pending?.project, name = state.pending?.name): Promise<void> {
  if (!project || state.opening || state.saving) return;
  updateProjectUI({ opening: true, error: null, errorTitle: "Can't open project" });
  try { await restoreProject(project, name); }
  catch (error) { updateProjectUI({ pending: null, error: error instanceof Error ? error.message : "Couldn't open the project." }); }
  finally { updateProjectUI({ opening: false }); }
}
export async function requestOpenProject(file: File): Promise<void> {
  if (state.reading || state.opening || state.saving || state.pending) return;
  updateProjectUI({ reading: true, error: null, errorTitle: "Can't open project", message: null });
  try {
    const project = await readProjectFile(file);
    if (workspaceIsDefault(readWorkspace(true))) await openPendingProject(project, file.name);
    else updateProjectUI({ pending: { name: file.name, project } });
  } catch (error) { updateProjectUI({ error: error instanceof Error ? error.message : "Couldn't open the project." }); }
  finally { updateProjectUI({ reading: false }); }
}
