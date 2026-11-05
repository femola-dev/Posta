// The landing page's light / dark head script (index.html) runs before the
// first paint. The deployed site's Content-Security-Policy (public/_headers)
// blocks inline scripts except by hash, so the hash there must match the
// script exactly; a mismatch would silently leave every visitor in light mode.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..", "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const headers = readFileSync(path.join(root, "public", "_headers"), "utf8");

describe("landing theme script", () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map((match) => match[1]!);

  it("is index.html's only inline script, and the CSP allows its exact hash", () => {
    expect(scripts).toHaveLength(1);
    const hash = createHash("sha256").update(scripts[0]!).digest("base64");
    expect(headers).toContain(`'sha256-${hash}'`);
  });

  it("reads and writes the setting the editor uses", () => {
    const runtime = readFileSync(path.join(root, "src/toolcraft/runtime/react/app-shell/theme-runtime.tsx"), "utf8");
    const key = /TOOLCRAFT_THEME_PREFERENCE_STORAGE_KEY = "([^"]+)"/u.exec(runtime)?.[1];
    expect(key).toBe("appearance.theme.v1");
    expect(scripts[0]).toContain(`"${key}"`);
    expect(readFileSync(path.join(root, "src/landing/landing.ts"), "utf8")).toContain(`const themeKey = "${key}";`);
  });
});
