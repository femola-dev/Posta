// Freezes the current source as public/builds/v<N>/, where N is the newest
// entry in src/posta/versions.ts. The Version section opens these copies.
//
//   npm run version:archive
//
// The copy is a normal production build served from /builds/v<N>/. It does not
// copy public/ into itself, so earlier archives are never nested inside it.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const versionsSource = await fs.readFile(path.join(appRoot, "src/posta/versions.ts"), "utf8");
const versions = [...versionsSource.matchAll(/^\s*version:\s*"(\d+(?:\.\d+)*)",\s*$/gmu)].map((match) => match[1]);
if (versions.length === 0) throw new Error("No versions found in src/posta/versions.ts.");
const version = versions.at(-1);

const base = `/builds/v${version}/`;
const outDir = path.join(appRoot, "public", "builds", `v${version}`);
try {
  await fs.access(outDir);
  if (!process.argv.includes("--force")) {
    throw new Error(`${path.relative(appRoot, outDir)} already exists. Pass --force to rebuild it.`);
  }
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

// The copy is the editor alone (no landing page, vite.config.ts). Its page is
// built at app/index.html and moved up to the folder root below, where the
// Version menu opens it; its asset URLs already start with the base.
process.env.POSTA_ARCHIVE_BUILD = "1";
await build({
  base,
  build: { copyPublicDir: false, emptyOutDir: true, outDir },
  configFile: path.join(appRoot, "vite.config.ts"),
  root: appRoot,
});
// The dev server only serves the copy as /builds/v<N>/index.html (a bare
// /builds/v<N>/ falls back to the live app), but the copy's router expects
// /builds/v<N>/. Trim the file name before the app scripts run. The script is
// a file, not inline, so a Content-Security-Policy without 'unsafe-inline'
// (public/_headers) still runs it.
const trimScript = "trim-index-path.js";
await fs.writeFile(
  path.join(outDir, trimScript),
  'if(location.pathname.endsWith("/index.html"))history.replaceState(history.state,"",location.pathname.slice(0,-10)+location.search+location.hash);\n',
);
const indexPath = path.join(outDir, "index.html");
await fs.rename(path.join(outDir, "app", "index.html"), indexPath);
await fs.rmdir(path.join(outDir, "app"));
const indexHtml = await fs.readFile(indexPath, "utf8");
await fs.writeFile(indexPath, indexHtml.replace("<head>", `<head>\n    <script src="${base}${trimScript}"></script>`));

console.log(`Archived v${version} at ${path.relative(appRoot, outDir)} (served from ${base}).`);
