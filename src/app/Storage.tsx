// Storage, in the File menu's lower half (FileMenu.tsx), where the release
// list used to be: the project against its 500 MB limit, the browser's space
// split into its parts, and what can be done about it. Free up asks first in
// a dialog that lives outside the menu (FreeUpDialog, in ProjectHost), so the
// question survives the menu closing.

import { useCallback, useEffect, useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from "@/toolcraft/ui";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import { prepareToolcraftPersistenceFlush } from "@/toolcraft/runtime/react/app-shell/persistence-flush-preparation";
import type { ToolcraftBinaryAssetStorageUsage } from "@/toolcraft/runtime/source-assets/repository/binary-asset-repository";
import { formatBytes, readSpace, type StorageSpace } from "../posta/storage-space";
import { setMediaLibraryOpen } from "./MediaLibrary";
import { projectSize } from "./project-transfer";
import { updateProjectUI, useProjectUI } from "./project-ui";
import styles from "./ProjectSafety.module.css";

// The project limit (project-limits.ts) the Project meter fills toward.
const projectLimitBytes = 500 * 1000 * 1000;

/** Project against its 500 MB limit: one bar, amber once it's 80% full. */
function ProjectMeter({ size }: Readonly<{ size: number | null }>) {
  const share = size === null ? 0 : Math.min(1, size / projectLimitBytes);
  const nearlyFull = share >= 0.8;
  return (
    <div className={styles.figure}>
      <div className={styles.figureHead}>
        <span>Project</span>
        <span>{size === null ? "Checking…" : `${formatBytes(size)} of 500 MB`}{nearlyFull ? " · Nearly full" : ""}</span>
      </div>
      <div aria-label={`Project size: ${size === null ? "checking" : `${formatBytes(size)} of 500 MB`}`} aria-valuemax={projectLimitBytes} aria-valuemin={0}
        aria-valuenow={size ?? 0} className={styles.meter} data-warning={nearlyFull ? "" : undefined} role="meter">
        {share > 0 && <span style={{ width: `max(4px, ${share * 100}%)` }} />}
      </div>
    </div>
  );
}

type Part = Readonly<{ bytes: number; name: string; swatch: string }>;

/**
 * Browser storage as one thin segmented bar against what the browser allows:
 * this project, deleted files that can be freed, then Undo history, font
 * caches and imports; the rest of the track is free. A swatch row under it
 * names each part with its size (color never carries it alone).
 */
function BrowserBar({ parts, quota }: Readonly<{ parts: readonly Part[]; quota: number }>) {
  const label = parts.map((part) => `${part.name} ${formatBytes(part.bytes)}`).join(", ");
  return (
    <div aria-label={`Browser storage: ${label}, of about ${formatBytes(quota)}`} className={styles.segments} role="img">
      {parts.map((part) => part.bytes > 0 && (
        <span className={part.swatch} key={part.name} style={{ width: `max(4px, ${(part.bytes / quota) * 100}%)` }} title={`${part.name}: ${formatBytes(part.bytes)}`} />
      ))}
    </div>
  );
}

/** The File menu's Storage section; measured while the menu is open. */
export function StorageSection() {
  const { saving, opening, reading } = useProjectUI();
  const coordinator = useToolcraftSourceAssetCoordinator();
  const [space, setSpace] = useState<StorageSpace | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const [usage, setUsage] = useState<ToolcraftBinaryAssetStorageUsage | null>(null);
  const [asking, setAsking] = useState(false);
  const refresh = useCallback(async () => {
    // Finish the short-lived project reader before inspecting owner protection.
    setSize(await projectSize().catch(() => null));
    setUsage(await coordinator.inspectStorage?.().catch(() => null) ?? null);
    setSpace(await readSpace());
    try { setPersisted(await navigator.storage?.persisted?.() ?? null); } catch { setPersisted(null); }
  }, [coordinator]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 2_000);
    const cleaned = () => { void refresh(); };
    window.addEventListener("posta-storage-cleaned", cleaned);
    return () => { window.clearInterval(timer); window.removeEventListener("posta-storage-cleaned", cleaned); };
  }, [refresh]);
  const safari = /Safari/u.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Edg|Android/u.test(navigator.userAgent);
  const busy = saving || opening || reading;
  const freeable = usage?.reclaimableBytes ?? 0;
  const projectBytes = size ?? 0;
  const parts: Part[] = space ? [
    { bytes: projectBytes, name: "This project", swatch: styles.partProject! },
    { bytes: freeable, name: "Deleted files", swatch: styles.partDeleted! },
    { bytes: Math.max(0, space.usage - projectBytes - freeable), name: "Undo & caches", swatch: styles.partOther! },
  ] : [];
  const keepData = () => {
    setAsking(true);
    void (async () => {
      try { await navigator.storage.persist(); setPersisted(await navigator.storage.persisted()); }
      catch { setPersisted(false); }
      finally { setAsking(false); }
    })();
  };
  return (
    <DropdownMenuGroup aria-label="Storage" className={styles.storage} data-posta-storage="">
      <DropdownMenuLabel>Storage</DropdownMenuLabel>
      <div className={styles.storageBody}>
        <ProjectMeter size={size} />
        <div className={styles.figure}>
          <div className={styles.figureHead}>
            <span>Browser</span>
            <span>{space ? `${formatBytes(space.usage)} of ~${formatBytes(space.quota)}` : "Size not reported"}</span>
          </div>
          {space && <BrowserBar parts={parts} quota={Math.max(space.quota, space.usage)} />}
          {space && <ul aria-label="Browser storage parts" className={styles.parts}>
            {parts.map((part) => (
              <li key={part.name}>
                <span aria-hidden className={`${styles.swatch} ${part.swatch}`} />
                <span>{part.name}</span>
                {part.name === "Deleted files" ? (
                  <>
                    <span className={styles.amount}>{usage?.blocked ? "In use" : usage ? formatBytes(freeable) : "…"}</span>
                    <DropdownMenuItem aria-label="Free up deleted files" className={styles.inlineAction} disabled={busy || !freeable || !coordinator.collectUnused}
                      onClick={() => updateProjectUI({ freeUpOpen: true })} title={usage?.blocked ? "Another Posta tab is still using them" : "Clears Undo to free their space"}>Free up</DropdownMenuItem>
                  </>
                ) : <span className={styles.amount}>{part.name === "This project" && size === null ? "…" : formatBytes(part.bytes)}</span>}
              </li>
            ))}
          </ul>}
        </div>
        <div className={styles.keepRow}>
          <p>{persisted ? "Kept safe from automatic cleanup." : "May be cleared when space runs low."}</p>
          {!persisted && <DropdownMenuItem aria-label="Ask the browser to keep Posta's data" className={styles.inlineAction} closeOnClick={false}
            disabled={asking || typeof navigator.storage?.persist !== "function"} onClick={keepData}>{asking ? "Asking…" : "Keep data"}</DropdownMenuItem>}
        </div>
        {safari && !persisted && <p className={styles.note}>Safari may clear it after a week away. Save often.</p>}
      </div>
      <DropdownMenuItem onClick={() => setMediaLibraryOpen(true)}>Uploaded media…</DropdownMenuItem>
    </DropdownMenuGroup>
  );
}

