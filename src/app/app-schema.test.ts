import { describe, expect, it } from "vitest";

import { appSchema } from "./app-schema";
import { mediaControlType, movementControlType, slidesControlType, typographyControlType } from "./posta-controls";
import { postaTargets } from "../posta/slide-model";

describe("appSchema", () => {
  const controls = appSchema.panels.controls?.sections.flatMap((section) => Object.values(section.controls)) ?? [];

  it("declares every Posta target in the panel", () => {
    expect(appSchema.canvas.size).toMatchObject({ height: 1350, width: 1080 });
    const targets = controls.map((control) => control.target);
    // Fonts and slide media are upload slots filled by the Typography and Media controls.
    const uploadSlots: string[] = [postaTargets.fonts, postaTargets.media];
    for (const target of Object.values(postaTargets).filter((target) => !uploadSlots.includes(target))) {
      expect(targets).toContain(target);
    }
    const typeOf = (target: string) => controls.find((control) => control.target === target)?.type;
    expect(typeOf(postaTargets.deck)).toBe(slidesControlType);
    expect(typeOf(postaTargets.mediaPanel)).toBe(mediaControlType);
    expect(typeOf(postaTargets.selection)).toBe(movementControlType);
    expect(typeOf(postaTargets.layout)).toBe(typographyControlType);
  });

  it("orders Slides, Movement, Media, then Typography", () => {
    const titles = appSchema.panels.controls?.sections.map((section) => section.title) ?? [];
    const at = (title: string) => titles.indexOf(title);
    expect(at("Movement")).toBe(at("Slides") + 1);
    expect(at("Media")).toBe(at("Movement") + 1);
    expect(at("Typography")).toBe(at("Media") + 1);
    expect(titles).not.toContain("Carousel");
  });

  it("persists the workspace locally", () => {
    expect(appSchema.persistence.storage).toBe("localStorage");
    if (appSchema.persistence.storage !== "localStorage") return;
    expect(appSchema.persistence.include).toEqual(expect.arrayContaining(["canvas", "media", "timeline", "values"]));
  });
});
