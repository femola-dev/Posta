import { useCallback, useEffect, useRef, useState } from "react";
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

export function StoragePanel() {
  const { saving, storageOpen, opening, reading } = useProjectUI();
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
        setMessage("Deleted files are currently in use. Wait for other Posta tabs to finish, then try again.");
        return;
      }
      // Explicit confirmation releases Undo only. The library, current saved
      // workspace, active imports and other browser tabs still protect files.
      store.dispatch({ type: "history.clear" });
      await coordinator.collectUnused();
      const after = await refresh(true);
      const freed = Math.max(0, (before?.totalBytes ?? 0) - (after?.totalBytes ?? before?.totalBytes ?? 0));
      setMessage(freed ? `Freed ${formatBytes(freed)}. Everything in Uploaded media was kept.` : "No files could be freed. Another Posta tab or saved work may still need them.");
      window.dispatchEvent(new Event("posta-storage-cleaned"));
    } catch { setMessage("Couldn't free storage. Your uploaded files were kept. Try again."); }
    finally { maintenance.current = false; setCleaning(false); setConfirming(false); }
  };
  return createPortal(<>
    <section className={`posta-tray ${styles.tray}`} aria-label="Storage" aria-modal="false" role="dialog" tabIndex={-1} ref={panel}>
      <header><span>Storage</span><Button aria-label="Close storage" disabled={cleaning} onClick={close} size="sm" variant="ghost">×</Button></header>
      <p>{space ? `Total browser usage: ${formatBytes(space.usage)} of about ${formatBytes(space.quota)} allowed.` : "This browser doesn't report how much space Posta can use."}</p>
      {space && <progress aria-label="Browser storage used" value={space.usage} max={Math.max(space.quota, space.usage)} />}
      <p>This project: {size === null ? "Size unavailable" : `about ${formatBytes(size)}`}</p>
      <p>Project limit: 500 MB, including media, logos, uploaded fonts and slide data.</p>
      <p>Browser usage also includes deleted files kept for Undo, font caches and temporary imports. Available space is an estimate.</p>
      <p>Deleted files you can free: {usage?.blocked ? "Waiting for other Posta tabs…" : usage ? formatBytes(usage.reclaimableBytes) : "Checking…"}</p>
      <Button disabled={busy || !usage?.reclaimableBytes || !coordinator.collectUnused} onClick={() => { setMessage(""); setConfirming(true); }} size="sm" variant="outline">Free deleted-file storage…</Button>
      <p>Files kept in Uploaded media stay available, even when no slide uses them. Other Posta tabs may keep deleted files in use.</p>
      {message && <p role="status">{message}</p>}
      <p>{persisted ? "Protected against automatic browser cleanup. Clearing site data still deletes your browser copy." : "This browser may clear Posta's data when space runs low."}</p>
      {!persisted && <Button disabled={asking || typeof navigator.storage?.persist !== "function"} onClick={() => {
        setAsking(true);
        void (async () => {
          try { await navigator.storage.persist(); setPersisted(await navigator.storage.persisted()); }
          catch { setPersisted(false); }
          finally { setAsking(false); }
        })();
      }} size="sm" variant="outline">{asking ? "Asking…" : "Ask the browser to keep Posta's data"}</Button>}
      {safari && !persisted && <p>Safari can clear site data after days without a visit, so save a copy often.</p>}
      <Button disabled={cleaning} onClick={() => { close(); setMediaLibraryOpen(true); }} size="sm" variant="outline">Uploaded media…</Button>
      <Button disabled={busy} onClick={() => void requestSave()} size="sm">{saving ? "Saving…" : projectFileSaveSupported() ? "Save project" : "Download a copy"}</Button>
    </section>
    <Dialog open={confirming} onOpenChange={(open) => { if (!cleaning) setConfirming(open); }}>
      <DialogContent className={styles.dialog} showCloseButton={false}>
        <DialogTitle>Free deleted-file storage?</DialogTitle>
        <DialogDescription>Free up to {formatBytes(usage?.reclaimableBytes ?? 0)} from deleted files. This clears all Undo and Redo history, so deleted files cannot be recovered with Undo. Everything still in Uploaded media, including files not placed on a slide, will be kept.</DialogDescription>
        <div className={styles.actions}>
          <Button disabled={cleaning} onClick={() => setConfirming(false)} size="sm" variant="ghost">Cancel</Button>
          <Button disabled={busy} onClick={() => void cleanup()} size="sm">{cleaning ? "Freeing storage…" : "Free storage"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  </>, (layer && "current" in layer ? layer.current : layer) ?? document.body);
}
