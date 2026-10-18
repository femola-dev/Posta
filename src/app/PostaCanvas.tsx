import { type RefObject, useCallback, useEffect, useMemo, useReducer, useRef } from "react";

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

import { closeClipsExcept, openClip, type ClipDecoder } from "../posta/clip-decoder";
import { setEditingTextId, useEditingTextId } from "../posta/editor-ui";
import { syncUploadedFonts, useFontCatalog } from "../posta/font-library";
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
  createDeckSlide,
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
import styles from "./PostaCanvas.module.css";
import { postaPipeline } from "./posta-pipeline";
import { fitWholeDeckNext } from "./canvas-fit";
import { placeLogo } from "./logo-placement";
import { writeDeck, writeSelection } from "./layout-commands";
import { SlideEditor } from "./SlideEditor";
import { SlideLabel } from "./SlideLabel";
import { missingFamilies } from "./missing-fonts";

const previewTargets = [...Object.values(postaTargets), "canvas.renderScale", "canvas.workspaceBackground"] as const;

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
    openClip(url, "preview").then(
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
    };
  }, [url, onFrame]);

  const pumpRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    requestRef.current.latest = timeSeconds;
    pumpRef.current?.();
  }, [timeSeconds]);

  return frameRef;
}

// Total backing pixels across every slide canvas; many slides share it so a
// 20-slide story deck at full zoom does not exhaust GPU memory.
const backingPixelBudget = 48_000_000;

export function PostaCanvas() {
  const frame = useToolcraftProductSceneFrame();
  const pipeline = useToolcraftPipeline();
  const dispatch = useToolcraftDispatch();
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
  const urls = useToolcraftMediaPresentationUrls(mediaAssets);
  const editingId = useEditingTextId();
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // A fresh workspace opens at 100% zoom, where one slide overflows a laptop
  // screen. Fit the slides once the panel has laid out; a view the user has
  // panned or zoomed (saved with the workspace) is left alone.
  const fitOnOpen = useToolcraftSelector((s) => s.canvas.zoom === 100 && s.canvas.offset.x === 0 && s.canvas.offset.y === 0);
  const fitOnMount = useRef(fitOnOpen);
  useEffect(() => {
    if (!fitOnMount.current) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        fitWholeDeckNext();
        dispatch({ type: "canvas.center" });
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [dispatch]);

  const assets = mediaAssets as readonly PostaMediaAsset[];
  useEffect(() => {
    publishPresentationUrls(urls);
    closeClipsExcept(new Set(urls.values()));
    void syncUploadedFonts(assets);
  }, [urls, assets]);
  // Redraw when uploaded fonts finish loading.
  const fontCatalog = useFontCatalog();
  const installedFonts = useInstalledFonts();
  useEffect(() => {
    void loadInstalledFontsIfPermitted();
  }, []);

  const deck = useMemo(() => readDeck(values, assets), [values, assets]);
  const slides = useMemo(() => resolveSlides(deck, assets), [deck, assets]);
  const brand = useMemo(() => readBrand(values), [values]);

  // Installed fonts are registered only when a text box uses them.
  const installedFaces = useMemo(() => {
    const keys = new Set<string>();
    for (const slide of slides) {
      for (const box of readSlideLayout(values[postaTargets.layout], slide.id).texts) {
        if (box.fontSource === "installed" && box.family && box.text !== "") {
          keys.add(JSON.stringify([box.family, box.fontFace, box.fontWeight, box.fontStyle]));
        }
      }
    }
    return [...keys].sort().join("\n");
  }, [slides, values]);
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
  const selectSlide = (id: string, additive: boolean) => {
    const ids = additive ? (selectedIds.includes(id) ? selectedIds.filter(item => item !== id) : [...selectedIds, id]) : [id];
    setEditingTextId(null);
    writeSelection(dispatch, ids.length ? { element: "slide", slideId: ids.includes(id) ? id : ids[0]!, slideIds: ids } : null);
  };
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

  if (frame.kind !== "ready") return null;
  const dpr = window.devicePixelRatio || 1;
  const desiredScale = Number(values["canvas.renderScale"] ?? 2) * (zoom / 100) * dpr;
  const budgetScale = Math.sqrt(backingPixelBudget / Math.max(1, slides.length * size.width * size.height));
  const backingScale = Math.max(0.1, Math.min(desiredScale, budgetScale));
  void fontCatalog;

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
        const remaining = deck.slides.filter(item => !selectedIds.includes(item.id));
        const next = remaining.length ? remaining : [createDeckSlide()];
        writeDeck(dispatch, { ...deck, slides: next }, { label: "Delete slides" });
        writeSelection(dispatch, null);
        fitWholeDeckNext(); dispatch({ type: "canvas.center" });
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
          key={slide.id}
          layoutValue={values[postaTargets.layout]}
          left={slide.index * slideStride(size.width)}
          logoUrl={logoUrl}
          logoUrls={logoUrls}
          pipeline={pipeline}
          selected={slide.id === selectedSlideId}
          selectionValue={selectionValue}
          size={size}
          slide={slide}
          timeSeconds={currentTime}
          url={slide.asset ? urls.get(slide.asset.id) : undefined}
          zoom={zoom}
          slideCount={slides.length}
        />
      ))}
    </div>
  );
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
  layoutValue: unknown;
  left: number;
  logoUrl: string | undefined;
  logoUrls: ReadonlyMap<string, string>;
  pipeline: ReturnType<typeof useToolcraftPipeline>;
  selected: boolean;
  selectionValue: unknown;
  size: Readonly<{ height: number; width: number }>;
  slide: Slide;
  timeSeconds: number;
  url: string | undefined;
  zoom: number;
  slideCount: number;
}>;

