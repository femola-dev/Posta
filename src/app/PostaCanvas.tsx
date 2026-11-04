import { memo, type RefObject, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import type { ToolcraftCommand } from "@/toolcraft/runtime/state/types";

import { getToolcraftTimelinePlaybackTime } from "@/toolcraft/runtime";

import {
  useToolcraftDispatch,
  useToolcraftMediaPresentationUrls,
  useToolcraftPipeline,
  useToolcraftProductSceneFrame,
  useToolcraftSelector,
} from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";

import { closeClipsExcept, openPreviewClip, releasePreviewClip, type ClipDecoder } from "../posta/clip-decoder";
import { setEditingTextId } from "../posta/editor-ui";
import { syncUploadedFonts } from "../posta/font-library";
import { useEditingTextId, useFontCatalog } from "./editor-hooks";
import { ensureInstalledFace, loadInstalledFontsIfPermitted, useInstalledFonts } from "../posta/installed-fonts";
import { readSelection, readSelectionOnSlide, readSlideLayout, selectedSlideIds } from "../posta/layout";
import {
  frameDrawable,
  getLoadedImage,
  imageDrawable,
  loadImage,
  publishPresentationUrls,
} from "../posta/media-resources";
import { getMediaPlacement, renderSlide, type DrawableSource } from "../posta/render-slide";
import { vectorImageUrl } from "../posta/vector-image";
import {
  findUploadedAsset,
  postaTargets,
  readBrand,
  readDeck,
  resolveSlides,
  slideStride,
  getMediaKind,
  type BrandSettings,
  type PostaMediaAsset,
  type Slide,
  type SlideFormat,
} from "../posta/slide-model";
import { clipTime, type MediaItem } from "../posta/media-frame";
import { requestSlideDelete } from "./slide-delete";
import styles from "./PostaCanvas.module.css";
import { postaPipeline } from "./posta-pipeline";
import { placeLogo } from "./logo-placement";
import { writeSelection } from "./layout-commands";
import { SlideEditor } from "./SlideEditor";
import { SlideLabel } from "./SlideLabel";
import { missingFamilies } from "./missing-fonts";

const previewTargets = [...Object.values(postaTargets), "canvas.workspaceBackground"] as const;

function sameTargets(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): boolean {
  return previewTargets.every((target) => a[target] === b[target]);
}

// Decodes the frame for the current timeline time, dropping intermediate
// requests while one is in flight so playback never builds a backlog.
function usePreviewVideoFrame(
  url: string | undefined,
  // Which placement this is: each has its own decoder (clip-decoder.ts).
  consumer: string,
  timeSeconds: number,
  onFrame: () => void,
): RefObject<DrawableSource | null> {
  const frameRef = useRef<DrawableSource | null>(null);
  const clipRef = useRef<ClipDecoder | null>(null);
  const requestRef = useRef({ inFlight: false, latest: 0 });

  useEffect(() => {
    frameRef.current = null;
    clipRef.current = null;
    if (!url) return;
    let active = true;
    openPreviewClip(url, consumer).then(
      (clip) => {
        if (!active) return;
        clipRef.current = clip;
        pump();
      },
      () => undefined,
    );
    function pump() {
      const clip = clipRef.current;
      const request = requestRef.current;
      if (!clip || request.inFlight || !active) return;
      const time = request.latest;
      request.inFlight = true;
      clip.seek(time).then(
        () => {
          request.inFlight = false;
          const frame = clip.frame;
          if (!active || !frame) return;
          frameRef.current = frameDrawable(frame, clip.info.rotation);
          onFrame();
          if (request.latest !== time) pump();
        },
        () => {
          request.inFlight = false;
        },
      );
    }
    pumpRef.current = pump;
    return () => {
      active = false;
      pumpRef.current = null;
      frameRef.current = null;
      releasePreviewClip(url, consumer);
    };
  }, [url, consumer, onFrame]);

  const pumpRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    requestRef.current.latest = timeSeconds;
    pumpRef.current?.();
  }, [timeSeconds]);

  return frameRef;
}

// Total backing pixels across every slide canvas; many slides share it so a
// 20-slide story deck at full zoom does not exhaust GPU memory.
const backingPixelBudget = 16_000_000;
// Canvases are re-sized this long after zooming stops; until then the browser
// scales the existing pixels.
const zoomSettleMs = 150;

