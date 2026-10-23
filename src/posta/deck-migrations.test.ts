// Golden fixtures: workspaces saved by the frozen 0.1.0.0, 0.2.0.0 and 0.3.0.0 builds (each
// with a photo, a logo file, an uploaded font and a typed text box) and by
// 0.4.4.0 (text with a highlight in its own color and a default shadow),
// loaded the way the app loads them and upgraded to the current format.

import { describe, expect, it } from "vitest";

import { parseToolcraftPersistenceSnapshotResult } from "@/toolcraft/runtime/composition/public-persistence";

import { appSchema } from "../app/app-schema";
import workspaceV2 from "./__fixtures__/workspace-v0.1.0.0.json";
import workspaceV3 from "./__fixtures__/workspace-v0.2.0.0.json";
import workspaceV4 from "./__fixtures__/workspace-v0.3.0.0.json";
import workspaceV0440 from "./__fixtures__/workspace-v0.4.4.0.json";
import { postaDataVersion, readPostaDataVersion, upgradeSlideLogos, upgradeTextEffects, upgradeWorkspace } from "./deck-migrations";
import { readSlideLayout, textEffectDefaults } from "./layout";
import { postaTargets, readDeck, type MediaAsset } from "./slide-model";

type Loaded = { canvasSize: { height: number; width: number }; mediaAssets: readonly MediaAsset[]; values: Record<string, unknown> };

function load(saved: unknown): Loaded {
  const parsed = parseToolcraftPersistenceSnapshotResult(appSchema, JSON.stringify(saved));
  if (parsed.kind !== "current") throw new Error(`Saved workspace did not load: ${parsed.kind}`);
  const { canvas, mediaAssets, values } = parsed.state;
  return {
    canvasSize: { height: canvas!.size!.height, width: canvas!.size!.width },
    mediaAssets: (mediaAssets ?? []) as readonly MediaAsset[],
    values: { ...values },
  };
}

const logoFrame = { height: 100, width: 200, x: 800, y: 72 };

/** Runs both upgrades the way the editor does and returns the new values. */
function upgrade(workspace: Loaded): Record<string, unknown> {
  const values = { ...workspace.values };
  const upgraded = upgradeWorkspace(values, workspace.mediaAssets, workspace.canvasSize);
  if (upgraded) {
    values[postaTargets.deck] = upgraded.deck;
    if (upgraded.layoutValue !== null) values[postaTargets.layout] = upgraded.layoutValue;
  }
  const logo = workspace.mediaAssets.find((asset) => asset.sourceTarget === postaTargets.logo);
  const logos = upgradeSlideLogos(values, workspace.mediaAssets, logo ? { assetId: logo.id, frame: logoFrame } : null);
  if (logos) {
    values[postaTargets.deck] = logos.deck;
    values[postaTargets.layout] = logos.layoutValue;
  }
  // Upgrading twice changes nothing.
  expect(upgradeWorkspace(values, workspace.mediaAssets, workspace.canvasSize)).toBeNull();
  expect(upgradeSlideLogos(values, workspace.mediaAssets, null)).toBeNull();
  return values;
}

const texts = (values: Record<string, unknown>, slideId: string) =>
  readSlideLayout(values[postaTargets.layout], slideId).texts.map((box) => box.text);

