// The Posta menu pinned to the top-left corner of the app: Download project
// and Open project (ProjectMenuItems.tsx), then the versions. It shows the
// running build and opens any frozen release (or the latest build). The
// deployed site (npm run build:deploy) ships only the latest build, so there
// the list is a read-only release history. Each version takes two short lines
// (number and date, then its summary cut to one line; hover for all of it), so
// the twenty-odd releases fit without a long scroll.

import { Check, ChevronDown } from "lucide-react";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/toolcraft/ui";

import { openPostaBuild } from "../posta/build-navigation";
import { useProjectMenu } from "./ProjectMenuItems";
import { compareVersions, latestPostaVersion, postaVersions, readRunningBuild } from "../posta/versions";
import styles from "./VersionMenu.module.css";

// Set by `npm run build:deploy`: the frozen copies (public/builds) are left out.
const frozenBuildsShipped = import.meta.env.VITE_POSTA_DEPLOY !== "1";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Oct 18" for "2026-10-18". */
const shortDate = (date: string) => {
  const [, month, day] = date.split("-").map(Number);
  return month && day ? `${months[month - 1]} ${day}` : date;
};

export function VersionMenu() {
  const running = readRunningBuild(import.meta.env.BASE_URL);
  const runningVersion = running === "latest" ? latestPostaVersion : running;
  const newestFirst = [...postaVersions].sort((a, b) => compareVersions(b.version, a.version));
  const project = useProjectMenu();

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button aria-label="App version" className={styles.trigger} data-posta-version-menu="" type="button" variant="outline" />}
      >
        <span className={styles.name}>Posta</span>
        <span className={styles.version}>v{runningVersion}</span>
        {running === "latest" ? null : <span className={styles.badge}>frozen</span>}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={styles.menu}>
        {project.items}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
        <DropdownMenuLabel>{frozenBuildsShipped ? "Versions" : "Release history"}</DropdownMenuLabel>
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
    {project.outside}
    </>
  );
}
