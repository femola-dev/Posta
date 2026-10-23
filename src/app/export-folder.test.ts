import { describe, expect, it } from "vitest";

import { exportFolderSupported, freeFileName } from "./export-folder";

describe("export folder", () => {
  it("never overwrites: a taken name gets (2), (3)…", async () => {
    const taken = new Set(["posta-slide-1.png", "posta-slide-1 (2).png"]);
    expect(await freeFileName("posta-slide-1.png", async (name) => taken.has(name))).toBe("posta-slide-1 (3).png");
    expect(await freeFileName("slides.zip", async () => false)).toBe("slides.zip");
    expect(await freeFileName("README", async (name) => name === "README")).toBe("README (2)");
  });

  it("isn't offered where the browser can't write to a folder", () => {
    expect(exportFolderSupported()).toBe(false);
  });
});
