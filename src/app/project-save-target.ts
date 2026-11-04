// A file handle is device-only. The local token prevents an old destination
// being resurrected after Open / Reset if clearing IndexedDB ever fails.
import { createProjectFileSaver, type ProjectFileHandle, type ProjectSaveTargetStore } from "../posta/project-file-save";
import { saveFileBindingKey } from "../posta/work-settings";

type PickerWindow = Window & { showSaveFilePicker?: (options: {
  id: string; suggestedName: string; types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<ProjectFileHandle> };
const databaseName = "posta-project-file";

async function savedTarget(mode: "read" | "write" | "clear", value?: { token: string; handle: ProjectFileHandle }): Promise<{ token: string; handle: ProjectFileHandle } | null> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("file");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("file", mode === "read" ? "readonly" : "readwrite");
      const store = transaction.objectStore("file");
      const request = mode === "read" ? store.get("project") : mode === "write" ? store.put(value, "project") : store.delete("project");
      transaction.oncomplete = () => resolve(mode === "read" ? request.result ?? null : null);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally { db.close(); }
}

const targetStore: ProjectSaveTargetStore = {
  async read() {
    const token = localStorage.getItem(saveFileBindingKey);
    if (!token) return null;
    const stored = await savedTarget("read");
    return stored?.token === token && typeof stored.handle?.createWritable === "function" ? stored.handle : null;
  },
  async write(handle) {
    try {
      const token = crypto.randomUUID();
      localStorage.setItem(saveFileBindingKey, token);
      await savedTarget("write", { token, handle });
    } catch {
      try { localStorage.removeItem(saveFileBindingKey); } catch { /* A blocked setting cannot be loaded either. */ }
    }
  },
  async clear() {
    let token: string | null = null;
    try { token = localStorage.getItem(saveFileBindingKey); localStorage.removeItem(saveFileBindingKey); } catch { /* No durable association when settings are blocked. */ }
    if (token) await savedTarget("clear").catch(() => undefined);
  },
};

function download(blob: Blob, name: string): void {
  // Not application/zip: Safari unzips a downloaded zip into a folder,
  // which can't be opened as a project.
  const url = URL.createObjectURL(blob.slice(0, blob.size, "application/octet-stream")), link = document.createElement("a");
  link.href = url; link.download = name; link.hidden = true;
  document.body.append(link);
  try { link.click(); } finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000); }
}

const picker = typeof window === "undefined" ? undefined : (window as PickerWindow).showSaveFilePicker;
export const projectFileSaver = createProjectFileSaver({
  pickFile: picker ? () => picker.call(window, {
    id: "posta-project", suggestedName: "posta-project.posta",
    types: [{ description: "Posta project", accept: { "application/zip": [".posta"] } }],
  }) : undefined,
  store: targetStore,
  download,
});

export const projectFileSaveSupported = () => projectFileSaver.supported;
export const forgetProjectSaveTarget = () => projectFileSaver.forget();
export async function loadProjectSaveTarget(): Promise<void> {
  // A missing / unresponsive settings database must not stop the editor.
  await Promise.race([projectFileSaver.load(), new Promise<void>((resolve) => window.setTimeout(resolve, 1_000))]);
}
