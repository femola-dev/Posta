// Download project / Open project in the top-left Posta menu (VersionMenu.tsx).
// Saved work lives only in this browser; a project file keeps it safe and
// moves it to another browser or computer (project-transfer.ts).

import { Download, FolderOpen } from "lucide-react";
import { useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from "@/toolcraft/ui";

import { projectFileAccept, ProjectFileError, type PostaProject } from "../posta/project-file";
import { downloadProject, projectMissingMessage, readProjectFile, restoreProject } from "./project-transfer";
import styles from "./VersionMenu.module.css";

type ProjectDialog =
  | { kind: "confirm"; fileName: string; project: PostaProject }
  | { kind: "message"; message: string; title: string }
  | null;

const failureMessage = (error: unknown, fallback: string) => (error instanceof ProjectFileError ? error.message : fallback);

/** Menu items plus the file input and dialogs, which must outlive the closed menu. */
export function useProjectMenu() {
  const input = useRef<HTMLInputElement>(null);
  const [dialog, setDialog] = useState<ProjectDialog>(null);
  const [busy, setBusy] = useState<"download" | "open" | null>(null);

  // From the Open dialog, a download keeps that dialog open.
  const download = async (fromDialog = false) => {
    if (busy) return;
    setBusy("download");
    try {
      const { missing } = await downloadProject();
      if (missing > 0 && !fromDialog) setDialog({ kind: "message", message: projectMissingMessage(missing), title: "Project downloaded" });
    } catch (error) {
      console.error("Could not download the project.", error);
      setDialog({ kind: "message", message: failureMessage(error, "Couldn't download the project. Please try again."), title: "Download failed" });
    } finally {
      setBusy(null);
    }
  };

  const choose = async (file: File) => {
    try {
      setDialog({ fileName: file.name, kind: "confirm", project: await readProjectFile(file) });
    } catch (error) {
      console.error("Could not read the project file.", error);
      setDialog({ kind: "message", message: failureMessage(error, "This file can't be opened as a Posta project."), title: "Can't open project" });
    }
  };

  const open = async (project: PostaProject) => {
    setBusy("open");
    try {
      await restoreProject(project); // Reloads the page.
    } catch (error) {
      console.error("Could not open the project.", error);
      setBusy(null);
      setDialog({
        kind: "message",
        message: failureMessage(error, "Couldn't open the project, so your current work was kept. The browser may be out of storage space."),
        title: "Can't open project",
      });
    }
  };

  const items = (
    <DropdownMenuGroup>
      <DropdownMenuLabel>Project</DropdownMenuLabel>
      <DropdownMenuItem data-posta-project-action="download" disabled={busy !== null} onClick={() => void download()}>
        <span className={styles.check}><Download /></span>
        <span className={styles.itemText}>
          <span className={styles.itemTitle}>Download project</span>
          <span className={styles.itemSummary}>Your slides, media, logos and fonts in one file, to keep safe or open in another browser.</span>
        </span>
      </DropdownMenuItem>
      <DropdownMenuItem data-posta-project-action="open" disabled={busy !== null} onClick={() => input.current?.click()}>
        <span className={styles.check}><FolderOpen /></span>
        <span className={styles.itemText}>
          <span className={styles.itemTitle}>Open project…</span>
          <span className={styles.itemSummary}>Replace the work in this browser with a downloaded project.</span>
        </span>
      </DropdownMenuItem>
    </DropdownMenuGroup>
  );

  const outside = (
    <>
      <input
        accept={projectFileAccept}
        aria-label="Open project file"
        data-posta-project-input=""
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void choose(file);
        }}
        ref={input}
        type="file"
      />
      <AlertDialog open={dialog !== null} onOpenChange={(next) => { if (!next && busy !== "open") setDialog(null); }}>
        <AlertDialogContent>
          {dialog?.kind === "confirm" ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Open “{dialog.fileName}”?</AlertDialogTitle>
                <AlertDialogDescription>
                  It replaces the slides, media, logos and fonts in this browser. Download your current work first if you want to keep it.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy === "open"}>Cancel</AlertDialogCancel>
                <Button disabled={busy !== null} onClick={() => void download(true)} type="button" variant="outline">
                  Download current work
                </Button>
                <Button disabled={busy !== null} onClick={() => void open(dialog.project)} type="button">
                  {busy === "open" ? "Opening…" : "Open project"}
                </Button>
              </AlertDialogFooter>
            </>
          ) : dialog?.kind === "message" ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{dialog.title}</AlertDialogTitle>
                <AlertDialogDescription>{dialog.message}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>OK</AlertDialogCancel>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return { items, outside };
}
