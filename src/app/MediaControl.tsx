// Media: the photo or video on the selected slide. Choose Image or Video,
// upload it, then set how it sits in the frame.

import { Trash2, Upload } from "lucide-react";
import { useRef } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import type { ToolcraftControlSchema } from "@/toolcraft/runtime/schema/types";
import { Button, Segmented, Slider } from "@/toolcraft/ui";

import { openClip } from "../posta/clip-decoder";
import { instagramConstraints } from "../posta/constraints";
import { getPresentationUrl } from "../posta/media-resources";
import { postaTargets, readDeck, updateDeckSlide, type MediaAsset, type MediaFit, type MediaKind } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeDeck, writeSelection } from "./layout-commands";
import styles from "./PanelControls.module.css";

const accept: Readonly<Record<MediaKind, string>> = {
  image: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
  video: ".mp4,.m4v,.mov,video/mp4,video/quicktime",
};

// The importer's upload slot for slide media. `multiple` keeps every slide's
// file: a single-file slot would replace the previous slide's upload.
const mediaUploadControl = {
  accept: `${accept.image},${accept.video}`,
  applicability: { mode: "always" },
  assetKind: "file",
  defaultValue: [],
  label: "Slide media",
  multiple: true,
  target: postaTargets.media,
  type: "fileDrop",
} as const satisfies ToolcraftControlSchema;

export function MediaControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const coordinator = useToolcraftSourceAssetCoordinator();
  const fileInput = useRef<HTMLInputElement | null>(null);
  // The latest values, for writes that land after an upload finishes.
  const latestState = useRef(state);
  latestState.current = state;
  const { deck, slide, slides } = readEditorContext(state);
  if (!slide) return <p className={styles.hint}>Add a slide first.</p>;

  const settings = slide.settings;
  const kind: MediaKind = settings.mediaKind;
  const update = (patch: Parameters<typeof updateDeckSlide>[2], label: string, historyGroup?: string) =>
    writeDeck(dispatch, updateDeckSlide(deck, slide.id, patch), { historyGroup, label });

  // Deletes the slide's file unless another slide still shows it.
  const releaseAsset = (assetId: string | undefined) => {
    if (!assetId) return;
    const stillUsed = slides.some((item) => item.id !== slide.id && item.settings.media?.assetId === assetId);
    if (!stillUsed) dispatch({ mediaId: assetId, type: "media.delete" });
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const slideId = slide.id;
    const previous = settings.media?.assetId;
    const outcome = await coordinator.importBatch({ files: [file], origin: "panel", target: postaTargets.media }, mediaUploadControl);
    if (outcome.kind !== "committed" || outcome.assetIds.length === 0) return;
    // Read the deck again: other edits may have landed while the file imported.
    const latest = latestState.current;
    const current = readDeck(latest.values, latest.mediaAssets as readonly MediaAsset[]);
    const mediaKind: MediaKind = file.type.startsWith("video/") || /\.(mp4|m4v|mov)$/iu.test(file.name) ? "video" : "image";
    writeDeck(dispatch, updateDeckSlide(current, slideId, { media: { assetId: outcome.assetIds[0]! }, mediaKind }), { label: "Add media" });
    writeSelection(dispatch, { element: "media", slideId });
    if (previous && previous !== outcome.assetIds[0]) releaseAsset(previous);
  };

  const matchClipLength = async () => {
    const url = slide.asset ? getPresentationUrl(slide.asset.id) : null;
    if (!url) return;
    const clip = await openClip(url, "export");
    const remaining = Math.max(0.5, clip.info.durationSeconds - settings.clipStart);
    dispatch({ durationSeconds: Math.min(remaining, instagramConstraints.carousel.maxVideoSlideSeconds), type: "timeline.setDuration" });
  };

  const fileName = slide.asset?.fileName;
  const isVideo = slide.kind === "video";

  return (
    <div className={styles.stack} data-posta-media={slide.index + 1}>
      <p className={styles.selected}>Slide {slide.index + 1}</p>
      <Segmented
        name="Type"
        onValueChange={(value) => update({ mediaKind: value as MediaKind }, "Change media type")}
        options={[
          { label: "Image", value: "image" },
          { label: "Video", value: "video" },
        ]}
        value={kind}
      />
      {fileName ? (
        <div className={styles.fileRow}>
          <span className={`${styles.selected} ${styles.grow}`} title={fileName}>
            {fileName}
          </span>
          <Button
            aria-label="Remove media"
            onClick={() => {
              const assetId = settings.media?.assetId;
              update({ media: null }, "Remove media");
              writeSelection(dispatch, { element: "slide", slideId: slide.id });
              releaseAsset(assetId);
            }}
            size="icon"
            type="button"
            variant="ghost"
          >
            <Trash2 />
          </Button>
        </div>
      ) : null}
      <Button onClick={() => fileInput.current?.click()} type="button" variant="outline">
        <Upload /> {fileName ? `Replace with ${kind === "video" ? "a video" : "an image"}` : `Upload ${kind === "video" ? "video" : "image"}`}
      </Button>
      <input
        accept={accept[kind]}
        aria-label={`Upload ${kind} for slide ${slide.index + 1}`}
        className={styles.hiddenInput}
        data-posta-media-input=""
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = "";
        }}
        ref={fileInput}
        type="file"
      />

      {slide.asset ? (
        <>
          <Segmented
            name="Fit"
            onValueChange={(value) => update({ fit: value as MediaFit }, "Change fit")}
            options={[
              { label: "Fill", value: "fill" },
              { label: "Fit", value: "fit" },
            ]}
            value={settings.fit}
          />
          <Slider
            max={300}
            min={100}
            name="Zoom"
            onValueChange={(zoom, meta) => update({ zoom }, "Zoom media", gestureGroup(meta, `posta-zoom-${slide.id}`))}
            step={1}
            unit="%"
            value={settings.zoom}
          />
          <Slider
            max={100}
            min={0}
            name="Shade"
            onValueChange={(shade, meta) => update({ shade }, "Change shade", gestureGroup(meta, `posta-shade-${slide.id}`))}
            step={1}
            unit="%"
            value={settings.shade}
          />
          {isVideo ? (
            <>
              <Slider
                max={120}
                min={0}
                name="Clip start"
                onValueChange={(clipStart, meta) =>
                  update({ clipStart }, "Change clip start", gestureGroup(meta, `posta-clip-${slide.id}`))
                }
                step={0.1}
                unit="s"
                value={settings.clipStart}
              />
              <Button onClick={() => void matchClipLength()} type="button" variant="secondary">
                Match timeline to clip length
              </Button>
            </>
          ) : null}
        </>
      ) : (
        <p className={styles.hint}>Without media the slide shows its background color.</p>
      )}
    </div>
  );
}
