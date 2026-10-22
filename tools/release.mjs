// Prepares a release of the newest version in src/posta/versions.ts:
//
//   npm run release            check, then freeze it (npm run version:archive)
//   npm run release -- --check only check
//
// Checks that CHANGELOG.md has a "## v<N> — <date>" entry for it and that
// public/builds/v<N>/ doesn't exist yet, freezes the build, then prints what is
// left to do. It never commits, tags or pushes: the owner does that.
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checkOnly = process.argv.includes("--check");

function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}

const versionsSource = await fs.readFile(path.join(appRoot, "src/posta/versions.ts"), "utf8");
const entries = [...versionsSource.matchAll(/date:\s*"([^"]+)",[\s\S]*?version:\s*"(\d+(?:\.\d+)*)"/gu)].map((match) => ({ date: match[1], version: match[2] }));
if (entries.length === 0) fail("no versions found in src/posta/versions.ts.");
const { date, version } = entries.at(-1);

const changelog = await fs.readFile(path.join(appRoot, "CHANGELOG.md"), "utf8");
const heading = new RegExp(`^## v${version.replaceAll(".", "\\.")} — (\\d{4}-\\d{2}-\\d{2})\\s*$`, "mu").exec(changelog);
if (!heading) fail(`CHANGELOG.md has no "## v${version} — ${date}" entry. Add one (see "Releasing a new version").`);
if (heading[1] !== date) fail(`CHANGELOG.md dates v${version} ${heading[1]}, versions.ts says ${date}.`);

const outDir = path.join(appRoot, "public", "builds", `v${version}`);
const archived = await fs.access(outDir).then(() => true, () => false);
if (archived) fail(`${path.relative(appRoot, outDir)} already exists: v${version} is frozen. Add the next version first.`);

console.log(`release: v${version} (${date}) has its CHANGELOG.md entry.`);
if (checkOnly) process.exit(0);

const archive = spawnSync(process.execPath, [path.join(appRoot, "tools/archive-build.mjs")], { cwd: appRoot, stdio: "inherit" });
if (archive.status !== 0) fail("npm run version:archive failed.");

console.log(`
Next steps for v${version}:
  1. npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:e2e:safari
  2. Look at the frozen copy: npm run dev, then http://v${version.replaceAll(".", "-")}.localhost:3002/builds/v${version}/index.html
  3. Commit (versions.ts, CHANGELOG.md, public/builds/v${version}/) and push to main; Cloudflare deploys it.
  4. Optionally tag it:
       git tag -a v${version} -m "Posta v${version}" && git push origin v${version}
`);