// The same array while its items are the same objects, so a layout edit that
// doesn't change which files are used keeps their object URLs untouched.
function useStableList<Item>(items: readonly Item[]): readonly Item[] {
  const ref = useRef(items);
  if (ref.current.length !== items.length || ref.current.some((item, index) => item !== items[index])) ref.current = items;
  return ref.current;
}

// Keeps the previous object for a slide whose content did not change, so its
// memoized view (and canvas) is left alone when another slide is edited.
function stableSlides(previous: ReadonlyMap<string, Slide>, slides: readonly Slide[]): Slide[] {
  return slides.map((slide) => {
    const old = previous.get(slide.id);
    return old &&
      old.asset === slide.asset &&
      old.index === slide.index &&
      old.background === slide.background &&
      old.kind === slide.kind &&
      JSON.stringify(old.settings) === JSON.stringify(slide.settings)
      ? old
      : slide;
  });
}

export function PostaCanvas() {
  const frame = useToolcraftProductSceneFrame();
  const pipeline = useToolcraftPipeline();
  const dispatch = useToolcraftDispatch();
  const store = useToolcraftStore();
  const mediaAssets = useToolcraftSelector((s) => s.mediaAssets);
  const values = useToolcraftSelector((s) => s.values, sameTargets);
  const size = useToolcraftSelector((s) => s.canvas.size);
  // Looping maps the end of the cycle back to its start, so a video slide's
  // last instant shows the clip start it is about to restart from.
  const currentTime = useToolcraftSelector((s) =>
    getToolcraftTimelinePlaybackTime({
      currentTimeSeconds: s.timeline.currentTimeSeconds,
      durationSeconds: s.timeline.durationSeconds,
      isLooping: s.timeline.isLooping,
    }),
  );
  const zoom = useToolcraftSelector((s) => s.canvas.zoom);
  const assets = mediaAssets as readonly PostaMediaAsset[];
  // Read only the targets each part depends on, so dragging a text box (a
  // layout change) keeps the deck, slides and brand objects, and the slides
  // that did not change skip their redraw.
  const deckValue = values[postaTargets.deck];
  const legacyMediaValue = values[postaTargets.media];
  const layoutValue = values[postaTargets.layout];
  const deck = useMemo(
    () => readDeck({ [postaTargets.deck]: deckValue, [postaTargets.media]: legacyMediaValue }, assets),
    [deckValue, legacyMediaValue, assets],
  );
  // Object URLs only for files in use: slide media, media frames, and every
  // logo and font file. The media library asks for its own thumbnails.
  const usedAssets = useMemo(() => {
    const used = new Set(deck.slides.flatMap((slide) => (slide.media ? [slide.media.assetId] : [])));
    for (const slide of deck.slides) {
      for (const item of readSlideLayout(layoutValue, slide.id).mediaFrames ?? []) used.add(item.assetId);
    }
    return mediaAssets.filter((asset) => asset.sourceTarget !== postaTargets.media || used.has(asset.id));
  }, [mediaAssets, deck, layoutValue]);
  const urls = useToolcraftMediaPresentationUrls(useStableList(usedAssets));
  const editingId = useEditingTextId();
  // Bumped when a logo or installed font finishes loading; slides redraw on it.
  const [resourceVersion, redraw] = useReducer((n: number) => n + 1, 0);
  // The canvases' backing size follows the zoom once it settles.
  const [settledZoom, setSettledZoom] = useState(zoom);
  useEffect(() => {
    if (zoom === settledZoom) return;
    const timer = setTimeout(() => setSettledZoom(zoom), zoomSettleMs);
    return () => clearTimeout(timer);
  }, [zoom, settledZoom]);

  useEffect(() => {
    publishPresentationUrls(urls);
    closeClipsExcept(new Set(urls.values()));
    void syncUploadedFonts(assets);
  }, [urls, assets]);
  useEffect(() => {
    void loadInstalledFontsIfPermitted();
  }, []);

  const slidesById = useRef(new Map<string, Slide>());
  const slides = useMemo(() => {
    const next = stableSlides(slidesById.current, resolveSlides(deck, assets));
    slidesById.current = new Map(next.map((slide) => [slide.id, slide]));
    return next;
  }, [deck, assets]);
  const brandKey = JSON.stringify(readBrand(values));
  const brand = useMemo(() => JSON.parse(brandKey) as BrandSettings, [brandKey]);
  // Fonts or logos finished loading: every slide redraws.
  const fontCatalog = useFontCatalog();
  const installedFonts = useInstalledFonts();
  const resources = useMemo(() => ({ fontCatalog, installedFonts, resourceVersion }), [fontCatalog, installedFonts, resourceVersion]);

  // Installed fonts are registered only when a text box uses them.
  const installedFaces = useMemo(() => {
    const keys = new Set<string>();
    for (const slide of slides) {
      for (const box of readSlideLayout(layoutValue, slide.id).texts) {
        if (box.fontSource === "installed" && box.family && box.text !== "") {
          keys.add(JSON.stringify([box.family, box.fontFace, box.fontWeight, box.fontStyle]));
        }
      }
    }
    return [...keys].sort().join("\n");
  }, [slides, layoutValue]);
  useEffect(() => {
    if (!installedFaces) return;
    for (const key of installedFaces.split("\n")) {
      const [family, face, weight, style] = JSON.parse(key) as [string, string | null, number, "normal" | "italic"];
      void ensureInstalledFace({ face, family, style, weight }).then((ok) => ok && redraw());
    }
  }, [installedFaces, installedFonts.status]);
  const selectionValue = values[postaTargets.selection];
  const selectedSlideId =
    (typeof selectionValue === "object" && selectionValue !== null && "slideId" in selectionValue
      ? String((selectionValue as { slideId: unknown }).slideId)
      : null) ?? slides[0]?.id;
  const selection = readSelection(selectionValue);
  const selectedIds = selectedSlideIds(selection);
  const selectionSlideId = selection?.slideId ?? null;
  // Reads the selection when called, so it stays the same function for the
  // memoized slides.
  const selectSlide = useCallback((id: string, additive: boolean) => {
    const current = selectedSlideIds(readSelection(store.getState().values[postaTargets.selection]));
    const ids = additive ? (current.includes(id) ? current.filter(item => item !== id) : [...current, id]) : [id];
    setEditingTextId(null);
    writeSelection(dispatch, ids.length ? { element: "slide", slideId: ids.includes(id) ? id : ids[0]!, slideIds: ids } : null);
  }, [dispatch, store]);
  const logoAsset = findUploadedAsset(assets, postaTargets.logo);
  const logoUrl = logoAsset ? urls.get(logoAsset.id) : undefined;
  // Every brand logo file, by asset id, for the placed logos.
  const logoUrlsKey = JSON.stringify(assets
    .filter((asset) => asset.sourceTarget === postaTargets.logo && asset.lifecycle !== "unavailable")
    .flatMap((asset) => (urls.get(asset.id) ? [[asset.id, urls.get(asset.id)!]] : [])));
  const logoUrls = useMemo(() => new Map(JSON.parse(logoUrlsKey) as [string, string][]), [logoUrlsKey]);
  useEffect(() => {
    for (const url of [logoUrl, ...logoUrls.values()]) {
      if (url && !getLoadedImage(url)) loadImage(url).then(redraw, () => undefined);
    }
  }, [logoUrl, logoUrls]);

  // A click on empty workspace (outside every slide) deselects what's
  // selected on the slides; the slide being worked on stays the working one.
  // A press that pans or drags is not a click.
  useEffect(() => {
    let down: { x: number; y: number } | null = null;
    const outsideSlides = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      const viewport = target.closest('[data-slot="toolcraft-runtime-canvas"]');
      return !!viewport && !target.closest("[data-posta-slide], [data-posta-rulers], button, input, textarea, select, [role='menu'], [role='dialog'], [contenteditable]");
    };
    const onDown = (event: PointerEvent) => {
      down = event.button === 0 && outsideSlides(event.target) ? { x: event.clientX, y: event.clientY } : null;
    };
    const onUp = (event: PointerEvent) => {
      const start = down;
      down = null;
      if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
      const current = readSelection(store.getState().values[postaTargets.selection]);
      if (!current || (current.element === "slide" && !current.slideIds?.length)) return;
      setEditingTextId(null);
      writeSelection(dispatch, { element: "slide", slideId: current.slideId });
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
    };
  }, [dispatch, store]);

  if (frame.kind !== "ready") return null;
  const dpr = window.devicePixelRatio || 1;
  // One backing pixel per screen pixel; image and video export render at
  // their own resolution.
  const desiredScale = (settledZoom / 100) * dpr;
  const budgetScale = Math.sqrt(backingPixelBudget / Math.max(1, slides.length * size.width * size.height));
  const backingScale = Math.max(0.1, Math.min(desiredScale, budgetScale));
  // Labels are 22 slide px; below 50% zoom they'd be under 11 screen px.
  // Settled zoom and quarter steps, so zooming doesn't redraw every frame.
  const guideLabelScale = Math.ceil(Math.max(1, 11 / (22 * Math.max(1, settledZoom) / 100)) * 4) / 4;

  return (
    <div className={styles.stage} onKeyDown={event => {
      if (editingId || (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))) return;
      // Some browsers go Back on Backspace; on the canvas it only ever deletes.
      if (event.key === "Backspace") event.preventDefault();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
        event.preventDefault(); event.stopPropagation();
        writeSelection(dispatch, { element: "slide", slideId: slides[0]!.id, slideIds: slides.map(item => item.id) });
      }
      if (selectedIds.length && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault(); event.stopPropagation();
        // Asks first when any of them has content (slide-delete.tsx).
        requestSlideDelete(dispatch, store.getState(), selectedIds);
      }
    }}>
      {slides.map((slide) => (
        <SlideView
          wholeSelected={selectedIds.includes(slide.id)}
          onSelectSlide={selectSlide}
          assets={assets}
          urls={urls}
          backingScale={backingScale}
          brand={brand}
          dispatch={dispatch}
          editingId={editingId}
          format={deck.format}
          guides={values[postaTargets.guides] !== false}
          guideLabelScale={guideLabelScale}
          key={slide.id}
          layoutEntry={layoutEntry(layoutValue, slide.id)}
          left={slide.index * slideStride(size.width)}
          logoUrl={logoUrl}
          logoUrls={logoUrls}
          pipeline={pipeline}
          resources={resources}
          selected={slide.id === selectedSlideId}
          selectionValue={slide.id === selectionSlideId ? selectionValue : null}
          size={size}
          slide={slide}
          // Only the selected slide plays; the others hold their first frame.
          timeSeconds={slide.id === selectedSlideId ? currentTime : 0}
          url={slide.asset ? urls.get(slide.asset.id) : undefined}
          zoom={zoom}
          slideCount={slides.length}
        />
      ))}
    </div>
  );
}

