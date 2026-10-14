// Media inspector: shown in Selection when a media frame (or a v2.1-style
// slide photo/video) is selected. Upload and the media library live in
// MediaLibrary.tsx; Insert > Media adds new frames.

import { Images, RefreshCw } from "lucide-react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, Segmented, Slider } from "@/toolcraft/ui";

import { openClip } from "../posta/clip-decoder";
import { getPresentationUrl } from "../posta/media-resources";
import type { MediaItem } from "../posta/media-frame";
import { getMediaKind, updateDeckSlide } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeDeck, writeSlideLayout } from "./layout-commands";
import { chooseMediaFile, setMediaError, setMediaLibraryOpen, slideMediaAssets, useMediaLibraryState } from "./MediaLibrary";
import styles from "./PanelControls.module.css";

export function MediaControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { busy, error } = useMediaLibraryState();
  const { deck, slide, layout, layoutValue, selection } = readEditorContext(state);
  if (!slide || selection?.element !== "media") return null;
  const selected = selection.id ? layout.mediaFrames?.find((item) => item.id === selection.id) : null;
  const assets = slideMediaAssets(state.mediaAssets);
  const selectedAsset = selected ? assets.find((asset) => asset.id === selected.assetId) : slide.asset;
  if (!selectedAsset) return null;
  const updateItem = (patch: Partial<MediaItem>, label: string, historyGroup?: string) => {
    if (!selected) return;
    writeSlideLayout(dispatch, layoutValue, slide.id, { ...layout, mediaFrames: layout.mediaFrames?.map((item) => item.id === selected.id ? { ...item, ...patch } : item) }, { label, historyGroup });
  };
  const fit = selected?.fit ?? slide.settings.fit;
  const zoom = selected?.zoom ?? slide.settings.zoom;
  const clipStart = selected?.clipStart ?? slide.settings.clipStart;
  const updateLegacy = (patch: Parameters<typeof updateDeckSlide>[2], label: string, historyGroup?: string) => writeDeck(dispatch, updateDeckSlide(deck, slide.id, patch), { label, historyGroup });

  return <div className={`${styles.stack} ${styles.group}`} data-posta-media={slide.index + 1}>
    <span className={styles.groupTitle}>{getMediaKind(selectedAsset) === "video" ? "Video" : "Image"}</span>
    <div className={styles.fileRow}>
      <span className={`${styles.selected} ${styles.grow}`} title={selectedAsset.fileName}>{selectedAsset.fileName}</span>
      <Button disabled={busy} onClick={() => chooseMediaFile(selectedAsset.id)} size="sm" variant="outline"><RefreshCw /> Replace</Button>
    </div>
    {error && <p role="alert" className={styles.hint}>{error}</p>}
    <Segmented name="Fit" options={[{ label: "Fill", value: "fill" }, { label: "Fit", value: "fit" }]} value={fit}
      onValueChange={(value) => selected ? updateItem({ fit: value as "fill" | "fit" }, "Change fit") : updateLegacy({ fit: value as "fill" | "fit" }, "Change fit")} />
    <Slider name="Zoom" min={100} max={300} step={1} unit="%" value={zoom}
      onValueChange={(value, meta) => selected ? updateItem({ zoom: value }, "Zoom media", gestureGroup(meta, `zoom-${selected.id}`)) : updateLegacy({ zoom: value }, "Zoom media")} />
    {!selected && slide.asset && <Slider name="Shade" min={0} max={100} step={1} unit="%" value={slide.settings.shade}
      onValueChange={(shade, meta) => updateLegacy({ shade }, "Change shade", gestureGroup(meta, `shade-${slide.id}`))} />}
    {getMediaKind(selectedAsset) === "video" && <>
      <Slider name="Clip start" min={0} max={120} step={0.1} unit="s" value={clipStart}
        onValueChange={(value, meta) => selected ? updateItem({ clipStart: value }, "Trim clip", gestureGroup(meta, `clip-${selected.id}`)) : updateLegacy({ clipStart: value }, "Trim clip")} />
      <Button variant="secondary" onClick={() => { void (async () => {
        try {
          const url = getPresentationUrl(selectedAsset.id); if (!url) return;
          const clip = await openClip(url, "export");
          dispatch({ type: "timeline.setDuration", durationSeconds: Math.min(60, Math.max(0.5, clip.info.durationSeconds - clipStart)) });
        } catch (err) { setMediaError(err instanceof Error ? err.message : "Could not read the clip."); }
      })(); }}>Match timeline to clip length</Button>
    </>}
    <Button onClick={() => setMediaLibraryOpen(true)} variant="ghost"><Images /> Uploaded media ({assets.length})</Button>
  </div>;
}
