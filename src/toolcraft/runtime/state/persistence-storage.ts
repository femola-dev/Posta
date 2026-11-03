// Posta fork: the saved workspace can live somewhere other than
// window.localStorage. Posta keeps it in IndexedDB (localStorage is capped at
// about 5 MB), read once before the app renders, so the runtime still reads it
// synchronously here and gets a promise back from each write.

export type ToolcraftWorkspaceStorage = {
  // Posta fork: opening a project replaces storage before reloading. Don't
  // flush the outgoing editor or ask to save it during that replacement.
  replacing?: boolean;
  /** Posta fork: another tab replaced the stored workspace. */
  subscribe?: (listener: () => void) => () => void;
  getItem(key: string): string | null;
  /** Posta: collection must protect the last successful write, not a failed edit. */
  readonly durableStorage?: Pick<Storage, "getItem" | "key" | "length">;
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
