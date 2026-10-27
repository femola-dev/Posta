// Media inspector: shown in Selection when media frames (one, or several in a
// shift-click selection) or a 0.1.1.0-style slide photo/video are selected. Upload and the media library live in
// MediaLibrary.tsx; Insert > Media adds new frames.

import { Images, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, RangeSlider, Segmented, Slider } from "@/toolcraft/ui";

import { readClipError, withExportClip } from "../posta/clip-decoder";
import { getPresentationUrl } from "../posta/media-resources";
import type { MediaItem } from "../posta/media-frame";
import { selectionRefs } from "../posta/elements";
import { getMediaKind, updateDeckSlide } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeDeck, writeSlideLayout } from "./layout-commands";
import { chooseMediaFile, setMediaError, setMediaLibraryOpen, slideMediaAssets, useMediaLibraryState } from "./MediaLibrary";
import styles from "./PanelControls.module.css";

/** A video's length in seconds, once its decoder has opened (null until then). */
function useClipDuration(url: string | undefined): number | null {
  const [duration, setDuration] = useState<{ seconds: number; url: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    withExportClip(url, "duration", async (clip) => clip.info.durationSeconds).then((seconds) => { if (live) setDuration({ seconds, url }); }, () => undefined);
    return () => { live = false; };
  }, [url]);
  return duration && duration.url === url ? duration.seconds : null;
}

export function MediaControl(props: ToolcraftCustomControlRendererProps) {
  const { state } = props;
  const { selection, layout } = readEditorContext(state);
  const frameIds = selectionRefs(selection).filter((ref) => ref.element === "media").map((ref) => ref.id);
  const first = (layout.mediaFrames ?? []).find((item) => frameIds.includes(item.id));
  const assetId = first?.assetId ?? readEditorContext(state).slide?.asset?.id;
  const asset = slideMediaAssets(state.mediaAssets).find((entry) => entry.id === assetId);
  // Hooks run before MediaControlBody's early returns. Only a video has a
  // length: opening an image with the video decoder fails, and that failure
  // would read as "This video can't play".
  const duration = useClipDuration(asset && getMediaKind(asset) === "video" ? getPresentationUrl(asset.id) ?? undefined : undefined);
  return <MediaControlBody {...props} clipDuration={duration} />;
}