// One slide's entry in the layout map; withSlideLayout keeps the other
// slides' entries, so an unchanged slide sees the same object.
function layoutEntry(layoutValue: unknown, slideId: string): unknown {
  return typeof layoutValue === "object" && layoutValue !== null ? (layoutValue as Record<string, unknown>)[slideId] : undefined;
}

type SlideViewProps = Readonly<{
  wholeSelected: boolean;
  onSelectSlide: (id: string, additive: boolean) => void;
  assets: readonly PostaMediaAsset[];
  urls: ReadonlyMap<string, string>;
  backingScale: number;
  brand: BrandSettings;
  dispatch: React.Dispatch<ToolcraftCommand>;
  editingId: string | null;
  format: SlideFormat;
  guides: boolean;
  // Guide labels grow when zoomed out (about 11 screen px at least).
  guideLabelScale: number;
  layoutEntry: unknown;
  left: number;
  logoUrl: string | undefined;
  logoUrls: ReadonlyMap<string, string>;
  pipeline: ReturnType<typeof useToolcraftPipeline>;
  // Changes when fonts or logos finish loading.
  resources: object;
  selected: boolean;
  selectionValue: unknown;
  size: Readonly<{ height: number; width: number }>;
  slide: Slide;
  timeSeconds: number;
  url: string | undefined;
  zoom: number;
  slideCount: number;
}>;

