// The crash screen's last resort: forget the saved workspace and start over.
// Project files (Download / Open project and backups) were removed in 0.4.4.0;
// docs/project-backup-log.md records how they worked.

import { installedWorkspaceStorage, workspaceKey } from "./workspace-storage-setup";

// Posta's own localStorage entries describe the work (ruler guides), except
// what describes this device rather than the work.
const deviceOnlyKeys = new Set(["posta:installed-fonts:v1", "posta:reel-default:v1"]);
const isWorkSetting = (key: string) => key.startsWith("posta:") && !deviceOnlyKeys.has(key);

/**
 * Removes the workspace (IndexedDB, and any older copy in localStorage) and
 * Posta's settings, then reloads. Stored files are cleaned up as unused.
 */
export async function resetWorkspace(): Promise<void> {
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
    for (const key of settings) localStorage.removeItem(key);
  } catch {
    // Nothing more can be done without storage.
  }
  window.location.reload();
}