function MediaControlBody({ clipDuration, dispatch, state }: ToolcraftCustomControlRendererProps & { clipDuration: number | null }) {
  const { busy, error } = useMediaLibraryState();
  const { deck, slide, layout, layoutValue, selection } = readEditorContext(state);
  // Selected media frames: one, or every frame in a shift-click selection.
  const frameIds = selectionRefs(selection).filter((ref) => ref.element === "media").map((ref) => ref.id);
  const frames = (layout.mediaFrames ?? []).filter((item) => frameIds.includes(item.id));
  const backgroundMedia = selection?.element === "media" && !selection.id;
  if (!slide || (frames.length === 0 && !backgroundMedia)) return null;
  const selected = frames[0] ?? null;
  const assets = slideMediaAssets(state.mediaAssets);
  const selectedAsset = selected ? assets.find((asset) => asset.id === selected.assetId) : slide.asset;
  if (!selectedAsset) return null;
  const several = frames.length > 1;
  const updateItem = (patch: Partial<MediaItem>, label: string, historyGroup?: string) => {
    if (frames.length === 0) return;
    writeSlideLayout(dispatch, layoutValue, slide.id, { ...layout, mediaFrames: layout.mediaFrames?.map((item) => frameIds.includes(item.id) ? { ...item, ...patch } : item) }, { label, historyGroup });
  };
  const hasVideo = frames.some((item) => { const asset = assets.find((entry) => entry.id === item.assetId); return asset ? getMediaKind(asset) === "video" : false; })
    || (!selected && getMediaKind(selectedAsset) === "video");
  const fit = selected?.fit ?? slide.settings.fit;
  const zoom = selected?.zoom ?? slide.settings.zoom;
  const clipStart = selected?.clipStart ?? slide.settings.clipStart;
  // The clip range can't run past the file's end (120 s until its length is known).
  const clipLength = clipDuration ?? Math.max(120, clipStart);
  const clipEnd = Math.min(clipLength, selected ? (selected.clipEnd ?? clipLength) : (slide.settings.clipEnd ?? clipLength));
  const updateLegacy = (patch: Parameters<typeof updateDeckSlide>[2], label: string, historyGroup?: string) => writeDeck(dispatch, updateDeckSlide(deck, slide.id, patch), { label, historyGroup });

  return <div className={`${styles.stack} ${styles.group}`} data-posta-media={slide.index + 1}>
    <span className={styles.groupTitle}>{several ? `Media · ${frames.length} frames` : getMediaKind(selectedAsset) === "video" ? "Video" : "Image"}</span>
    {several ? null : <div className={styles.fileRow}>
      <span className={`${styles.selected} ${styles.grow}`} title={selectedAsset.fileName}>{selectedAsset.fileName}</span>
      <Button disabled={busy} onClick={() => chooseMediaFile(selectedAsset.id)} size="sm" variant="outline"><RefreshCw /> Replace</Button>
    </div>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {getMediaKind(selectedAsset) === "video" && readClipError(getPresentationUrl(selectedAsset.id)) ? (
      <p role="alert" className={styles.error}>This video can't play: {readClipError(getPresentationUrl(selectedAsset.id))}</p>
    ) : null}
    <Segmented name="Fit" options={[{ label: "Fill", value: "fill" }, { label: "Fit", value: "fit" }]} value={fit}
      onValueChange={(value) => selected ? updateItem({ fit: value as "fill" | "fit" }, "Change fit") : updateLegacy({ fit: value as "fill" | "fit" }, "Change fit")} />
    <Slider name="Zoom" min={100} max={300} step={1} unit="%" value={zoom}
      onValueChange={(value, meta) => selected ? updateItem({ zoom: value }, "Zoom media", gestureGroup(meta, `zoom-${frameIds.join(",")}`)) : updateLegacy({ zoom: value }, "Zoom media")} />
    {!selected && slide.asset && <Slider name="Shade" min={0} max={100} step={1} unit="%" value={slide.settings.shade}
      onValueChange={(shade, meta) => updateLegacy({ shade }, "Change shade", gestureGroup(meta, `shade-${slide.id}`))} />}
    {hasVideo && <>
      <RangeSlider name="Clip start – end" min={0} max={Math.round(clipLength * 10) / 10} step={0.1} unit="s" value={[clipStart, clipEnd]}
        onValueChange={(value, meta) => {
          const start = Math.max(0, Math.min(value[0] ?? 0, clipLength));
          const rawEnd = Math.min(clipLength, value[1] ?? clipLength);
          // An end at the file's end is stored as no end, so a longer replacement plays on.
          const patch = { clipStart: start, clipEnd: rawEnd >= clipLength - 0.05 || rawEnd <= start ? undefined : rawEnd };
          if (selected) updateItem(patch, "Trim clip", gestureGroup(meta, `clip-${frameIds.join(",")}`));
          else updateLegacy(patch, "Trim clip", gestureGroup(meta, `clip-${slide.id}`));
        }} />
      {several ? null : <Button variant="secondary" onClick={() => { void (async () => {
        try {
          const url = getPresentationUrl(selectedAsset.id); if (!url) return;
          const duration = await withExportClip(url, "duration", async (clip) => clip.info.durationSeconds);
          const end = (selected ? selected.clipEnd : slide.settings.clipEnd) ?? duration;
          dispatch({ type: "timeline.setDuration", durationSeconds: Math.min(60, Math.max(0.5, end - clipStart)) });
        } catch (err) { setMediaError(err instanceof Error ? err.message : "Could not read the clip."); }
      })(); }}>Match timeline to clip length</Button>}
    </>}
    <Button onClick={() => setMediaLibraryOpen(true)} variant="ghost"><Images /> Uploaded media ({assets.length})</Button>
  </div>;
}