/** Free up's question, asked outside the menu so it survives the menu closing. */
export function FreeUpDialog() {
  const { freeUpOpen, saving, opening, reading } = useProjectUI();
  const store = useToolcraftStore();
  const coordinator = useToolcraftSourceAssetCoordinator();
  const [freeable, setFreeable] = useState<number | null>(null);
  const [cleaning, setCleaning] = useState(false);
  useEffect(() => {
    if (!freeUpOpen) return;
    setFreeable(null);
    void coordinator.inspectStorage?.().then((usage) => setFreeable(usage?.reclaimableBytes ?? 0), () => setFreeable(0));
  }, [freeUpOpen, coordinator]);
  const close = () => { if (!cleaning) updateProjectUI({ freeUpOpen: false }); };
  const cleanup = async () => {
    if (cleaning || !coordinator.collectUnused) return;
    setCleaning(true);
    let message: string;
    try {
      prepareToolcraftPersistenceFlush(store);
      const before = await coordinator.inspectStorage?.();
      if (!before || before.blocked || !before.reclaimableBytes) {
        message = "Another Posta tab is still using them. Try again once it's closed.";
      } else {
        // Explicit confirmation releases Undo only. The library, current saved
        // workspace, active imports and other browser tabs still protect files.
        store.dispatch({ type: "history.clear" });
        await coordinator.collectUnused();
        const after = await coordinator.inspectStorage?.().catch(() => null);
        const freed = Math.max(0, before.totalBytes - (after?.totalBytes ?? before.totalBytes));
        message = freed ? `Freed ${formatBytes(freed)}. Uploaded media kept.` : "Nothing freed: another tab or saved work still needs them.";
        window.dispatchEvent(new Event("posta-storage-cleaned"));
      }
    } catch { message = "Couldn't free space. Your files are safe. Try again."; }
    setCleaning(false);
    updateProjectUI({ freeUpOpen: false, message });
  };
  const busy = saving || opening || reading || cleaning;
  return (
    <Dialog open={freeUpOpen} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className={styles.dialog} showCloseButton={false}>
        <DialogTitle>Free up deleted files?</DialogTitle>
        <DialogDescription>Frees up to {formatBytes(freeable ?? 0)}. Undo and Redo history is cleared, so deleted files can't come back. Everything in Uploaded media stays.</DialogDescription>
        <div className={styles.actions}>
          <Button disabled={cleaning} onClick={close} size="sm" variant="ghost">Cancel</Button>
          <Button disabled={busy} onClick={() => void cleanup()} size="sm">{cleaning ? "Freeing…" : "Free up"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
