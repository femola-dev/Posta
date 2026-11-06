// The File menu chip in the top-left corner of the canvas (Figma, Personal
// Brand 113:8220): the project file's name ("Untitled" until it's saved,
// downloaded or opened) on a dark chip whose key rises on hover. It opens the
// File menu: Save, Open project, then Storage (Storage.tsx). Posta's version
// shows only in the panel heading ("Posta v1.0", app-schema.ts); the release
// history stays in CHANGELOG.md and versions.ts, out of the app.

import { useSyncExternalStore } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PanelAssetIcon,
  panelIcons,
} from "@/toolcraft/ui";

import { readDocumentName } from "../posta/backup-status";
import styles from "./FileMenu.module.css";
import { chooseProject, projectShortcut, requestSave, updateProjectUI, useProjectUI } from "./project-ui";
import safetyStyles from "./ProjectSafety.module.css";
import { projectFileSaver, projectFileSaveSupported } from "./project-save-target";
import { StorageSection } from "./Storage";

/** The project file's name: the one saved to, downloaded or opened (or the remembered save file's). */
function readName(): string | null {
  return readDocumentName() ?? projectFileSaver.getState().fileName;
}
function subscribeName(listener: () => void): () => void {
  window.addEventListener("posta-document-name", listener);
  window.addEventListener("storage", listener);
  const unsubscribe = projectFileSaver.subscribe(listener);
  return () => { window.removeEventListener("posta-document-name", listener); window.removeEventListener("storage", listener); unsubscribe(); };
}

export function FileMenu() {
  const { fileMenuOpen, saving, reading, opening } = useProjectUI();
  const name = useSyncExternalStore(subscribeName, readName, () => null) ?? "Untitled";

  return (
    // Open state lives in project-ui so "Storage almost full" (SaveStatus) can open it.
    <DropdownMenu onOpenChange={(open) => updateProjectUI({ fileMenuOpen: open })} open={fileMenuOpen}>
      <DropdownMenuTrigger
        render={<button aria-label={`File menu: ${name}`} className={`posta-chip ${styles.chip}`} data-posta-file-menu="" title={`${name}: save, open and storage`} type="button" />}
      >
        <span className={`posta-key ${styles.key}`} data-posta-file-pill="">
          <span className={styles.name} data-posta-document-name="">{name}</span>
          <PanelAssetIcon className={styles.chevron} size={14} src={panelIcons.selectChevron} />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={styles.menu} sideOffset={6}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>File</DropdownMenuLabel>
          <DropdownMenuItem disabled={saving || opening} onClick={() => void requestSave()}>{projectFileSaveSupported() ? "Save" : "Download a copy"} <span className={safetyStyles.shortcut}>{projectShortcut}S</span></DropdownMenuItem>
          {projectFileSaveSupported() && <>
            <DropdownMenuItem disabled={saving || opening} onClick={() => void requestSave({ saveAs: true })}>Save as…</DropdownMenuItem>
            <DropdownMenuItem disabled={saving || opening} onClick={() => void requestSave({ downloadOnly: true })}>Download a copy</DropdownMenuItem>
          </>}
          <DropdownMenuItem disabled={reading || opening} onClick={chooseProject}>Open project… <span className={safetyStyles.shortcut}>{projectShortcut}O</span></DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <StorageSection />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
