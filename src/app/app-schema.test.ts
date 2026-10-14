import { describe, expect, it } from "vitest";

import { appSchema } from "./app-schema";
import { colorControlType, insertControlType, mediaControlType, movementControlType, slidesControlType, typographyControlType } from "./posta-controls";
import { postaTargets } from "../posta/slide-model";

describe("appSchema", () => {
  const controls = appSchema.panels.controls?.sections.flatMap((section) => Object.values(section.controls)) ?? [];

  it("declares every Posta target in the panel", () => {
    expect(appSchema.canvas.size).toMatchObject({ height: 1350, width: 1080 });
    const targets = controls.map((control) => control.target);
    // Fonts and slide media are upload slots filled by the Typography and Media controls.
    const uploadSlots: string[] = [postaTargets.fonts, postaTargets.media,
      postaTargets.colorLight, postaTargets.colorDark, postaTargets.colorAccent, postaTargets.logoAnchor];
    for (const target of Object.values(postaTargets).filter((target) => !uploadSlots.includes(target))) {
      expect(targets).toContain(target);
    }
    const typeOf = (target: string) => controls.find((control) => control.target === target)?.type;
    expect(typeOf(postaTargets.deck)).toBe(slidesControlType);
    expect(typeOf(postaTargets.mediaPanel)).toBe(mediaControlType);
    expect(typeOf(postaTargets.selection)).toBe(movementControlType);
    expect(typeOf(postaTargets.layout)).toBe(typographyControlType);
    expect(typeOf("editor.shapes")).toBe(insertControlType);
    expect(typeOf("editor.color")).toBe(colorControlType);
  });

  it("orders the panel: Slides, Insert, Selection, Brand, then runtime Settings", () => {
    const sections = appSchema.panels.controls?.sections ?? [];
    const titles = sections.map((section) => section.title);
    const at = (title: string) => titles.indexOf(title);
    expect(at("Slides")).toBeGreaterThanOrEqual(0);
    expect(at("Insert")).toBe(at("Slides") + 1);
    expect(at("Selection")).toBe(at("Insert") + 1);
    expect(at("Brand")).toBe(at("Selection") + 1);
    expect(sections.findIndex((section) => section.id === "runtime.setup")).toBeGreaterThan(at("Brand"));
    // One section per job: no leftovers from the section-per-feature layout.
    for (const title of ["Movement", "Shapes & icons", "Color", "Media", "Typography", "Logo", "Logo file", "Carousel", "Brand colors", "Logo size"]) {
      expect(titles).not.toContain(title);
    }
    // Every control the selection inspector edits lives in Selection.
    const selection = sections.find((section) => section.title === "Selection");
    expect(Object.values(selection?.controls ?? {}).map((control) => control.target)).toEqual(
      ["editor.selection", "slides.layout", "editor.media", "editor.color"],
    );
  });

  it("keeps whole-deck sections out of the section Reset", () => {
    const posta = (appSchema.panels.controls?.sections ?? []).filter((section) => ["Slides", "Insert", "Selection", "Brand"].includes(section.title ?? ""));
    expect(posta).toHaveLength(4);
    for (const section of posta) expect(section.resettable).toBe(false);
  });

  it("persists the workspace locally", () => {
    expect(appSchema.persistence.storage).toBe("localStorage");
    if (appSchema.persistence.storage !== "localStorage") return;
    expect(appSchema.persistence.additionalValueTargets).toEqual(expect.arrayContaining(["colors.light", "colors.dark", "colors.accent", "logo.anchor"]));
    expect(appSchema.persistence.include).toEqual(expect.arrayContaining(["canvas", "media", "timeline", "values"]));
  });
});
