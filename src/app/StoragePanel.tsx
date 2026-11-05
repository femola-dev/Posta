import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { createPortal } from "react-dom";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, usePortalLayerContainer } from "@/toolcraft/ui";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import { prepareToolcraftPersistenceFlush } from "@/toolcraft/runtime/react/app-shell/persistence-flush-preparation";
import type { ToolcraftBinaryAssetStorageUsage } from "@/toolcraft/runtime/source-assets/repository/binary-asset-repository";
import { formatBytes, readSpace, type StorageSpace } from "../posta/storage-space";
import { setMediaLibraryOpen } from "./MediaLibrary";
import { projectSize } from "./project-transfer";
import { requestSave, updateProjectUI, useProjectUI } from "./project-ui";
import styles from "./ProjectSafety.module.css";
import { projectFileSaveSupported } from "./project-save-target";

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

export function StoragePanel() {
  const { saving, storageFromMenu, storageOpen, opening, reading } = useProjectUI();
  const store = useToolcraftStore();
  const coordinator = useToolcraftSourceAssetCoordinator();
  const [space, setSpace] = useState<StorageSpace | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const [usage, setUsage] = useState<ToolcraftBinaryAssetStorageUsage | null>(null);
  const [asking, setAsking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [message, setMessage] = useState("");
  const panel = useRef<HTMLElement>(null);
  const layer = usePortalLayerContainer();
  const maintenance = useRef(false);
  const pendingRefresh = useRef<Promise<ToolcraftBinaryAssetStorageUsage | null> | null>(null);
  const close = () => { if (!cleaning) updateProjectUI({ storageOpen: false }); };
  const refresh = useCallback((force = false): Promise<ToolcraftBinaryAssetStorageUsage | null> => {
    if (maintenance.current && !force) return Promise.resolve(null);
    if (pendingRefresh.current) return pendingRefresh.current;
    const operation = (async () => {
    // Finish the short-lived project reader before inspecting owner protection.
    setSize(await projectSize().catch(() => null));
    const current = await coordinator.inspectStorage?.().catch(() => null) ?? null;
    setUsage(current);
    setSpace(await readSpace());
    try { setPersisted(await navigator.storage?.persisted?.() ?? null); } catch { setPersisted(null); }
    return current;
    })();
    pendingRefresh.current = operation;
    void operation.finally(() => { pendingRefresh.current = null; });
    return operation;
  }, [coordinator]);
  useEffect(() => {
    if (!storageOpen) return;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 2_000);
    panel.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !confirming) close(); };
    const outside = (event: PointerEvent) => {
      if (!confirming && event.target instanceof Node && !panel.current?.contains(event.target)) close();
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    return () => { window.clearInterval(timer); window.removeEventListener("keydown", key, true); document.removeEventListener("pointerdown", outside, true); };
  // close only depends on cleaning; avoid reinstalling handlers on every meter update.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageOpen, refresh, confirming, cleaning]);
  if (!storageOpen) return null;
  const safari = /Safari/u.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Edg|Android/u.test(navigator.userAgent);
  const busy = saving || opening || reading || cleaning;
  const cleanup = async () => {
    if (busy || !coordinator.collectUnused) return;
    maintenance.current = true;
    setCleaning(true); setMessage("");
    try {
      await pendingRefresh.current;
      prepareToolcraftPersistenceFlush(store);
      const before = await coordinator.inspectStorage?.();
      if (!before || before.blocked || !before.reclaimableBytes) {
        setMessage("Another Posta tab is still using them. Try again once it's closed.");
        return;
      }
      // Explicit confirmation releases Undo only. The library, current saved
      // workspace, active imports and other browser tabs still protect files.
      store.dispatch({ type: "history.clear" });
      await coordinator.collectUnused();
      const after = await refresh(true);
      const freed = Math.max(0, (before?.totalBytes ?? 0) - (after?.totalBytes ?? before?.totalBytes ?? 0));
      setMessage(freed ? `Freed ${formatBytes(freed)}. Uploaded media kept.` : "Nothing freed: another tab or saved work still needs them.");
      window.dispatchEvent(new Event("posta-storage-cleaned"));
    } catch { setMessage("Couldn't free space. Your files are safe. Try again."); }
    finally { maintenance.current = false; setCleaning(false); setConfirming(false); }
  };
  // Back to the File menu when Storage was opened from it; otherwise just closes.
  const back = () => {
    if (cleaning) return;
    close();
    if (storageFromMenu) requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-posta-version-menu]")?.click());
  };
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
  return createPortal(<>
    <section className={`posta-tray ${styles.tray}`} aria-label="Storage" aria-modal="false" role="dialog" tabIndex={-1} ref={panel}>
      <header>
        <Button aria-label={storageFromMenu ? "Back to File menu" : "Back"} disabled={cleaning} onClick={back} size="icon-xs" title={storageFromMenu ? "Back to File menu" : "Close"} variant="ghost"><ArrowLeft /></Button>
        <span>Storage</span>
      </header>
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
                  <Button aria-label="Free up deleted files" disabled={busy || !freeable || !coordinator.collectUnused} onClick={() => { setMessage(""); setConfirming(true); }}
                    size="xs" title={usage?.blocked ? "Another Posta tab is still using them" : "Clears Undo to free their space"} variant="outline">Free up</Button>
                </>
              ) : <span className={styles.amount}>{part.name === "This project" && size === null ? "…" : formatBytes(part.bytes)}</span>}
            </li>
          ))}
        </ul>}
      </div>
      {message && <p role="status">{message}</p>}
      <div className={styles.keepRow}>
        <p>{persisted ? "Kept safe from automatic cleanup." : "May be cleared when space runs low."}</p>
        {!persisted && <Button aria-label="Ask the browser to keep Posta's data" disabled={asking || typeof navigator.storage?.persist !== "function"} onClick={keepData}
          size="xs" variant="outline">{asking ? "Asking…" : "Keep data"}</Button>}
      </div>
      {safari && !persisted && <p className={styles.note}>Safari may clear it after a week away. Save often.</p>}
      <div className={styles.trayActions}>
        <Button disabled={cleaning} onClick={() => { close(); setMediaLibraryOpen(true); }} size="sm" variant="outline">Uploaded media</Button>
        <Button disabled={busy} onClick={() => void requestSave()} size="sm">{saving ? "Saving…" : projectFileSaveSupported() ? "Save project" : "Download a copy"}</Button>
      </div>
    </section>
    <Dialog open={confirming} onOpenChange={(open) => { if (!cleaning) setConfirming(open); }}>
      <DialogContent className={styles.dialog} showCloseButton={false}>
        <DialogTitle>Free up deleted files?</DialogTitle>
        <DialogDescription>Frees up to {formatBytes(usage?.reclaimableBytes ?? 0)}. Undo and Redo history is cleared, so deleted files can't come back. Everything in Uploaded media stays.</DialogDescription>
        <div className={styles.actions}>
          <Button disabled={cleaning} onClick={() => setConfirming(false)} size="sm" variant="ghost">Cancel</Button>
          <Button disabled={busy} onClick={() => void cleanup()} size="sm">{cleaning ? "Freeing…" : "Free up"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  </>, (layer && "current" in layer ? layer.current : layer) ?? document.body);
}
