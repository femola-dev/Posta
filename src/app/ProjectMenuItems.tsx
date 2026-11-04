import { useEffect } from "react";
import { Button, Dialog, DialogContent, DialogTitle, DialogDescription } from "@/toolcraft/ui";
import { projectFileAccept } from "../posta/project-file";
import { chooseProject, openPendingProject, requestOpenProject, requestSave, updateProjectUI, useProjectUI } from "./project-ui";
import { StoragePanel } from "./StoragePanel";
import styles from "./ProjectSafety.module.css";

/** Capture works in Safari even after a button click that doesn't focus it. */
export function ProjectHost() {
  const ui = useProjectUI();
  useEffect(() => {
    if (!ui.message) return;
    const timer = window.setTimeout(() => updateProjectUI({ message: null }), 8_000);
    return () => window.clearTimeout(timer);
  }, [ui.message]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || !["s", "o"].includes(event.key.toLowerCase())) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || document.querySelector('[aria-modal="true"]:not([data-closed]), dialog[open]')) return;
      if (event.key.toLowerCase() === "s") void requestSave();
      else chooseProject();
    };
    const drag = (event: DragEvent) => {
      if (Array.from(event.dataTransfer?.items ?? []).some((item) => item.kind === "file")) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const file = Array.from(event.dataTransfer?.files ?? []).find((item) => /\.(posta|zip)$/iu.test(item.name));
      if (!file) return;
      event.preventDefault(); event.stopPropagation();
      if (!document.querySelector('[aria-modal="true"]:not([data-closed])')) void requestOpenProject(file);
    };
    // Every file drag is accepted above, so a file dropped anywhere no slide or
    // upload area took (bubble phase, after them) would make the browser open
    // it and leave Posta. Keep the page and say where files go.
    const strayDrop = (event: DragEvent) => {
      if (event.defaultPrevented || !Array.from(event.dataTransfer?.items ?? []).some((item) => item.kind === "file")) return;
      event.preventDefault();
      updateProjectUI({ message: "Drop photos or videos onto a slide to add them." });
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("dragover", drag, true);
    window.addEventListener("drop", drop, true);
    window.addEventListener("drop", strayDrop);
    return () => { window.removeEventListener("keydown", key, true); window.removeEventListener("dragover", drag, true); window.removeEventListener("drop", drop, true); window.removeEventListener("drop", strayDrop); };
  }, []);
  const modal = !!ui.error || !!ui.pending;
  return <>
    <input hidden type="file" data-posta-project-input="" aria-label="Open project file" accept={projectFileAccept} onChange={(event) => {
      const file = event.target.files?.[0]; event.target.value = "";
      if (file) void requestOpenProject(file);
    }} />
    <Dialog open={modal} onOpenChange={(open) => { if (!open && !ui.opening && !ui.saving) updateProjectUI({ pending: null, error: null }); }}>
      <DialogContent className={styles.dialog} showCloseButton={false}>
        <DialogTitle>{ui.error ? ui.errorTitle : `Open "${ui.pending?.name}"?`}</DialogTitle>
        <DialogDescription>{ui.error ?? "It replaces the slides, media, logos and fonts in this browser. Save your current work first if you want to keep it."}</DialogDescription>
        {ui.message && <p role="status">{ui.message}</p>}
        <div className={styles.actions}>
          {ui.error ? <Button onClick={() => updateProjectUI({ error: null })} size="sm">OK</Button> : <>
            <Button disabled={ui.opening || ui.saving} onClick={() => updateProjectUI({ pending: null })} size="sm" variant="ghost">Cancel</Button>
            <Button disabled={ui.opening || ui.saving} onClick={() => void requestSave()} size="sm" variant="outline">{ui.saving ? "Saving…" : "Save current work first"}</Button>
            <Button disabled={ui.opening || ui.saving} onClick={() => void openPendingProject()} size="sm">{ui.opening ? "Opening…" : "Open project"}</Button>
          </>}
        </div>
      </DialogContent>
    </Dialog>
    {!modal && (ui.reading || ui.message) && <p className={styles.toast} role="status" onClick={() => updateProjectUI({ message: null })}>{ui.reading ? "Checking project…" : ui.message}</p>}
    <StoragePanel />
  </>;
}
