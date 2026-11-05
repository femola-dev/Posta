// Opens the saved workspace (src/posta/workspace-storage.ts) before the app
// renders and hands it to the runtime. If IndexedDB can't be opened (site data
// blocked) or doesn't answer within 30 s, the app still starts, reports that it can't save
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

// Safari can take many seconds to answer the first IndexedDB open of a page
// (and some versions never answer). Say so after a few seconds and keep
// waiting; only then start without browser saving, saying it couldn't open
// (not that site data is blocked).
const slowOpenMs = 8_000;
const openTimeoutMs = 30_000;
let openTimedOut = false;

/** IndexedDB never answered, so this tab couldn't open its saved work (vs site data blocked). */
export function workspaceOpenTimedOut(): boolean {
  return openTimedOut;
}

function showStillOpening(): () => void {
  const note = document.createElement("p");
  note.setAttribute("role", "status");
  note.dataset.postaStillOpening = "";
  note.textContent = "Still opening your work…";
  note.style.cssText = "position:fixed;inset:0;display:grid;place-items:center;margin:0;color:#a1a1a1;font:14px/1.5 Standard,ui-sans-serif,system-ui,sans-serif;background:#0a0a0e;z-index:10";
  const timer = window.setTimeout(() => document.body.append(note), slowOpenMs);
  return () => { window.clearTimeout(timer); note.remove(); };
}

let installed: WorkspaceStorage | undefined;

const legacyStorage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export async function installWorkspaceStorage(): Promise<WorkspaceStorage> {
  const hideNote = showStillOpening();
  const backend = await Promise.race([
    openIndexedDbWorkspaceBackend(),
    new Promise<Error>((resolve) => window.setTimeout(() => {
      openTimedOut = true;
      resolve(new DOMException("IndexedDB didn't answer.", "InvalidStateError"));
    }, openTimeoutMs)),
  ]).finally(hideNote);
  installed = await loadWorkspaceStorage({ backend, channel: openWorkspaceChannel(), keys: [workspaceKey], legacy: legacyStorage() });
  installToolcraftWorkspaceStorage(installed);
  return installed;
}

/** The workspace storage, once installed. */
export function installedWorkspaceStorage(): WorkspaceStorage | undefined {
  return installed;
}
