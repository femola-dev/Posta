// The logo: one uploaded file (Brand > Logo file) with an independent, freely
// editable frame on each slide. Brand shows whether it is on the selected
// slide; selecting the logo puts its position, size and tint in Selection.

import { useEffect, useRef } from "react";

import { useToolcraftDispatch, useToolcraftMediaPresentationUrls, useToolcraftSelector, type ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import { Switch } from "@/toolcraft/ui";

import { loadImage } from "../posta/media-resources";
import { findUploadedAsset, postaTargets, updateDeckSlide } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeDeck, writeSelection, writeSlideLayout } from "./layout-commands";
import styles from "./PanelControls.module.css";

/**
 * Always mounted (EditorHosts.tsx): a newly uploaded logo starts centered on
 * the selected slide, shown and selected. A replacement keeps the existing
 * frame. Runs whether the upload came from Brand, Insert or a canvas drop.
 */
export function LogoPlacementHost() {
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  const mediaAssets = useToolcraftSelector((s) => s.mediaAssets);
  const urls = useToolcraftMediaPresentationUrls(mediaAssets);
  const asset = findUploadedAsset(mediaAssets, postaTargets.logo);
  const url = asset ? urls.get(asset.id) : undefined;
  // The logo present when the workspace opened is not a fresh upload.
  const previousAsset = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (previousAsset.current === undefined && (!asset || url)) {
      previousAsset.current = asset?.id ?? null;
      return;
    }
    if (!asset) { previousAsset.current = null; return; }
    if (!url || previousAsset.current === asset.id) return;
    previousAsset.current = asset.id;
    let active = true;
    loadImage(url).then((image) => {
      if (!active) return;
      const current = store.getState();
      const { slide, deck, layout, layoutValue } = readEditorContext(current);
      if (!slide) return;
      const width = current.canvas.size.width * 0.18;
      const height = width * image.naturalHeight / image.naturalWidth;
      const logoFrame = layout.logoFrame ?? {
        x: (current.canvas.size.width - width) / 2,
        y: (current.canvas.size.height - height) / 2, width, height,
      };
      writeSlideLayout(dispatch, layoutValue, slide.id, { ...layout, logoFrame }, { label: "Place logo" });
      if (!slide.settings.logo) writeDeck(dispatch, updateDeckSlide(deck, slide.id, { logo: true }), { label: "Show logo" });
      writeSelection(dispatch, { element: "logo", slideId: slide.id });
    }, () => undefined);
    return () => { active = false; };
  }, [url, asset?.id, store, dispatch]);
  return null;
}

/** Brand > Logo: the heading above the logo file, and whether it is on the selected slide. */
export function LogoControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const asset = findUploadedAsset(state.mediaAssets, postaTargets.logo);
  const { slide, deck } = readEditorContext(state);
  return <div className={styles.stack} data-posta-logo-controls="">
    <span className={styles.label}>Logo</span>
    {asset && slide ? <Switch checked={slide.settings.logo} name="Logo on this slide" onCheckedChange={(logo) => {
      writeDeck(dispatch, updateDeckSlide(deck, slide.id, { logo }), { label: logo ? "Show logo" : "Hide logo on slide" });
      writeSelection(dispatch, logo ? { element: "logo", slideId: slide.id } : { element: "slide", slideId: slide.id });
    }} /> : null}
  </div>;
}
