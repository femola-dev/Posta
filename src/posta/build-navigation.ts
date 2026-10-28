import { latestEditorPath, latestPostaVersion, readArchivedBuildRedirect, readRunningBuild, resolveBuildUrl } from "./versions";

/**
 * Opens another Posta build (the version chip's release menu). Returns a
 * message instead when `target` is the build already running.
 */
export function openPostaBuild(target: string | "latest"): string | null {
  const running = readRunningBuild(import.meta.env.BASE_URL);
  const { hostname, port, protocol } = window.location;
  const url = resolveBuildUrl(target, running, { hostname, port, protocol });
  if (url !== null) {
    window.location.assign(url);
    return null;
  }
  const runningLabel = running === "latest" ? `the latest build (v${latestPostaVersion})` : `the frozen v${running} build`;
  const targetLabel = target === "latest" ? "Latest" : `v${target}`;
  return `${targetLabel}: you're already on ${runningLabel}.`;
}

/** Reloading a frozen build (/builds/v<N>/) on the dev server loads the latest app; hand the page back to the copy. */
export function returnToArchivedBuild(): void {
  if (typeof window === "undefined") return;
  // The deployed site (npm run build:deploy) has no frozen copies: an old
  // /builds/… link opens the current editor instead.
  if (import.meta.env.VITE_POSTA_DEPLOY === "1") {
    if (window.location.pathname.startsWith("/builds/")) window.location.replace(latestEditorPath);
    return;
  }
  const redirect = readArchivedBuildRedirect(import.meta.env.BASE_URL, window.location.pathname);
  if (redirect) window.location.replace(redirect);
}