/**
 * One slide on the canvas: its own canvas plus the editor overlay. Memoized:
 * it re-renders only when its own props change (its layout entry, the
 * selection on it, the playhead when it is the selected slide), and redraws
 * only when something it draws changes.
 */
const SlideView = memo(function SlideView(props: SlideViewProps) {
  const { backingScale, brand, dispatch, format, guideLabelScale, guides, layoutEntry, logoUrl, logoUrls, pipeline, resources, size, slide, url } = props;
  const store = useToolcraftStore();
  // Bumped when a decoded image, video frame, media frame or vector arrives.
  const [mediaVersion, redraw] = useReducer((n: number) => n + 1, 0);
  const framedSources = useRef(new Map<string, DrawableSource>());
  const vectorSources = useRef(new Map<string, { url: string; source: DrawableSource }>());
  const onSource = useCallback((id: string, source: DrawableSource | null) => {
    if (source) framedSources.current.set(id, source);
    else framedSources.current.delete(id);
    redraw();
  }, []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRef = useRef<{ height: number; width: number } | null>(null);
  const layout = useMemo(() => readSlideLayout({ [slide.id]: layoutEntry }, slide.id), [layoutEntry, slide.id]);
  // Text in a font this browser can't draw gets a badge on the label and the box.
  const fontCatalog = useFontCatalog();
  const installedFonts = useInstalledFonts();
  const missingFonts = useMemo(() => missingFamilies(layout.texts, fontCatalog, installedFonts), [layout.texts, fontCatalog, installedFonts]);
  const selection = useMemo(() => readSelectionOnSlide(props.selectionValue, slide.id, layout), [props.selectionValue, slide.id, layout]);
  const imageUrl = slide.kind === "image" ? url : undefined;
  const videoUrl = slide.kind === "video" ? url : undefined;
  // Each decoded frame bumps mediaVersion; the playhead alone never redraws.
  // Only the selected slide gets a playhead (timeSeconds is 0 elsewhere).
  const videoFrame = usePreviewVideoFrame(videoUrl, `slide:${slide.id}`, clipTime(slide.settings.clipStart, slide.settings.clipEnd, props.timeSeconds), redraw);

  useEffect(() => {
    if (imageUrl && !getLoadedImage(imageUrl)) loadImage(imageUrl).then(redraw, () => undefined);
  }, [imageUrl]);

  useEffect(() => {
    const vectors = layout.vectors ?? [];
    const ids = new Set(vectors.map((vector) => vector.id));
    for (const id of vectorSources.current.keys()) if (!ids.has(id)) vectorSources.current.delete(id);
    for (const vector of vectors) {
      const url = vectorImageUrl(vector);
      if (!url || vectorSources.current.get(vector.id)?.url === url) continue;
      loadImage(url).then((image) => {
        if (!ids.has(vector.id)) return;
        const source = imageDrawable(image);
        if (!source) return;
        vectorSources.current.set(vector.id, { url, source });
        redraw();
      }, () => undefined);
    }
  }, [layout.vectors]);

  const backingWidth = Math.max(1, Math.round(size.width * backingScale));
  const backingHeight = Math.max(1, Math.round(size.height * backingScale));
  const hiddenTextId = props.editingId && layout.texts.some((box) => box.id === props.editingId) ? props.editingId : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      if (canvas.width !== backingWidth) canvas.width = backingWidth;
      if (canvas.height !== backingHeight) canvas.height = backingHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(backingWidth / size.width, 0, 0, backingHeight / size.height, 0, 0);
      let media: DrawableSource | null = null;
      if (imageUrl) {
        const image = getLoadedImage(imageUrl);
        media = image ? imageDrawable(image) : null;
      } else if (videoUrl) {
        // A frame closed by a newer decode reports zero size; skip it.
        const drawable = videoFrame.current;
        const decoded = drawable?.source as VideoFrame | undefined;
        media = drawable && decoded && decoded.displayWidth > 0 ? drawable : null;
      }
      // The pre-1.3 slide logo, until LogoMigrationHost converts it.
      const logoImage = slide.settings.logo && logoUrl ? getLoadedImage(logoUrl) : null;
      const logos = new Map<string, DrawableSource>();
      for (const [assetId, url] of logoUrls) {
        const image = getLoadedImage(url);
        const source = image ? imageDrawable(image) : null;
        if (source) logos.set(assetId, source);
      }
      mediaRef.current = media ? getMediaPlacement(size, media, slide.settings.fit, layout.media, slide.settings.zoom) : null;
      renderSlide(
        ctx,
        { height: size.height, width: size.width, x: 0, y: 0 },
        {
          brand,
          guides: guides ? format : null,
          guideLabelScale,
          hiddenTextId,
          framedMedia: (layout.mediaFrames ?? []).flatMap((item) => {
            const source = framedSources.current.get(item.id);
            return source ? [{ item, source }] : [];
          }),
          vectorSources: new Map([...vectorSources.current].map(([id, item]) => [id, item.source])),
          layout,
          logo: logoImage ? imageDrawable(logoImage) : null,
          logos,
          media,
          slide,
        },
      );
    };
    if (pipeline) {
      void pipeline.runPass(postaPipeline.getPass("preview"), undefined, draw).catch(() => undefined);
    } else {
      draw();
    }
  }, [backingHeight, backingWidth, brand, format, guideLabelScale, guides, hiddenTextId, imageUrl, layout, logoUrl, logoUrls, mediaVersion, pipeline, resources, size, slide, videoFrame, videoUrl]);

  const slideId = slide.id;
  const onSelectSlide = props.onSelectSlide;
  const selectThisSlide = useCallback((additive: boolean) => onSelectSlide(slideId, additive), [onSelectSlide, slideId]);
  const onDropLogo = useCallback(
    (assetId: string, point: Readonly<{ x: number; y: number }>) => void placeLogo(dispatch, store.getState, assetId, slideId, point),
    [dispatch, store, slideId],
  );
  // Read when a write happens, so the editor needn't re-render when another slide changes.
  const getLayoutValue = useCallback(() => store.getState().values[postaTargets.layout], [store]);
  // Set by the last draw, which runs after render; read when the photo is dragged.
  const getMediaSize = useCallback(() => mediaRef.current, []);

  return (
    <div
      className={styles.slide}
      data-posta-slide={slide.index + 1}
      data-selected={props.selected ? "" : undefined}
      style={{ height: size.height, left: props.left, width: size.width, ["--posta-ui" as string]: 100 / Math.max(1, props.zoom) }}
    >
      {(layout.mediaFrames ?? []).map((item) => {
        const asset = props.assets.find((asset) => asset.id === item.assetId);
        return <FrameSource key={`${item.id}:${item.assetId}`} item={item} url={props.urls.get(item.assetId)}
          kind={asset ? getMediaKind(asset) : "image"} time={props.timeSeconds} onSource={onSource} />;
      })}
      {/* A first step on an empty working slide. HTML over the canvas, so it
          never reaches renderSlide (preview = export). */}
      {props.selected && slideIsBlank(slide, layout) && <p className={styles.emptyHint} data-posta-empty-hint="">Add text or media to start</p>}
      <SlideLabel count={props.slideCount} index={slide.index} missingFonts={missingFonts}
        onSelect={(additive) => props.onSelectSlide(slide.id, additive)} pressed={props.wholeSelected}
        slideId={slide.id} stride={slideStride(size.width) / size.width} />
      <canvas
        aria-label={`Slide ${slide.index + 1}`}
        className={styles.canvas}
        data-posta-canvas={slide.index === 0 ? "" : undefined}
        data-posta-slide-canvas=""
        data-toolcraft-product-output=""
        ref={canvasRef}
      />
      <SlideEditor
        wholeSelected={props.wholeSelected}
        onSelectSlide={selectThisSlide}
        colors={brand.colors}
        dispatch={dispatch}
        editingId={props.editingId}
        frame={size}
        getLayoutValue={getLayoutValue}
        getMediaSize={getMediaSize}
        hasMedia={slide.asset !== null}
        layout={layout}
        onDropLogo={onDropLogo}
        selected={props.selected}
        selection={selection}
        slideId={slide.id}
        zoom={props.zoom}
        missingFonts={missingFonts}
      />
    </div>
  );
});

