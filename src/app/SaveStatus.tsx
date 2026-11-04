import { useEffect, useMemo, useRef, useState } from "react";
import { useToolcraftPersistenceStatus } from "@/toolcraft/runtime/react/app-shell/use-toolcraft-persistence";
import { backupStatus, firstWorkAt, readLastCopy, recordLastCopy, workFingerprint, type LastCopy } from "../posta/backup-status";
import { record } from "../posta/read-values";
import { nearlyFull } from "../posta/storage-space";
import { readSpace } from "../posta/storage-space";
import { readWorkspace, workspaceIsDefault } from "./project-transfer";
import { projectShortcut, requestSave, showStorage, useProjectUI } from "./project-ui";
import styles from "./ProjectSafety.module.css";
import { projectFileSaver, projectFileSaveSupported } from "./project-save-target";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";

/** How long edits must pause before the chip re-checks the work (ms). */
const statusSettleMs = 400;

export function SaveStatus() {
  const store = useToolcraftStore();
  const persistence = useToolcraftPersistenceStatus();
  const { saving } = useProjectUI();
  const [workspace, setWorkspace] = useState<unknown>(null);
  const [copy, setCopy] = useState(() => { try { return readLastCopy(localStorage); } catch { return null; } });
  const confirmed = useRef(copy);
  const [full, setFull] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const started = useRef<string | null>(null);
  const lastCheck = useRef(0);
  useEffect(() => {
    // A failed browser write must still mark live edits as changed on disk.
    // Reading and fingerprinting the whole workspace costs tens of ms for a
    // large project, so wait until typing or a drag pauses instead of doing it
    // every frame; the chip only needs to catch up once the edit settles.
    let timer = 0;
    const read = () => {
      timer = 0;
      const current = readWorkspace();
      setWorkspace(current);
      if (!workspaceIsDefault(current)) started.current = firstWorkAt();
    };
    const update = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, statusSettleMs);
    };
    read();
    const unsubscribe = store.subscribeSelector(
      (state) => [state.values, state.mediaAssets, state.layers, state.canvas.size, state.timeline.keyframeGroups, state.timeline.durationSeconds],
      update,
      (a, b) => a.every((value, index) => value === b[index]),
    );
    return () => { unsubscribe(); window.clearTimeout(timer); };
  }, [store]);
  useEffect(() => {
    if (persistence.status !== "success") return;
    const current = readWorkspace();
    setWorkspace(current);
    if (!workspaceIsDefault(current)) started.current = firstWorkAt();
    try {
      // Older project work is migrated on reload. Rebase just this opened
      // copy after those migrations, never a copy saved before new edits.
      if (sessionStorage.getItem("posta:opened-copy")) {
        sessionStorage.removeItem("posta:opened-copy");
        const previous = confirmed.current ?? readLastCopy(localStorage);
        recordLastCopy(current, previous ? new Date(previous.at) : new Date(), previous?.source ?? "opened");
      }
      setCopy(confirmed.current ?? readLastCopy(localStorage));
    } catch { /* Storage can be blocked. */ }
    if (Date.now() - lastCheck.current >= 60_000) {
      lastCheck.current = Date.now();
      void readSpace().then((space) => setFull(nearlyFull(space)));
    }
  }, [persistence]);
  useEffect(() => {
    const update = (event: Event) => {
      const written = event instanceof CustomEvent ? event.detail as LastCopy : null;
      if (written) { confirmed.current = written; setCopy(written); }
      else try {
        const stored = readLastCopy(localStorage);
        if (stored) { confirmed.current = stored; setCopy(stored); }
      } catch { /* A confirmed disk write remains known in this tab even if settings are blocked. */ }
      setWorkspace(readWorkspace()); setNow(new Date());
    };
    window.addEventListener("posta-copy-saved", update);
    window.addEventListener("storage", update);
    const checkSpace = () => { void readSpace().then((space) => setFull(nearlyFull(space))); };
    window.addEventListener("posta-storage-cleaned", checkSpace);
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => { window.removeEventListener("posta-copy-saved", update); window.removeEventListener("storage", update); window.removeEventListener("posta-storage-cleaned", checkSpace); window.clearInterval(timer); };
  }, []);
  const media = record(record(workspace).state).mediaAssets;
  // Only a confirmed save is compared with the work; without one, skip hashing.
  const fingerprint = useMemo(() => copy ? workFingerprint(workspace) : "", [copy, workspace]);
  const status = backupStatus({ fingerprint, firstWorkAt: started.current, hasUploads: Array.isArray(media) && media.length > 0, isDefault: workspaceIsDefault(workspace), lastCopy: copy, now, storageFull: full });
  if (!status && !saving) return null;
  // The chip is also the quickest Save: say so on it, not only in its tooltip.
  const action = saving || !status ? null : status.storage ? "Storage…" : status.text.startsWith("Saved") ? null : projectFileSaveSupported() ? `Save ${projectShortcut}S` : `Download ${projectShortcut}S`;
  return <button className={`posta-chip ${styles.status}`} data-posta-save-status="" data-warning={status?.warning ?? false} disabled={saving}
    onClick={() => status?.storage ? showStorage() : void requestSave()}
    title={`${projectFileSaveSupported() ? `Save ${projectFileSaver.getState().fileName ? `to ${projectFileSaver.getState().fileName}` : "your project to a file"}. The saved time updates after the file has been written.` : "Download a project copy. This browser can't confirm whether you saved the download."} ${projectShortcut}S`} type="button">
    <span className="posta-key"><span data-posta-save-status-text="">{saving ? "Saving…" : status?.text}</span>{action && <span className={styles.statusAction}>{action}</span>}</span>
  </button>;
}
