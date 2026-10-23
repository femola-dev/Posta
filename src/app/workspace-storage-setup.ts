// Opens the saved workspace (src/posta/workspace-storage.ts) before the app
// renders and hands it to the runtime. If IndexedDB can't be opened (site data
// blocked) or doesn't answer, the app still starts, reports that it can't save
// and keeps what it could read from an older save in localStorage.

import { getToolcraftPersistenceKey } from "@/toolcraft/runtime/composition/public-persistence";
import { installToolcraftWorkspaceStorage } from "@/toolcraft/runtime/state/persistence-storage";

import {
  loadWorkspaceStorage,
  openIndexedDbWorkspaceBackend,
  openWorkspaceChannel,
  type WorkspaceStorage,
} from "../posta/workspace-storage";
import { appSchema } from "./app-schema";

export const workspaceKey = getToolcraftPersistenceKey(appSchema.persistence)!;

// Some Safari versions never answer the first IndexedDB open of a page.
const openTimeoutMs = 8_000;

let installed: WorkspaceStorage | undefined;

const legacyStorage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export async function installWorkspaceStorage(): Promise<WorkspaceStorage> {
  const backend = await Promise.race([
    openIndexedDbWorkspaceBackend(),
    new Promise<Error>((resolve) => window.setTimeout(() => resolve(new DOMException("IndexedDB didn't answer.", "InvalidStateError")), openTimeoutMs)),
  ]);
  installed = await loadWorkspaceStorage({ backend, channel: openWorkspaceChannel(), keys: [workspaceKey], legacy: legacyStorage() });
  installToolcraftWorkspaceStorage(installed);
  return installed;
}

/** The workspace storage, once installed. */
export function installedWorkspaceStorage(): WorkspaceStorage | undefined {
  return installed;
}
