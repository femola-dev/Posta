import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import {
  gatherProjectResources,
  projectFileName,
  ProjectFileError,
  readProjectArchive,
  workspaceResourceRefs,
  writeProjectArchive,
  type PostaProject,
} from "./project-file";

const project: PostaProject = {
  exportedAt: "2026-10-17T10:00:00.000Z",
  missingRefs: ["image:gone"],
  postaVersion: "4.8",
  resources: [
    { bytes: new Uint8Array([1, 2, 3]), contentType: "image/png", dependencies: [], ref: "image:abc" },
    { bytes: new Uint8Array([4, 5]), contentType: "font/woff2", dependencies: ["image:abc"], ref: "file:def" },
  ],
  settings: { "posta:ruler-guides:v1": "[]" },
  workspace: { state: { mediaAssets: [] }, version: 2 },
};

describe("project file", () => {
  it("round-trips the workspace, settings and every file's bytes", () => {
    const read = readProjectArchive(writeProjectArchive(project));
    expect(read.workspace).toEqual(project.workspace);
    expect(read.settings).toEqual(project.settings);
    expect(read.missingRefs).toEqual(["image:gone"]);
    expect(read.postaVersion).toBe("4.8");
    expect(read.resources.map((resource) => ({ ...resource, bytes: [...resource.bytes] }))).toEqual([
      { bytes: [1, 2, 3], contentType: "image/png", dependencies: [], ref: "image:abc" },
      { bytes: [4, 5], contentType: "font/woff2", dependencies: ["image:abc"], ref: "file:def" },
    ]);
  });

  it("refuses files that aren't projects, newer formats and damaged ones with a readable message", () => {
    expect(() => readProjectArchive(new Uint8Array([1, 2, 3]))).toThrow(ProjectFileError);
    expect(() => readProjectArchive(zipSync({ "other.json": strToU8("{}") }))).toThrow(/isn't a Posta project/u);
    const newer = zipSync({ "project.json": strToU8(JSON.stringify({ format: "posta-project", formatVersion: 99 })) });
    expect(() => readProjectArchive(newer)).toThrow(/newer version of Posta/u);
    const missing = zipSync({
      "project.json": strToU8(JSON.stringify({
        format: "posta-project",
        formatVersion: 1,
        resources: [{ contentType: "image/png", dependencies: [], path: "resources/0", ref: "image:abc" }],
        settings: {},
        workspace: {},
      })),
    });
    expect(() => readProjectArchive(missing)).toThrow(/missing some of its media/u);
  });

  it("gathers dependencies once and reports files the store no longer has", async () => {
    const store = new Map([
      ["a", { bytes: new Uint8Array([1]), contentType: "x/y", dependencies: ["b", "c"] }],
      ["b", { bytes: new Uint8Array([2]), contentType: "x/y", dependencies: ["a"] }],
    ]);
    const { missingRefs, resources } = await gatherProjectResources(["a", "b"], async (ref) => store.get(ref) ?? null);
    expect(resources.map((resource) => resource.ref)).toEqual(["a", "b"]);
    expect(missingRefs).toEqual(["c"]);
  });

  it("reads the file refs of a saved workspace and names files by date", () => {
    expect(workspaceResourceRefs(null).size).toBe(0);
    expect(workspaceResourceRefs({ state: {} }).size).toBe(0);
    expect(projectFileName(new Date(2026, 9, 7))).toBe("posta-project-2026-10-07.posta");
  });
});
