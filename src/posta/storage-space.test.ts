import { describe, expect, it } from "vitest";
import { checkImportSpace, fits, nearlyFull, readSpace } from "./storage-space";
describe("browser space", () => {
  it("refuses a batch that exceeds the whole-project limit, even when each file fits alone", async () => {
    const file = (size: number) => ({ size, type: "video/mp4" }) as File;
    expect(await checkImportSpace([file(500_000_001)])).toContain("500 MB limit");
    expect(await checkImportSpace([file(250_000_000), file(250_000_000)])).toContain("These files would");
    expect(await checkImportSpace([file(100_000_000)], 400_000_000)).toContain("500 MB limit");
  });
  it("allows unknown quota and reserves a five percent margin on imports", () => {
    expect(fits(1e12, null)).toBe(true);
    expect(fits(100, { usage: 895, quota: 1000 })).toBe(true);
    expect(fits(100, { usage: 896, quota: 1000 })).toBe(false);
    expect(fits(1, { usage: 1001, quota: 1000 })).toBe(false);
    expect(nearlyFull(null)).toBe(false);
    expect(nearlyFull({ usage: 799, quota: 1000 })).toBe(false);
    expect(nearlyFull({ usage: 800, quota: 1000 })).toBe(true);
  });
  it("handles missing, denied and invalid estimates without blocking uploads", async () => {
    expect(await readSpace({})).toBeNull();
    expect(await readSpace({ estimate: async () => { throw new Error("blocked"); } })).toBeNull();
    expect(await readSpace({ estimate: async () => ({ quota: 0, usage: 1 }) })).toBeNull();
    expect(await readSpace({ estimate: async () => ({ quota: 100, usage: 20 }) })).toEqual({ quota: 100, usage: 20 });
  });
});
