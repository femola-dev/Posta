// Logos are placed elements (layout.logos): any number of brand logo files
// (Insert > Brand), dragged or clicked onto a slide, each freely positioned
// with its proportions kept. Before 1.3 there was one logo file, switched on
// per slide (DeckSlide.logo) at one frame per slide. This host converts those
// slides to placed logos once (deck-migrations.ts), so old workspaces keep
// their logos.

import { useEffect } from "react";

import { useToolcraftDispatch, useToolcraftMediaPresentationUrls, useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";

import { upgradeSlideLogos } from "../posta/deck-migrations";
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
    const finish = (logo: Parameters<typeof upgradeSlideLogos>[2]) => {
      const state = store.getState();
      const upgrade = upgradeSlideLogos(state.values, state.mediaAssets as readonly MediaAsset[], logo);
      if (!upgrade) return;
      // Not an edit of the user's: no undo step.
      if (upgrade.layoutValue !== state.values[postaTargets.layout]) {
        dispatch({ history: "skip", target: postaTargets.layout, type: "controls.setValue", value: upgrade.layoutValue });
      }
      dispatch({ history: "skip", target: postaTargets.deck, type: "controls.setValue", value: upgrade.deck });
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
      const { height, width } = state.canvas.size;
      const frame = getLogoPlacement(width, height, { height: image.naturalHeight, width: image.naturalWidth }, readBrand(state.values));
      finish({ assetId: asset.id, frame });
    }, () => undefined);
    return () => {
      active = false;
    };
  }, [legacyKey, asset, url, store, dispatch]);
  return null;
}
