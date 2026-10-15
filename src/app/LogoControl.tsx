// Logos are placed elements (layout.logos): any number of brand logo files
// (Insert > Brand), dragged or clicked onto a slide, each freely positioned
// with its proportions kept. Before v4 there was one logo file, switched on
// per slide (DeckSlide.logo) at one frame per slide. This host converts those
// slides to placed logos once, so old workspaces keep their logos.

import { useEffect } from "react";

import { useToolcraftDispatch, useToolcraftMediaPresentationUrls, useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";

import { newLogoId, readSlideLayout, withSlideLayout, type SlideLayout } from "../posta/layout";
import { loadImage } from "../posta/media-resources";
import { getLogoPlacement } from "../posta/render-slide";
import { findUploadedAsset, postaTargets, readBrand, readDeck, type MediaAsset } from "../posta/slide-model";

/** Always mounted (EditorHosts.tsx). */
export function LogoMigrationHost() {
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  const mediaAssets = useToolcraftSelector((s) => s.mediaAssets);
  const legacyKey = useToolcraftSelector((s) =>
    readDeck(s.values, s.mediaAssets as readonly MediaAsset[]).slides.filter((slide) => slide.logo).map((slide) => slide.id).join(","));
  const urls = useToolcraftMediaPresentationUrls(mediaAssets);
  const asset = findUploadedAsset(mediaAssets as readonly MediaAsset[], postaTargets.logo);
  const url = asset ? urls.get(asset.id) : undefined;

  useEffect(() => {
    if (!legacyKey) return;
    const finish = (convert: ((layout: SlideLayout) => SlideLayout) | null) => {
      const state = store.getState();
      const deck = readDeck(state.values, state.mediaAssets as readonly MediaAsset[]);
      const legacy = deck.slides.filter((slide) => slide.logo);
      if (legacy.length === 0) return;
      if (convert) {
        let layoutValue: unknown = state.values[postaTargets.layout];
        for (const slide of legacy) layoutValue = withSlideLayout(layoutValue, slide.id, convert(readSlideLayout(layoutValue, slide.id)));
        dispatch({ history: "skip", target: postaTargets.layout, type: "controls.setValue", value: layoutValue });
      }
      // Not an edit of the user's: no undo step.
      dispatch({
        history: "skip",
        target: postaTargets.deck,
        type: "controls.setValue",
        value: { ...deck, slides: deck.slides.map((slide) => (slide.logo ? { ...slide, logo: false } : slide)) },
      });
    };
    // No logo file: nothing was showing, so there is nothing to convert.
    if (!asset) {
      finish(null);
      return;
    }
    if (!url) return;
    let active = true;
    loadImage(url).then((image) => {
      if (!active) return;
      const state = store.getState();
      const brand = readBrand(state.values);
      const { height, width } = state.canvas.size;
      finish((layout) => {
        const { logoFrame, logoTint, ...rest } = layout;
        const frame = logoFrame ?? getLogoPlacement(width, height, { height: image.naturalHeight, width: image.naturalWidth }, brand);
        return {
          ...rest,
          logos: [...(layout.logos ?? []), {
            assetId: asset.id,
            height: frame.height,
            id: newLogoId(),
            width: frame.width,
            x: frame.x,
            y: frame.y,
            ...(logoTint ? { tint: logoTint } : {}),
          }],
        };
      });
    }, () => undefined);
    return () => {
      active = false;
    };
  }, [legacyKey, asset, url, store, dispatch]);
  return null;
}
