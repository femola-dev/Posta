// Opt-in disk / responsiveness smoke check. Run with:
// POSTA_LARGE_PROJECT=1 npm run test:e2e -- e2e/manual/large-project.spec.ts
// POSTA_LARGE_PROJECT=1 npm run test:e2e:safari -- e2e/manual/large-project.spec.ts
// This complements, rather than substitutes for, Activity Monitor in native
// Chrome and Safari. The MP4 is padded on disk; no near-500 MB JS buffer is made.
import { execFileSync } from "node:child_process";
import { copyFileSync, createReadStream, mkdirSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { chooseFormat, fixtures, openPosta, readSavedWorkspace } from "../posta-test-helpers";

function browserRss(): number {
  const rows = execFileSync("ps", ["-A", "-o", "pid=,ppid=,rss="], { encoding: "utf8" }).trim().split("\n").map((line) => line.trim().split(/\s+/u).map(Number));
  const descendants = new Set([process.pid]);
  for (let pass = 0; pass < 8; pass++) for (const [pid, parent] of rows) if (descendants.has(parent!)) descendants.add(pid!);
  return rows.reduce((sum, [pid, , rss]) => sum + (descendants.has(pid!) && pid !== process.pid ? rss! * 1024 : 0), 0);
}

test("large-media: save and open a project containing a 498 MB video", async ({ page: initialPage, browser }, info) => {
  let page = initialPage;
  let restoreContext: BrowserContext | undefined;
  test.skip(process.env.POSTA_LARGE_PROJECT !== "1", "Opt in with POSTA_LARGE_PROJECT=1; writes temporary 498 MB files.");
  test.setTimeout(240_000);
  const folder = `/tmp/posta-large-project-${info.project.name}`;
  mkdirSync(folder, { recursive: true });
  const video = `${folder}/near-limit.mp4`, copy = `${folder}/near-limit.posta`;
  copyFileSync(fixtures.clip, video); truncateSync(video, 498_000_000);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(video)) hash.update(chunk);
  const ref = `media:file:sha256:${hash.digest("hex")}`;
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openPosta(page);
    // Stage the file directly so measurements exclude the existing import
    // decoder / SHA step. The project writer and reader are what is tested.
    await page.evaluate(() => { const input = document.createElement("input"); input.type = "file"; input.id = "large-test-input"; input.hidden = true; document.body.append(input); });
    await page.locator("#large-test-input").setInputFiles(video);
    const reload = page.waitForEvent("load");
    await page.evaluate(async (ref) => {
      const { openProjectRepository } = await import("/src/app/project-transfer.ts");
      const { installedWorkspaceStorage, workspaceKey } = await import("/src/app/workspace-storage-setup.ts");
      const blob = document.querySelector<HTMLInputElement>("#large-test-input")!.files![0]!;
      const storage = installedWorkspaceStorage()!;
      storage.replacing = true;
      const repository = openProjectRepository(), lease = await repository.beginLease("large-test");
      await lease.put(ref, blob, { contentType: "video/mp4", dependencies: [], durable: true }); await lease.commit();
      const workspace = JSON.parse(storage.getItem(workspaceKey)!);
      // Kept in Uploaded media, without adding a preview decoder to the test.
      workspace.state.mediaAssets.push({ id: "large-video", layerId: "large-video-layer", assetKind: "file", fileName: "near-limit.mp4", mimeType: "video/mp4", sourceTarget: "slides.media", position: { x: 0, y: 0 }, resourceRef: ref });
      await storage.replaceItem(workspaceKey, JSON.stringify(workspace)); await repository.dispose();
      window.location.reload();
    }, ref);
    await reload;
    await expect.poll(() => readSavedWorkspace(page)).toContain("near-limit.mp4");
    await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success", { timeout: 60_000 });
    const baseline = browserRss(); let peak = baseline;
    timer = setInterval(() => { peak = Math.max(peak, browserRss()); }, 200);
    await page.evaluate(() => {
      let last = performance.now();
      (window as unknown as { largeGap: number }).largeGap = 0;
      setInterval(() => { const now = performance.now(); const state = window as unknown as { largeGap: number }; state.largeGap = Math.max(state.largeGap, now - last); last = now; }, 20);
    });
    const start = Date.now(), downloading = page.waitForEvent("download");
    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.locator("[data-posta-save-status]")).toContainText("Saving…");
    await page.screenshot({ path: `/tmp/posta-storage-review/${info.project.name}/saving-copy.png` });
    const download = await Promise.race([
      downloading,
      page.getByRole("dialog", { name: "Can't save a copy" }).waitFor().then(async () => {
        throw new Error(await page.getByRole("dialog", { name: "Can't save a copy" }).innerText());
      }),
    ]);
    await download.saveAs(copy);
    const saveMs = Date.now() - start;
    const saveGap = await page.evaluate(() => (window as unknown as { largeGap: number }).largeGap);
    // Use a fresh storage partition, as on another device. Deleting IndexedDB
    // and navigating away can leave large Blob usage in WebKit's quota until
    // its cached old page is gone; that tests free space rather than restore.
    await page.context().close();
    restoreContext = await browser.newContext();
    page = await restoreContext.newPage();
    await openPosta(page);
    await chooseFormat(page, "Story");
    await page.evaluate(() => {
      let last = performance.now();
      (window as unknown as { largeGap: number }).largeGap = 0;
      setInterval(() => { const now = performance.now(); const state = window as unknown as { largeGap: number }; state.largeGap = Math.max(state.largeGap, now - last); last = now; }, 20);
    });
    const openStart = Date.now();
    await page.locator("[data-posta-project-input]").setInputFiles(copy);
    const dialog = page.getByRole("dialog", { name: /^Open /u });
    await expect(dialog).toBeVisible({ timeout: 120_000 });
    const openGap = await page.evaluate(() => (window as unknown as { largeGap: number }).largeGap);
    const loaded = page.waitForEvent("load");
    await dialog.getByRole("button", { name: "Open project", exact: true }).click(); await loaded;
    await expect.poll(() => readSavedWorkspace(page)).toContain("near-limit.mp4");
    // A second upload cannot exceed the shared project budget, even though
    // this additional file is well below the per-file size of the first.
    await page.locator("input[data-posta-media-input]").setInputFiles({ name: "extra.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(2_000_000) });
    await expect(page.getByRole("dialog", { name: "Uploaded media" })).toContainText("500 MB limit");
    expect(JSON.parse(await readSavedWorkspace(page)).state.mediaAssets).toHaveLength(1);
    const result = { engine: info.project.name, videoBytes: 498_000_000, saveMs, openMs: Date.now() - openStart, saveMaxHeartbeatGapMs: saveGap, openMaxHeartbeatGapMs: openGap, baselineRssBytes: baseline, peakRssBytes: peak, rssGrowthBytes: peak - baseline };
    writeFileSync(`${folder}/result.json`, JSON.stringify(result, null, 2));
    console.log("near-500 MB project:", JSON.stringify(result));
    expect(peak - baseline).toBeLessThan(498_000_000);
    expect(saveGap).toBeLessThan(2_000);
    expect(openGap).toBeLessThan(2_000);
  } finally {
    if (timer) clearInterval(timer);
    await restoreContext?.close();
    rmSync(video, { force: true }); rmSync(copy, { force: true });
  }
});
