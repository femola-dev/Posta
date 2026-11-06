// The homepage prerenders the editor with an inline speculation-rules script
// (startLandingTransition). The deployed CSP (public/_headers) allows inline
// scripts only by hash, so each rule's hash must be listed there exactly; a
// mismatch would quietly bring back the pause between the entry sweeps.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { prerenderRules } from "./page-transition";

const headers = readFileSync(path.resolve(__dirname, "..", "public", "_headers"), "utf8");

describe("editor prerender rules", () => {
  it.each(Object.entries(prerenderRules))("the CSP allows the %s rule by its hash", (_theme, rules) => {
    const hash = createHash("sha256").update(rules).digest("base64");
    expect(headers).toContain(`'sha256-${hash}'`);
  });

  it("prerender the editor pages the entry overlays live on", () => {
    const editor = readFileSync(path.resolve(__dirname, "..", "app", "index.html"), "utf8");
    for (const rules of Object.values(prerenderRules)) {
      const url = (JSON.parse(rules) as { prerender: { urls: string[] }[] }).prerender[0]!.urls[0]!;
      expect(url.startsWith("/app/#")).toBe(true);
      expect(editor).toContain(`id="${url.slice("/app/#".length)}"`);
    }
  });
});
