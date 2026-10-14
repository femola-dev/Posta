// Posta's release history. The newest version is last. Each release also
// archives a frozen copy of the app under public/builds/v<N>/ (see
// tools/archive-build.mjs), which the top-left version menu can open.
//
// Releasing version N: append it here, add a CHANGELOG.md entry, then run
// `npm run version:archive`. The version menu reads this list directly.

// Versions are written as strings: a whole number for a major release ("2"),
// a decimal for a minor one ("2.1"). See "Versioning" in CHANGELOG.md.
export type PostaVersion = Readonly<{
  date: string;
  summary: string;
  version: string;
}>;

export const postaVersions: readonly PostaVersion[] = [
  {
    date: "2026-10-12",
    summary: "First version: brand kit, photo and video slides, Instagram guides, JPG/PNG/MP4 export.",
    version: "1",
  },
  {
    date: "2026-10-13",
    summary: "Free text boxes typed and dragged on the slide, one Typography panel with font uploads, and a Movement section.",
    version: "2",
  },
  {
    date: "2026-10-13",
    summary: "Reel, Story and Carousel presets, slides side by side, slide backgrounds, a Media section, installed Mac fonts and the corner version menu.",
    version: "2.1",
  },
  {
    date: "2026-10-13",
    summary: "Canvas rulers with draggable red alignment guides that follow pan and zoom.",
    version: "2.2",
  },
  {
    date: "2026-10-13",
    summary: "Multiple movable media frames per slide and a left-side upload library with replace and delete.",
    version: "2.3",
  },
  {
    date: "2026-10-14",
    summary: "One Logo section with free positioning and proportional resizing; Brand colors section removed.",
    version: "2.4",
  },
  {
    date: "2026-10-14",
    summary: "Canvas panning, text auto-fit, shapes and icons, element colors, collapsible sections, and pixel-grid snapping.",
    version: "2.5",
  },
  {
    date: "2026-10-14",
    summary: "A context-sensitive panel: Slides, Insert, Selection and Brand, one Position & size and one Color block, and slides that fit the screen.",
    version: "3",
  },
];

export const latestPostaVersion = postaVersions[postaVersions.length - 1]!.version;

export const archivedBuildBasePath = (version: string) => `/builds/v${version}/`;

/** Orders "1" < "1.1" < "1.2" < "2" < "10". */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Which build is running, from Vite's base URL ("/" or "/builds/v<N>/"). */
export function readRunningBuild(baseUrl: string): string | "latest" {
  const match = /^\/builds\/v(\d+(?:\.\d+)*)\/$/u.exec(baseUrl);
  return match ? match[1]! : "latest";
}

// Frozen builds open on the other loopback host name. A different origin gets
// its own localStorage and IndexedDB, so an old build can never read or
// overwrite the saved brand kit and slides of the latest build.
const latestBuildHost = "localhost";
const archivedBuildHost = "127.0.0.1";
const loopbackHosts = new Set([latestBuildHost, archivedBuildHost]);

/** The URL that opens `target`, or null when it is the running build. */
export function resolveBuildUrl(
  target: string | "latest",
  running: string | "latest",
  location: Readonly<{ hostname: string; port: string; protocol: string }>,
): string | null {
  // On the latest build, its own version number means "this build". A frozen
  // copy's Latest button still leaves the copy, even when the numbers match.
  if (target === running || (running === "latest" && target === latestPostaVersion)) {
    return null;
  }
  const isLoopback = loopbackHosts.has(location.hostname);
  const host = !isLoopback ? location.hostname : target === "latest" ? latestBuildHost : archivedBuildHost;
  const port = location.port ? `:${location.port}` : "";
  // The dev server serves a frozen copy only by its file name.
  const path = target === "latest" ? "/" : `${archivedBuildBasePath(target)}index.html`;
  return `${location.protocol}//${host}${port}${path}`;
}

/**
 * The dev server answers a reload of /builds/v<N>/ with the latest app. Returns
 * the frozen copy's file URL to go to instead, or null when nothing to fix.
 */
export function readArchivedBuildRedirect(baseUrl: string, pathname: string): string | null {
  if (readRunningBuild(baseUrl) !== "latest") return null;
  return /^\/builds\/v\d+(?:\.\d+)*\/$/u.test(pathname) ? `${pathname}index.html` : null;
}
