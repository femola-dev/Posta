// The File menu chip in the top-left corner of the canvas (Figma, Personal
// Brand 113:8220): the project file's name ("Untitled" until it's saved,
// downloaded or opened) on a dark chip whose key rises on hover. The running
// version is in the menu, beside Versions and checked in the list. It
// opens the File menu (Save, Open project, Storage) and the release list:
// every release with its date and summary, newest first. Locally, picking one opens its frozen copy (or the latest build);
// the deployed site (npm run build:deploy) ships only the latest build, so
// there the list is a read-only release history.

import { Check } from "lucide-react";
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
import { openPostaBuild } from "../posta/build-navigation";
import { compareVersions, latestPostaVersion, postaVersions, publicReleaseNotes, readRunningBuild } from "../posta/versions";
import styles from "./VersionMenu.module.css";
import { chooseProject, projectShortcut, requestSave, showStorage, useProjectUI } from "./project-ui";
import safetyStyles from "./ProjectSafety.module.css";
import { projectFileSaver, projectFileSaveSupported } from "./project-save-target";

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

// Set by `npm run build:deploy`: the frozen copies (public/builds) are left out.
const frozenBuildsShipped = import.meta.env.VITE_POSTA_DEPLOY !== "1";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Oct 18" for "2026-10-18". */
const shortDate = (date: string) => {
  const [, month, day] = date.split("-").map(Number);
  return month && day ? `${months[month - 1]} ${day}` : date;
};

export function VersionMenu() {
  const { saving, reading, opening } = useProjectUI();
  const name = useSyncExternalStore(subscribeName, readName, () => null) ?? "Untitled";
  const running = readRunningBuild(import.meta.env.BASE_URL);
  const runningVersion = running === "latest" ? latestPostaVersion : running;
  // Locally every frozen build can be opened; the deployed site lists only
  // the newest releases, in plain words (versions.ts).
  const newestFirst = frozenBuildsShipped ? [...postaVersions].sort((a, b) => compareVersions(b.version, a.version)) : publicReleaseNotes();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        // Save, Open and Storage live here too: name the menu for them, not only the version.
        render={<button aria-label={`File menu: ${name} (Posta v${runningVersion})`} className={`posta-chip ${styles.chip}`} data-posta-version-menu="" title={`${name}: save, open, storage and versions`} type="button" />}
      >
        <span className={`posta-key ${styles.key}`} data-posta-version-pill="">
          <span className={styles.name} data-posta-document-name="">{name}</span>
          {running === "latest" ? null : <span className={styles.badge}>frozen</span>}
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
          <DropdownMenuItem onClick={() => showStorage({ fromMenu: true })}>Storage…</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{frozenBuildsShipped ? "Versions" : "What's new"} <span className={styles.version} data-posta-running-version="">· Posta v{runningVersion}</span></DropdownMenuLabel>
          {running === "latest" ? null : (
            <>
              <DropdownMenuItem onClick={() => openPostaBuild("latest")}>
                <span className={styles.check} />
                <span className={styles.itemText}>
                  <span className={styles.itemTitle}>Latest (v{latestPostaVersion})</span>
                  <span className={styles.versionSummary}>Back to the current build and your saved work.</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {newestFirst.map((entry) => {
            // On the latest build, its own version is this build, not its frozen copy.
            const isRunning = running === "latest" ? entry.version === latestPostaVersion : entry.version === running;
            return (
              <DropdownMenuItem
                className={styles.versionItem}
                data-posta-version={entry.version}
                disabled={isRunning || !frozenBuildsShipped}
                key={entry.version}
                onClick={() => openPostaBuild(entry.version)}
                title={`v${entry.version}, ${entry.date}: ${entry.summary}`}
              >
                <span className={styles.check}>{isRunning ? <Check /> : null}</span>
                <span className={styles.itemText}>
                  <span className={styles.versionLine}>
                    <span className={styles.itemTitle}>v{entry.version}</span>
                    <span className={styles.date}>{shortDate(entry.date)}</span>
                  </span>
                  <span className={styles.versionSummary}>{entry.summary}</span>
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
