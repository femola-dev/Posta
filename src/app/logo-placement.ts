// Placing a brand logo on a slide: dropped where it was dragged to from
// Insert > Brand, or centered on the selected slide when clicked there.

import type * as React from "react";

import type { ToolcraftCommand, ToolcraftState } from "@/toolcraft/runtime/state/types";

import { newLogoId, readSlideLayout, type LogoItem } from "../posta/layout";
import { getPresentationUrl, loadImage } from "../posta/media-resources";
import { postaTargets } from "../posta/slide-model";
import { writeSelection, writeSlideLayout } from "./layout-commands";
import { markSelectionIntent } from "./selection-intent";

/** The drag-and-drop data type carrying a logo file's asset id. */
export const logoDragType = "application/x-posta-logo";

// New logos start at 18% of the slide width, like the old default logo size.
const startWidth = 0.18;

export async function placeLogo(
  dispatch: React.Dispatch<ToolcraftCommand>,
  getState: () => ToolcraftState,
  assetId: string,
  slideId: string,
  // Slide pixels to center the logo on; the slide's center when omitted.
  at?: Readonly<{ x: number; y: number }>,
): Promise<void> {
  const url = getPresentationUrl(assetId);
  if (!url) return;
  const image = await loadImage(url);
  const state = getState();
  const { height: slideHeight, width: slideWidth } = state.canvas.size;
  const width = Math.round(slideWidth * startWidth);
  // Exact proportions (not rounded), so later W/H edits keep the file's aspect.
  const height = width * image.naturalHeight / Math.max(1, image.naturalWidth);
  const center = at ?? { x: slideWidth / 2, y: slideHeight / 2 };
  const logo: LogoItem = {
    assetId,
    height,
    id: newLogoId(),
    width,
    x: Math.round(center.x - width / 2),
    y: Math.round(center.y - height / 2),
  };
  const layoutValue = state.values[postaTargets.layout];
  const layout = readSlideLayout(layoutValue, slideId);
  writeSlideLayout(dispatch, layoutValue, slideId, { ...layout, logos: [...(layout.logos ?? []), logo] }, { label: "Add logo" });
  markSelectionIntent();
  writeSelection(dispatch, { element: "logo", id: logo.id, slideId });
}