/** Nothing placed yet: no media, background, text box, shape, frame or logo. */
function slideIsBlank(slide: Slide, layout: ReturnType<typeof readSlideLayout>): boolean {
  return !slide.asset && slide.settings.background === null && !layout.texts.length
    && !layout.vectors?.length && !layout.mediaFrames?.length && !layout.logos?.length;
}

/** Decode each media object independently, then feed the shared slide renderer. */
function FrameSource({ item, url, kind, time, onSource }: {
  item: MediaItem; url: string | undefined; kind: "image" | "video"; time: number;
  onSource: (id: string, source: DrawableSource | null) => void;
}) {
  const [tick, redraw] = useReducer((n: number) => n + 1, 0);
  const video = usePreviewVideoFrame(kind === "video" ? url : undefined, `frame:${item.id}`, clipTime(item.clipStart, item.clipEnd, time), redraw);
  useEffect(() => {
    if (kind !== "image" || !url) return;
    let active = true;
    loadImage(url).then((image) => { if (active) onSource(item.id, imageDrawable(image)); }, () => undefined);
    return () => { active = false; onSource(item.id, null); };
  }, [url, kind, item.id, onSource]);
  useEffect(() => {
    if (kind === "video") onSource(item.id, video.current);
  }, [tick, kind, item.id, video, onSource]);
  useEffect(() => () => onSource(item.id, null), [item.id, onSource]);
  return null;
}
