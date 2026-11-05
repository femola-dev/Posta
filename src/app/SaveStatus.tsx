import { useEffect, useMemo, useRef, useState } from "react";
import { useToolcraftPersistenceStatus } from "@/toolcraft/runtime/react/app-shell/use-toolcraft-persistence";
import { backupStatus, firstWorkAt, readLastCopy, readLastDownload, recordLastCopy, workFingerprint, type LastCopy, type LastDownload } from "../posta/backup-status";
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
  const [download, setDownload] = useState<LastDownload | null>(() => { try { return readLastDownload(localStorage); } catch { return null; } });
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
    const downloaded = (event: Event) => {
      setDownload(event instanceof CustomEvent ? event.detail as LastDownload : readLastDownload(localStorage));
      setWorkspace(readWorkspace()); setNow(new Date());
    };
    const saved = (event: Event) => { update(event); setDownload(readLastDownload(localStorage)); };
    window.addEventListener("posta-copy-saved", saved);
    window.addEventListener("posta-copy-downloaded", downloaded);
    window.addEventListener("storage", saved);
    const checkSpace = () => { void readSpace().then((space) => setFull(nearlyFull(space))); };
    window.addEventListener("posta-storage-cleaned", checkSpace);
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => { window.removeEventListener("posta-copy-saved", saved); window.removeEventListener("posta-copy-downloaded", downloaded); window.removeEventListener("storage", saved); window.removeEventListener("posta-storage-cleaned", checkSpace); window.clearInterval(timer); };
  }, []);
  const media = record(record(workspace).state).mediaAssets;
  // Only a confirmed save is compared with the work; without one, skip hashing.
  const fingerprint = useMemo(() => copy || download ? workFingerprint(workspace) : "", [copy, download, workspace]);
  const status = backupStatus({ fingerprint, firstWorkAt: started.current, hasUploads: Array.isArray(media) && media.length > 0, isDefault: workspaceIsDefault(workspace), lastCopy: copy, lastDownload: download, now, storageFull: full });
  if (!status && !saving) return null;
  // The chip is also the quickest Save: its shortcut shows until a confirmed save matches the work.
  const keys = projectShortcut === "⌘" ? "⌘+S" : `${projectShortcut}S`;
  const action = saving || !status ? null : status.storage ? "Storage…" : status.saved ? null
    : `Press ${keys} to ${projectFileSaveSupported() ? "save" : "download"}`;
  return <button className={`posta-chip ${styles.status}`} data-posta-save-status="" data-warning={status?.warning ?? false} disabled={saving}
    onClick={() => status?.storage ? showStorage() : void requestSave()}
    title={projectFileSaveSupported()
      ? `${projectFileSaver.getState().fileName ? `Save to ${projectFileSaver.getState().fileName}` : "Save your project to a file"} (${projectShortcut}S)`
      : `Download a copy (${projectShortcut}S). This browser can't save into a file or confirm a download was kept.`} type="button">
    <span className="posta-key"><span data-posta-save-status-text="">{saving ? "Saving…" : status?.text}</span>{action && <span className={styles.statusAction}>{action}</span>}</span>
  </button>;
}
