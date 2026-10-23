// Posta fork: the saved workspace can live somewhere other than
// window.localStorage. Posta keeps it in IndexedDB (localStorage is capped at
// about 5 MB), read once before the app renders, so the runtime still reads it
// synchronously here and gets a promise back from each write.

export type ToolcraftWorkspaceStorage = {
  getItem(key: string): string | null;
  key(index: number): string | null;
  readonly length: number;
  /** Resolves once the value is stored; rejects with the storage's error. */
  setItem(key: string, value: string): void | Promise<void>;
  /** Set when the storage couldn't be opened: reads still work, writes fail. */
  readonly unavailable?: DOMException;
};

let installed: ToolcraftWorkspaceStorage | undefined;

export function installToolcraftWorkspaceStorage(storage: ToolcraftWorkspaceStorage | undefined): void {
  installed = storage;
}

/** The installed storage, else the browser's own (which may throw when blocked). */
export function getToolcraftWorkspaceStorage(kind: "localStorage" | "sessionStorage" = "localStorage"): ToolcraftWorkspaceStorage {
  return installed ?? window[kind];
}
