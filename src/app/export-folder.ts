// Exports go into one folder the user picks once (the picker opens in
// Downloads, where they make a "Posta" folder), instead of loose in Downloads.
// Chrome, Edge, Brave, Arc and Dia can write to a picked folder (the File
// System Access API); Safari and Firefox can't, so they keep normal downloads.
//
// The folder is remembered in IndexedDB. A browser only shows the picker, or
// asks to use the folder again after a restart, during a click, so the click
// that starts an export asks (prepareExportFolder, run from the runtime's
// action-start hook) and the finished file is written later (saveToExportFolder,
// the runtime's artifact saver). If anything fails, the file downloads as before.

type Permission = "granted" | "denied" | "prompt";
type DirectoryHandle = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: "readwrite" }): Promise<Permission>;
  requestPermission(options: { mode: "readwrite" }): Promise<Permission>;
};
type PickerWindow = {
  showDirectoryPicker(options: { id: string; mode: "readwrite"; startIn: "downloads" }): Promise<DirectoryHandle>;
};

const databaseName = "posta-export-folder";
const storeName = "folder";
const handleKey = "exports";

let folder: DirectoryHandle | null = null;
// The click's answer: the folder to write into, or null for a download.
let pending: Promise<DirectoryHandle | null> | null = null;

/** The browser can write into a picked folder (not under test automation, whose picker can't be answered). */
export function exportFolderSupported(): boolean {
  return typeof window !== "undefined" && "showDirectoryPicker" in window && !navigator.webdriver;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storedFolder(write?: DirectoryHandle): Promise<DirectoryHandle | null> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, write ? "readwrite" : "readonly");
      const request = write ? transaction.objectStore(storeName).put(write, handleKey) : transaction.objectStore(storeName).get(handleKey);
      transaction.oncomplete = () => resolve(write ?? ((request.result as DirectoryHandle | undefined) ?? null));
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Reads the remembered folder; run once when the app starts. */
export async function loadExportFolder(): Promise<void> {
  if (!exportFolderSupported()) return;
  try {
    folder = await storedFolder();
  } catch {
    folder = null;
  }
}

/** Run synchronously in the click that starts an export: picks the folder the first time, or asks to use it again. */
export function prepareExportFolder(): void {
  if (!exportFolderSupported()) return;
  const known = folder;
  pending = known
    ? known.requestPermission({ mode: "readwrite" }).then((state) => (state === "granted" ? known : null), () => null)
    : (window as unknown as PickerWindow).showDirectoryPicker({ id: "posta-exports", mode: "readwrite", startIn: "downloads" }).then(
        async (picked) => {
          folder = picked;
          await storedFolder(picked).catch(() => undefined);
          return picked;
        },
        // Cancelled: this export downloads; the next one asks again.
        () => null,
      );
}

/** Picks a different folder for exports (the Export menu); a cancelled pick keeps the old one. */
export function changeExportFolder(): void {
  if (!exportFolderSupported()) return;
  const previous = folder;
  folder = null;
  prepareExportFolder();
  void pending?.then((picked) => {
    if (!picked) folder = previous;
  });
}

/** The picked folder's name, or null before one is picked. */
export function exportFolderName(): string | null {
  return folder?.name ?? null;
}

/** `name`, or "name (2).ext", "name (3).ext"… when it's taken. */
export async function freeFileName(name: string, taken: (candidate: string) => Promise<boolean>): Promise<string> {
  const dot = name.lastIndexOf(".");
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let candidate = name;
  for (let copy = 2; await taken(candidate); copy += 1) candidate = `${stem} (${copy})${extension}`;
  return candidate;
}

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = fileName;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari starts reading a large blob after click() returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function writeIntoFolder(blob: Blob, fileName: string): Promise<void> {
  const target = await (pending ?? (folder && (await folder.queryPermission({ mode: "readwrite" })) === "granted" ? Promise.resolve(folder) : Promise.resolve(null)));
  if (!target) {
    download(blob, fileName);
    return;
  }
  try {
    const name = await freeFileName(fileName, async (candidate) => {
      try {
        await target.getFileHandle(candidate);
        return true;
      } catch {
        return false;
      }
    });
    const writable = await (await target.getFileHandle(name, { create: true })).createWritable();
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    // The folder was moved or deleted, or isn't writable: ask again next time.
    console.error("Couldn't save into the export folder; downloading instead.", error);
    if (error instanceof DOMException && error.name === "NotFoundError") folder = null;
    download(blob, fileName);
  }
}

/** The runtime's artifact saver: takes every export when the browser supports a folder. */
export function saveToExportFolder(blob: Blob, fileName: string): boolean {
  if (!exportFolderSupported()) return false;
  void writeIntoFolder(blob, fileName);
  return true;
}