/** One slide on the canvas: its own canvas plus the editor overlay. */
function SlideView(props: SlideViewProps) {
  const { backingScale, brand, size, slide, url } = props;
  const store = useToolcraftStore();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const framedSources = useRef(new Map<string, DrawableSource>());
  const vectorSources = useRef(new Map<string, { url: string; source: DrawableSource }>());
  const onSource = useCallback((id: string, source: DrawableSource | null) => {
    if (source) framedSources.current.set(id, source);
    else framedSources.current.delete(id);
    redraw();
  }, []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRef = useRef<{ height: number; width: number } | null>(null);
  const layout = useMemo(() => readSlideLayout(props.layoutValue, slide.id), [props.layoutValue, slide.id]);
  // Text in a font this browser can't draw gets a badge on the label and the box.
  const fontCatalog = useFontCatalog();
  const installedFonts = useInstalledFonts();
  const missingFonts = useMemo(() => missingFamilies(layout.texts, fontCatalog, installedFonts), [layout.texts, fontCatalog, installedFonts]);
  const selection = readSelectionOnSlide(props.selectionValue, slide.id, layout);
  const imageUrl = slide.kind === "image" ? url : undefined;
  const videoUrl = slide.kind === "video" ? url : undefined;
  // Only the selected slide plays; the others hold their first frame.
  const videoFrame = usePreviewVideoFrame(
    videoUrl,
    clipTime(slide.settings.clipStart, slide.settings.clipEnd, props.selected ? props.timeSeconds : 0),
    redraw,
  );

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
      // The pre-v4 slide logo, until LogoMigrationHost converts it.
      const logoImage = slide.settings.logo && props.logoUrl ? getLoadedImage(props.logoUrl) : null;
      const logos = new Map<string, DrawableSource>();
      for (const [assetId, logoUrl] of props.logoUrls) {
        const image = getLoadedImage(logoUrl);
        const source = image ? imageDrawable(image) : null;
        if (source) logos.set(assetId, source);
      }
      mediaRef.current = media ? getMediaPlacement(size, media, slide.settings.fit, layout.media, slide.settings.zoom) : null;
      renderSlide(
        ctx,
        { height: size.height, width: size.width, x: 0, y: 0 },
        {
          brand,
          guides: props.guides ? props.format : null,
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
    if (props.pipeline) {
      void props.pipeline.runPass(postaPipeline.getPass("preview"), undefined, draw).catch(() => undefined);
    } else {
      draw();
    }
  });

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
          kind={asset ? getMediaKind(asset) : "image"} time={props.selected ? props.timeSeconds : 0} onSource={onSource} />;
      })}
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
        onSelectSlide={(additive) => props.onSelectSlide(slide.id, additive)}
        colors={brand.colors}
        dispatch={props.dispatch}
        editingId={props.editingId}
        frame={size}
        hasMedia={slide.asset !== null}
        layout={layout}
        layoutValue={props.layoutValue}
        onDropLogo={(assetId, point) => void placeLogo(props.dispatch, store.getState, assetId, slide.id, point)}
        mediaSize={mediaRef.current}
        selected={props.selected}
        selection={selection}
        slideId={slide.id}
        zoom={props.zoom}
        missingFonts={missingFonts}
      />
    </div>
  );
}

/** Decode each media object independently, then feed the shared slide renderer. */
function FrameSource({ item, url, kind, time, onSource }: {
  item: MediaItem; url: string | undefined; kind: "image" | "video"; time: number;
  onSource: (id: string, source: DrawableSource | null) => void;
}) {
  const [tick, redraw] = useReducer((n: number) => n + 1, 0);
  const video = usePreviewVideoFrame(kind === "video" ? url : undefined, clipTime(item.clipStart, item.clipEnd, time), redraw);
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
