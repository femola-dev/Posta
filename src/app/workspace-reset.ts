// The crash screen's last resort: forget the saved workspace and start over.

import { installedWorkspaceStorage, workspaceKey } from "./workspace-storage-setup";
import { backupStartedKey, documentNameKey, isWorkSetting, lastCopyKey, lastDownloadKey } from "../posta/work-settings";
import { forgetProjectSaveTarget } from "./project-save-target";

/**
 * Removes the workspace (IndexedDB, and any older copy in localStorage) and
 * Posta's settings, then reloads. Stored files are cleaned up as unused.
 */
export async function resetWorkspace(): Promise<void> {
  await forgetProjectSaveTarget();
  try {
    await installedWorkspaceStorage()?.removeItem(workspaceKey);
  } catch (error) {
    console.error("Couldn't remove the saved workspace.", error);
  }
  try {
    const settings: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key !== null && isWorkSetting(key)) settings.push(key);
    }
    localStorage.removeItem(workspaceKey);
    localStorage.removeItem(lastCopyKey);
    localStorage.removeItem(backupStartedKey);
    localStorage.removeItem(documentNameKey);
    localStorage.removeItem(lastDownloadKey);
    sessionStorage.removeItem("posta:opened-copy");
    for (const key of settings) localStorage.removeItem(key);
  } catch {
    // Nothing more can be done without storage.
  }
  window.location.reload();
}
