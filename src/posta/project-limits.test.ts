import { expect, it } from "vitest";
import { exceedsProjectLimit, importExceedsProjectLimit, maxProjectBytes, projectImportHeadroom } from "./project-limits";

it("caps the whole project at 500 decimal MB, reserving metadata space for uploads", () => {
  expect(maxProjectBytes).toBe(500_000_000);
  expect(exceedsProjectLimit(maxProjectBytes)).toBe(false);
  expect(exceedsProjectLimit(maxProjectBytes + 1)).toBe(true);
  expect(importExceedsProjectLimit(200_000_000, 299_000_000)).toBe(false);
  expect(importExceedsProjectLimit(200_000_000, 299_000_001)).toBe(true);
  expect(importExceedsProjectLimit(maxProjectBytes - projectImportHeadroom, 0)).toBe(false);
});
