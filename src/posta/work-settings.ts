// Only settings belonging to the work travel with a project. Font permissions,
// old migration flags and copy history describe this browser, not the project.
export const lastCopyKey = "posta:last-copy:v1";
export const backupStartedKey = "posta:backup-started:v1";
export const saveFileBindingKey = "posta:save-file:v1";
// The project file's name (the File menu chip) and the last download, which
// can't be confirmed as saved.
export const documentNameKey = "posta:document-name:v1";
export const lastDownloadKey = "posta:last-download:v1";
const deviceOnlyKeys = new Set(["posta:installed-fonts:v1", "posta:reel-default:v1", lastCopyKey, backupStartedKey, saveFileBindingKey, documentNameKey, lastDownloadKey]);
export const isWorkSetting = (key: string): boolean => key.startsWith("posta:") && !key.startsWith("posta:installed-fonts:") && !deviceOnlyKeys.has(key);

export function readWorkSettings(storage: Storage): Record<string, string> {
  const result: Record<string, string> = {};
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key !== null && isWorkSetting(key)) {
      const value = storage.getItem(key);
      if (value !== null) result[key] = value;
    }
  }
  return result;
}
