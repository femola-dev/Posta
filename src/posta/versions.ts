// Posta's release history. The newest version is last. Each release also
// archives a frozen copy of the app under public/builds/v<N>/ (see
// tools/archive-build.mjs). The app shows only the latest, in the panel
// heading (displayVersion: "Posta v1.0").
//
// Releasing version N: append it here, add a CHANGELOG.md entry, then run
// `npm run version:archive`.

// Versions are written as strings of four numbers, 0.MAJOR.MINOR.FIX
// ("0.3.10.0"). Until launch the first number stays 0; launch is 1.0.0.0.
// See "Versioning" in CHANGELOG.md.
export type PostaVersion = Readonly<{
  date: string;
  // For the team: may name libraries and storage. `notes` is the same in
  // plain words (the deployed site once listed them; the app no longer does).
  notes?: string;
  summary: string;
  version: string;
}>;

export const postaVersions: readonly PostaVersion[] = [
  {
    date: "2026-10-12",
    summary: "First version: brand kit, photo and video slides, Instagram guides, JPG/PNG/MP4 export.",
    version: "0.0.0.0",
  },
  {
    date: "2026-10-13",
    summary: "Free text boxes typed and dragged on the slide, one Typography panel with font uploads, and a Movement section.",
    version: "0.1.0.0",
  },
  {
    date: "2026-10-13",
    summary: "Reel, Story and Carousel presets, slides side by side, slide backgrounds, a Media section, installed Mac fonts and the corner version menu.",
    version: "0.1.1.0",
  },
  {
    date: "2026-10-13",
    summary: "Canvas rulers with draggable red alignment guides that follow pan and zoom.",
    version: "0.1.2.0",
  },
  {
    date: "2026-10-13",
    summary: "Multiple movable media frames per slide and a left-side upload library with replace and delete.",
    version: "0.1.3.0",
  },
  {
    date: "2026-10-14",
    summary: "One Logo section with free positioning and proportional resizing; Brand colors section removed.",
    version: "0.1.4.0",
  },
  {
    date: "2026-10-14",
    summary: "Canvas panning, text auto-fit, shapes and icons, element colors, collapsible sections, and pixel-grid snapping.",
    version: "0.1.5.0",
  },
  {
    date: "2026-10-14",
    summary: "A context-sensitive panel: Slides, Insert, Selection and Brand, one Position & size and one Color block, and slides that fit the screen.",
    version: "0.2.0.0",
  },
  {
    date: "2026-10-14",
    summary: "Toolcraft's color picker in Selection, Brand inside Insert, separate Shapes and Icons, glass Insert buttons, and Selection that opens for what you add.",
    version: "0.2.1.0",
  },
  {
    date: "2026-10-14",
    summary: "Shift-click multi-select, Center canvas on your slide, many drag-and-drop brand logos, custom SVG shapes, and Iconify icon search.",
    version: "0.3.0.0",
  },
  {
    date: "2026-10-14",
    summary: "Position and Alignment in Selection, one Settings section with GIF settings, Export GIF of every slide, and slides on the pixel grid.",
    version: "0.3.1.0",
  },
  {
    date: "2026-10-14",
    summary: "One Export settings dropdown (Image, Video or GIF) under Canvas settings.",
    version: "0.3.2.0",
  },
  {
    date: "2026-10-14",
    summary: "Text boxes resize from any edge and hug their text on double-click; icons in Fill, Line and Duotone, in categories.",
    version: "0.3.3.0",
  },
  {
    date: "2026-10-14",
    summary: "Videos play again: fragmented MP4, WebM and MKV decode through Mediabunny, with clear reasons instead of black frames.",
    version: "0.3.4.0",
  },
  {
    date: "2026-10-14",
    summary: "Stock and camera footage (H.264 10-bit, 4:2:2, 4:4:4) decodes in software, with a software fallback for any video the hardware decoder can't run.",
    version: "0.3.5.0",
  },
  {
    date: "2026-10-15",
    summary: "Toolcraft's color picker shown inline in Selection, with an eyedropper that samples any color on screen.",
    version: "0.3.6.0",
  },
  {
    date: "2026-10-15",
    summary: "Opacity, right-click layer order, Shift resizing and spacing rulers, selected-slide GIF export and deletion, icon families, custom slide sizes, Reel by default, and installed fonts that load fast and refit text.",
    version: "0.3.7.0",
  },
  {
    date: "2026-10-16",
    summary: "Works the same in Chrome, Brave, Edge, Dia and Safari: installed fonts drawn from their files, unplayable videos converted on import, an eyedropper everywhere; Infinity canvas and Timeline back; Reel by default.",
    version: "0.3.8.0",
  },
  {
    date: "2026-10-18",
    summary: "Export all slides, editable brand colors, slide and layer menus, snapping, copy and paste, text effects, clip ranges, project backup and a crash screen, and a faster, lighter editor.",
    version: "0.3.9.0",
  },
  {
    date: "2026-10-18",
    summary: "Resolution scale removed from Canvas settings: it no longer changed the preview or exports.",
    version: "0.3.10.0",
  },
  {
    date: "2026-10-18",
    summary: "Every release renumbered to four-part numbers under one first number until launch, and a compact version menu: one line per summary.",
    version: "0.3.11.0",
  },
  {
    date: "2026-10-20",
    summary: "A redesigned controls panel in the Standard typeface: a new Selection section, a color picker beside the panel, one Export as menu, Clip slides, and every element resizes from any side.",
    version: "0.4.0.0",
  },
  {
    date: "2026-10-21",
    summary: "Sharper MP4s for Instagram (true 4K for Reels, higher bitrate), Standard everywhere, a click outside a slide deselects, drag layers to reorder, Shift keeps a shape's proportions.",
    version: "0.4.1.0",
  },
  {
    date: "2026-10-21",
    summary: "The view stays put when slides are added or deleted, Insert is always open, the color row from the Figma design with the eyedropper back, Layers only for a selected slide, and panel text no longer highlights.",
    version: "0.4.2.0",
  },
  {
    date: "2026-10-21",
    summary: "Select slides from empty space, a compact media popover beside Insert, backgrounds in Slides, cleaner section and export labels, clearer video resolution choices, a confirmation before deleting slides with content, a Selection that's never empty, and every release renumbered under version 0 so launch can be 1.0.0.0.",
    version: "0.4.3.0",
  },
  {
    date: "2026-10-22",
    summary: "Playback starts paused, canvas zoom defaults to 25% and stays put across format changes, a plain version pill replaces the project and release menu, project files and backups are removed until a redesign, and Brand contains only logos and fonts.",
    version: "0.4.4.0",
  },
  {
    date: "2026-10-23",
    summary: "Slides save in IndexedDB (older saves move over), a Leave site? question before closing with unsaved changes, shadow, outline and highlight together with an outline width, exports into one picked folder, media imported into any slide, Phosphor-only icons in six styles, borderless inputs, 12 px labels and shorter help.",
    version: "0.4.5.0",
  },
  {
    date: "2026-10-27",
    summary: "The Figma redesign: chips whose keys rise on hover, 6 px smoothed corners, trimmed Standard text everywhere, inline SVG icons, quieter rulers, the version chip's release menu back, the new font tray as every tray, restyled popovers and menus, a compact Position grid and a new delete dialog.",
    version: "0.4.6.0",
  },
  {
    date: "2026-10-27",
    summary: "Descenders (g, j, p, q, y) no longer cut off in one-line labels, the Uploaded media popover in the new popover style, and the slide count always labelled No. of Slides with its − and + keys at the edges.",
    version: "0.4.6.1",
  },
  {
    date: "2026-10-27",
    summary: "An uploaded image no longer shows \"This video can't play\": only videos are checked for their clip length.",
    version: "0.4.6.2",
  },
  {
    date: "2026-10-28",
    notes: "A new home page with a liquid Posta wordmark and a turning ring of cards, and tooltips that no longer cover their buttons.",
    summary: "A landing page at / with a gooey Posta wordmark and a turning ring of cards; the editor moves to /app/, and toolbar and playback tooltips show clear of their chips.",
    version: "0.4.7.0",
  },
  {
    date: "2026-10-28",
    summary: "\"Saving paused\" is a compact card in the middle of the canvas, and the Icons picker is narrower, with five icons to a row and plain names on hover.",
    version: "0.4.7.1",
  },
  {
    date: "2026-10-28",
    notes: "Icons come with Posta: Insert > Icons searches on your device, works offline and sends nothing to another site.",
    summary: "Phosphor icons come with the app: Insert > Icons searches Phosphor's names and tags on your device and works offline, with no calls to Iconify.",
    version: "0.4.8.0",
  },
  {
    date: "2026-11-03",
    notes: "Save your project to a file and open it again later, a 500 MB project limit, a way to free space from deleted files, and smoother large uploads.",
    summary: "Editable project files with confirmed same-file saves, a 500 MB project limit, safe storage cleanup and smoother large uploads.",
    version: "0.4.9.0",
  },
  {
    date: "2026-11-04",
    notes: "A second tab no longer pauses saving, a liquid homepage wordmark, a File menu and clearer Export choices, a phone screen that offers to share the link, and smoother editing in big projects.",
    summary: "Second tabs only pause saving when they change the work, a liquid wordmark with a Cleanness setting, a File menu and labelled exports, a phone gate with Share link, and fewer redraws and lighter saves.",
    version: "0.4.10.0",
  },
  {
    date: "2026-11-05",
    notes: "Posta's public release: a Glimm entrance from the homepage, Storage in the File menu, brand cyan across the editor, and fields that show they're editable.",
    summary: "Public release: version numbers leave the File menu for the panel heading (Posta v1.0), Storage moves into the File menu, a prerendered Glimm entrance from the homepage, brand cyan as the primary color, and input hover states.",
    version: "1.0.0.0",
  },
];

