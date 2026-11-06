import { latestEditorPath, readArchivedBuildRedirect } from "./versions";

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
