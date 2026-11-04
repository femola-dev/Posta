import { readFileSync } from "node:fs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { blobCrc32, clearResourceCrcCache, crc32, gatherProjectResources, projectFileName, readProjectArchive, workspaceResourceRefs, writeProjectArchive, type PostaProject } from "./project-file";
import { maxProjectBytes } from "./project-limits";

const resource = { ref: "image-ref", blob: new Blob(["image bytes"]), contentType: "image/png", dependencies: ["font-ref"] };
const project: PostaProject = { savedAt: "2026-11-02T14:00:00Z", postaVersion: "0.4.8.0", workspace: { version: 0, state: { mediaAssets: [{ assetKind: "image", resourceRef: "image-ref" }] } }, settings: { "posta:ruler-guides:v1": "[]" }, resources: [resource, { ...resource, ref: "font-ref", dependencies: [], contentType: "font/woff2" }], missingRefs: ["lost-ref"] };
async function altered(edit: (manifest: Record<string, unknown>, files: Record<string, Uint8Array>) => void, deflate = false): Promise<Blob> {
  const files = unzipSync(new Uint8Array(await (await writeProjectArchive(project)).arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["project.json"]!));
  edit(manifest, files);
  files["project.json"] = strToU8(JSON.stringify(manifest));
  return new Blob([zipSync(files, { level: deflate ? 6 : 0 })]);
}
describe("project archives", () => {
  // Refs are content hashes in Posta; these tests reuse one ref for different bytes.
  beforeEach(() => clearResourceCrcCache());
  it("reads each resource's bytes for its CRC once, then reuses it on later saves", async () => {
    const blob = new Blob(["image bytes"]);
    const slice = vi.spyOn(blob, "slice");
    const media = { ...project, resources: [{ ...resource, blob, dependencies: [] }] };
    await writeProjectArchive(media);
    const reads = slice.mock.calls.length;
    expect(reads).toBeGreaterThan(0);
    const again = await writeProjectArchive(media);
    expect(slice.mock.calls.length).toBe(reads);
    expect(await (await readProjectArchive(again)).resources[0]!.blob.text()).toBe("image bytes");
  });
  it("rejects forged expanded sizes before building a large output Blob", async () => {
    const bytes = zipSync({ "project.json": new Uint8Array(32 * 1024 * 1024).fill(32) }, { level: 6 });
    const view = new DataView(bytes.buffer);
    for (let at = 0; at < bytes.length - 46; at++) {
      if (view.getUint32(at, true) === 0x04034b50) view.setUint32(at + 22, 1, true);
      if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, 1, true);
    }
    const file = new Blob([bytes]), OriginalBlob = Blob;
    let largest = 0;
    vi.stubGlobal("Blob", class extends OriginalBlob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) { super(parts, options); largest = Math.max(largest, this.size); }
    });
    try {
      await expect(readProjectArchive(file)).rejects.toThrow("damaged");
      expect(largest).toBeLessThan(2 * 1024 * 1024);
    } finally { vi.unstubAllGlobals(); }
  });
  it("rejects oversized archives and exports before reading their media", async () => {
    const huge = { size: maxProjectBytes + 1, slice: () => { throw new Error("must not read"); } } as unknown as Blob;
    await expect(readProjectArchive(huge)).rejects.toThrow("500 MB limit");
    await expect(writeProjectArchive({ ...project, resources: [{ ...resource, blob: huge }] })).rejects.toThrow("500 MB limit");
  });
  it("rejects compressed archives whose declared expanded content exceeds the limit before inflating", async () => {
    const bytes = new Uint8Array(await (await altered(() => undefined, true)).arrayBuffer());
    const view = new DataView(bytes.buffer);
    for (let at = 0; at < bytes.length - 46; at++) {
      if (view.getUint32(at, true) === 0x02014b50) { view.setUint32(at + 24, maxProjectBytes + 1, true); break; }
    }
    await expect(readProjectArchive(new Blob([bytes]))).rejects.toThrow("500 MB limit");
  });
  it("streams CRC-32 with the standard known values", async () => {
    expect((crc32(strToU8("123456789")) ^ 0xffffffff) >>> 0).toBe(0xcbf43926);
    expect(await blobCrc32(new Blob())).toBe(0);
    expect(await blobCrc32(new Blob(["hello ", "world"]))).toBe(0x0d4a1185);
  });
  it("round trips v2, including dependencies, settings and missing refs", async () => {
    const file = await writeProjectArchive(project);
    const read = await readProjectArchive(file);
    expect({ ...read, resources: [] }).toEqual({ ...project, resources: [] });
    expect(await read.resources[0]!.blob.text()).toBe("image bytes");
    expect(read.resources[0]!.dependencies).toEqual(["font-ref"]);
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
    expect(Object.keys(files)).toEqual(["media/image-ref", "media/font-ref", "project.json"]);
    expect(JSON.parse(strFromU8(files["project.json"]!))).toMatchObject({ formatVersion: 2, resources: [{ size: 11 }, { size: 11 }] });
  });
  it("uses slices and streams without asking for the whole archive or media buffer", async () => {
    const blob = new Blob(["large media"]);
    blob.arrayBuffer = () => { throw new Error("whole media copied"); };
    const file = await writeProjectArchive({ ...project, resources: [{ ...resource, blob, dependencies: [] }] });
    file.arrayBuffer = () => { throw new Error("whole archive copied"); };
    expect((await readProjectArchive(file)).resources[0]!.blob.size).toBe(11);
  });
  it("opens the v1 fixture written with the old writer", async () => {
    const file = new Blob([readFileSync(new URL("./__fixtures__/project-v1.posta", import.meta.url))]);
    const read = await readProjectArchive(file);
    expect(read.savedAt).toBe("2026-10-17T12:00:00.000Z");
    expect(read.resources.map((entry) => entry.contentType)).toEqual(["image/png", "font/woff2"]);
  });
  it("opens method-8 media, such as a project re-zipped in Finder", async () => {
    const file = await altered(() => undefined, true);
    expect(await (await readProjectArchive(file)).resources[0]!.blob.text()).toBe("image bytes");
  });
  it("reports not a project, wrong format, newer format, bad manifest and missing media distinctly", async () => {
    await expect(readProjectArchive(new Blob(["notes"])) ).rejects.toThrow("isn't a Posta project");
    await expect(readProjectArchive(new Blob([zipSync({ "notes.txt": strToU8("notes") })]))).rejects.toThrow("isn't a Posta project");
    await expect(readProjectArchive(await altered((manifest) => { manifest.format = "other"; }))).rejects.toThrow("isn't a Posta project");
    await expect(readProjectArchive(await altered((manifest) => { manifest.formatVersion = 3; }))).rejects.toThrow("newer version of Posta");
    await expect(readProjectArchive(await altered((manifest) => { manifest.workspace = null; }))).rejects.toThrow("damaged");
    await expect(readProjectArchive(await altered((_manifest, files) => { delete files["media/image-ref"]; }))).rejects.toThrow("missing some of its media");
    await expect(readProjectArchive(await altered((manifest) => { manifest.resources = []; }))).rejects.toThrow("missing some of its media");
  });
  it("rejects CRC mismatch, truncation and unsupported methods", async () => {
    const good = await writeProjectArchive(project);
    const bytes = new Uint8Array(await good.arrayBuffer());
    bytes[30 + "media/image-ref".length] = bytes[30 + "media/image-ref".length]! ^ 1;
    await expect(readProjectArchive(new Blob([bytes]))).rejects.toThrow("damaged");
    await expect(readProjectArchive(good.slice(0, good.size - 5))).rejects.toThrow("damaged");
    const unknown = new Uint8Array(await good.arrayBuffer());
    const view = new DataView(unknown.buffer);
    for (let i = 0; i < unknown.length - 46; i++) if (view.getUint32(i, true) === 0x02014b50) { view.setUint16(i + 10, 99, true); break; }
    await expect(readProjectArchive(new Blob([unknown]))).rejects.toThrow("damaged");
  });
  it("refuses projects over the classic ZIP size limit before reading media", async () => {
    const huge = { size: 0x1_0000_0000, stream: () => { throw new Error("must not read"); } } as unknown as Blob;
    await expect(writeProjectArchive({ ...project, resources: [{ ...resource, blob: huge }] })).rejects.toThrow("larger than 4 GB");
  });
  it("follows dependencies once and reports missing files", async () => {
    const read = await gatherProjectResources(["a", "a", "lost"], async (ref) => ref === "lost" ? null : { ...resource, dependencies: ref === "a" ? ["b"] : ["a"] });
    expect(read.resources.map((entry) => entry.ref)).toEqual(["a", "b"]);
    expect(read.missingRefs).toEqual(["lost"]);
    expect([...workspaceResourceRefs(project.workspace)]).toEqual(["image-ref"]);
    expect(projectFileName(new Date(2026, 0, 3))).toBe("posta-project-2026-01-03.posta");
  });
});