export const latestPostaVersion = postaVersions[postaVersions.length - 1]!.version;

/** The version as the app shows it: "1.0" for 1.0.0.0, "1.2.1" for 1.2.1.0. */
export function displayVersion(version: string): string {
  const parts = version.split(".");
  while (parts.length > 2 && parts[parts.length - 1] === "0") parts.pop();
  return parts.join(".");
}

export const archivedBuildBasePath = (version: string) => `/builds/v${version}/`;

/** Where the latest build's editor opens; the landing page (index.html) has /. */
export const latestEditorPath = "/app/";

/** Orders "0.3.9.0" < "0.3.10.0" < "0.3.10.1" < "0.4.0.0". */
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

// Locally, each frozen build opens on its own host name under .localhost
// (v0.3.7.0 → v0-3-7-0.localhost), which browsers send to this machine. A different
// origin gets its own localStorage and IndexedDB, so a frozen build can never
// read or overwrite the latest build's saved work, or another frozen build's.
// The latest build runs on localhost (or 127.0.0.1, which `npm run dev`
// prints); neither is ever used by a frozen build.
const latestBuildHost = "localhost";
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const isLoopbackHost = (hostname: string) => loopbackHosts.has(hostname) || hostname.endsWith(".localhost");

/** "v0-3-7-0.localhost" for v0.3.7.0. */
export function archivedBuildHost(version: string): string {
  return `v${version.replaceAll(".", "-")}.localhost`;
}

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
  const host = !isLoopbackHost(location.hostname)
    ? location.hostname
    : target === "latest"
      ? latestBuildHost
      : archivedBuildHost(target);
  const port = location.port ? `:${location.port}` : "";
  // The latest editor is at /app/ (the landing page has /). The dev server
  // serves a frozen copy only by its file name.
  const path = target === "latest" ? latestEditorPath : `${archivedBuildBasePath(target)}index.html`;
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