describe("saved work from older versions", () => {
  it("0.1.0.0: uploaded slides become a Carousel deck with the same ids, text and a placed logo", () => {
    const workspace = load(workspaceV2);
    expect(readPostaDataVersion(workspace.values)).toBe(0);
    const values = upgrade(workspace);
    const deck = readDeck(values, workspace.mediaAssets);
    expect(deck).toMatchObject({ format: "carousel", postaDataVersion });
    expect(deck.slides.map((slide) => [slide.id, slide.media?.assetId, slide.logo])).toEqual([["media-1", "media-1", false]]);
    expect(texts(values, "media-1")).toContain("Hello v2");
    // 0.1.0.0 showed the logo file on every slide; now it is a placed logo.
    expect(readSlideLayout(values[postaTargets.layout], "media-1").logos).toEqual([
      expect.objectContaining({ assetId: "media-2", ...logoFrame }),
    ]);
    expect(workspace.mediaAssets.map((asset) => asset.sourceTarget)).toContain(postaTargets.fonts);
  });

  it("0.2.0.0: the slide's logo frame becomes a placed logo; frames, text and the Carousel stay", () => {
    const workspace = load(workspaceV3);
    const before = readSlideLayout(workspace.values[postaTargets.layout], "slide-1");
    expect(before.logoFrame).toBeDefined();
    const values = upgrade(workspace);
    const deck = readDeck(values, workspace.mediaAssets);
    expect(deck).toMatchObject({ format: "carousel", postaDataVersion });
    expect(deck.slides.map((slide) => slide.logo)).toEqual([false]);
    const layout = readSlideLayout(values[postaTargets.layout], "slide-1");
    expect(layout.logoFrame).toBeUndefined();
    expect(layout.logos).toEqual([expect.objectContaining({ assetId: "media-2", ...before.logoFrame })]);
    expect(layout.mediaFrames).toEqual(before.mediaFrames);
    expect(texts(values, "slide-1")).toContain("Hello v3");
  });

  it("0.3.0.0: a chosen Carousel is kept; only the version is recorded", () => {
    const workspace = load(workspaceV4);
    const values = upgrade(workspace);
    const deck = readDeck(values, workspace.mediaAssets);
    expect(deck).toEqual({ ...readDeck(workspace.values, workspace.mediaAssets), postaDataVersion });
    expect(deck.format).toBe("carousel");
    expect(values[postaTargets.layout]).toEqual(workspace.values[postaTargets.layout]);
    expect(texts(values, "slide-1")).toContain("Hello v4");
  });

  it("0.4.4.0: each text's one effect becomes its effects, in the same color", () => {
    const workspace = load(workspaceV0440);
    const values = upgrade(workspace);
    expect(readDeck(values, workspace.mediaAssets).postaDataVersion).toBe(postaDataVersion);
    const saved = (values[postaTargets.layout] as Record<string, { texts: Record<string, unknown>[] }>)["slide-1"]!.texts;
    // The old fields are gone from what is saved.
    for (const box of saved) {
      expect(box).not.toHaveProperty("effect");
      expect(box).not.toHaveProperty("effectColor");
    }
    const [highlighted, shadowed] = readSlideLayout(values[postaTargets.layout], "slide-1").texts;
    expect(highlighted!.effects).toEqual({ highlight: { color: "#204080" } });
    expect(shadowed!.effects).toEqual({ shadow: { color: textEffectDefaults.shadow } });
    expect(texts(values, "slide-1")).toEqual(["Outlined", "Shadowed"]);
  });
});

describe("text effects saved before data version 2", () => {
  it("an outline keeps the width it was drawn with: 8% of the font size", () => {
    const layout = { s: { texts: [{ effect: "outline", fontSize: 100, id: "t", text: "Hi" }] } };
    const upgraded = upgradeTextEffects(layout);
    expect(readSlideLayout(upgraded, "s").texts[0]!.effects).toEqual({ outline: { color: "#000000", width: 8 } });
    // Read as is (before the upgrade runs) it looks the same.
    expect(readSlideLayout(layout, "s").texts[0]!.effects).toEqual({ outline: { color: "#000000", width: 8 } });
    // Nothing to upgrade a second time.
    expect(upgradeTextEffects(upgraded)).toBeNull();
    expect(upgradeTextEffects({ s: { texts: [{ id: "t", text: "Plain" }] } })).toBeNull();
  });
});

describe("upgradeWorkspace", () => {
  it("makes a never-edited workspace a Reel, canvas included, like any new one", () => {
    const upgraded = upgradeWorkspace({}, [], { height: 1350, width: 1080 });
    expect(upgraded?.deck).toMatchObject({ format: "reel", postaDataVersion });
    expect(upgraded?.canvasSize).toEqual({ height: 1920, width: 1080 });
    expect(upgradeWorkspace({}, [], { height: 1920, width: 1080 })?.canvasSize).toBeNull();
  });

  it("never switches a saved deck's format and leaves work from a newer Posta alone", () => {
    const deck = { background: "#000000", format: "carousel", slides: [{ id: "a" }] };
    const upgraded = upgradeWorkspace({ [postaTargets.deck]: deck }, [], { height: 1350, width: 1080 });
    expect(upgraded).toMatchObject({ canvasSize: null, deck: { format: "carousel", postaDataVersion } });
    const newer = { [postaTargets.deck]: { ...deck, postaDataVersion: postaDataVersion + 1 } };
    expect(upgradeWorkspace(newer, [], { height: 1350, width: 1080 })).toBeNull();
    expect(readDeck(newer).postaDataVersion).toBe(postaDataVersion + 1);
  });
});
