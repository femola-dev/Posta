// The media library: uploads, replacements and deletions of slide media, and
// the "Uploaded media" popover that lists every file in the deck, beside the
// Insert section like Insert's other popovers. It lives in an
// always-mounted host (EditorHosts.tsx) so Insert > Media and the media
// inspector share one file input and one popup, even while their panel
// sections are collapsed.

import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { useToolcraftDispatch, useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import type { ToolcraftControlSchema } from "@/toolcraft/runtime/schema/types";
import { Button, PanelAssetIcon, panelIcons } from "@/toolcraft/ui";

import { ClipDecoder, ClipUnsupportedError } from "../posta/clip-decoder";
import { checkProjectImport } from "./project-transfer";
import { initialMediaFrame, type MediaItem } from "../posta/media-frame";
import { readSlideLayout, withSlideLayout } from "../posta/layout";
import { postaTargets, readDeck, type MediaAsset, type MediaKind } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeDeck, writeSelection, writeSlideLayout } from "./layout-commands";
import { MediaThumbnail, mediaAssetSize, pruneMediaThumbnails } from "./media-thumbnails";
import { markSelectionIntent } from "./selection-intent";
import styles from "./PanelControls.module.css";
import libraryStyles from "./MediaLibrary.module.css";

const accept = ".jpg,.jpeg,.png,.webp,.mp4,.m4v,.mov,.webm,.mkv,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,video/x-matroska";
const mediaUploadControl = {
  accept, applicability: { mode: "always" }, assetKind: "file", defaultValue: [],
  label: "Slide media", multiple: true, target: postaTargets.media, type: "fileDrop",
} as const satisfies ToolcraftControlSchema;

// --- Shared UI state --------------------------------------------------------

// `status` replaces "Uploading media…" while a long step runs (a conversion).
// `cancel` stops the conversion in progress (it can take minutes).
type LibraryState = Readonly<{ busy: boolean; cancel: (() => void) | null; error: string | null; open: boolean; status: string | null }>;
let libraryState: LibraryState = { busy: false, cancel: null, error: null, open: false, status: null };
const listeners = new Set<() => void>();
function setLibraryState(patch: Partial<LibraryState>): void {
  libraryState = { ...libraryState, ...patch };
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useMediaLibraryState(): LibraryState {
  return useSyncExternalStore(subscribe, () => libraryState, () => libraryState);
}

// The host registers its file chooser; callers run it synchronously inside a
// click so the browser still treats it as a user gesture.
let chooser: ((replaceAssetId: string | null) => void) | null = null;

/** Opens the file chooser: new frames on the selected slide, or a replacement for `replaceAssetId`. */
export function chooseMediaFile(replaceAssetId: string | null = null): void {
  chooser?.(replaceAssetId);
}

// Files dropped on a slide (from Finder or the desktop) go through the same upload.
let dropper: ((files: File[], slideId: string, point: Readonly<{ x: number; y: number }> | null) => void) | null = null;

/** Adds photos and videos to `slideId`, centered on `point` (slide pixels) when given. */
export function uploadMediaFiles(files: File[], slideId: string, point: Readonly<{ x: number; y: number }> | null = null): void {
  dropper?.(files, slideId, point);
}

const mediaFile = /\.(jpe?g|png|webp|mp4|m4v|mov|webm|mkv)$/iu;
export const isMediaFile = (file: File): boolean => file.type.startsWith("image/") || file.type.startsWith("video/") || mediaFile.test(file.name);

export function setMediaLibraryOpen(open: boolean): void {
  setLibraryState({ open });
}

export function setMediaError(error: string | null): void {
  setLibraryState({ error });
}

export function slideMediaAssets(mediaAssets: readonly MediaAsset[]): MediaAsset[] {
  return mediaAssets.filter((asset) => asset.sourceTarget === postaTargets.media && asset.lifecycle !== "unavailable");
}

const videoFile = /\.(mp4|m4v|mov|webm|mkv)$/iu;
export const isVideoFile = (file: File) => file.type.startsWith("video/") || videoFile.test(file.name);

// The browser keeps uploads in its own storage and reads them whole when
// saving; past about 2 GB Chrome can't, so larger files are refused up front.
const maxMediaBytes = 1024 ** 3;

/** Opens a video with the decoder preview and export use and shows its first frame. */
async function videoSize(file: File): Promise<{ width: number; height: number }> {
  const clip = await ClipDecoder.open(file);
  try {
    // Show the first frame now, so a broken file fails here, not on the slide.
    await clip.seek(0);
    return { width: clip.info.width, height: clip.info.height };
  } finally {
    clip.close();
  }
}

/**
 * The file to upload and the size to frame it at. Videos are opened with the
 * same decoder preview and export use, so a file that can't play is refused
 * here with the reason instead of becoming a black frame. A video this
 * browser has no decoder for (it plays in others) is converted once into one
 * every browser plays.
 */
async function prepare(file: File, signal: AbortSignal): Promise<{ file: File; width: number; height: number }> {
  if (file.size > maxMediaBytes) {
    const gb = (file.size / 1024 ** 3).toFixed(1);
    throw new Error(`"${file.name}" is ${gb} GB; Posta takes files up to 1 GB. Trim it or export it smaller (QuickTime: File > Export As > 1080p) and upload it again.`);
  }
  if (isVideoFile(file)) {
    const named = (error: unknown) => new Error(`"${file.name}": ${error instanceof Error ? error.message : String(error)}`);
    try {
      return { file, ...(await videoSize(file)) };
    } catch (error) {
      if (!(error instanceof ClipUnsupportedError)) throw named(error);
    }
    try {
      // The converter (and ffmpeg's loader) loads only when a file needs it.
      const { convertClip } = await import("../posta/clip-convert");
      const converted = await convertClip(file, ({ fraction, stage }) => setLibraryState({
        status: stage === "loading"
          ? `"${file.name}" uses a video format this browser can't play. Loading the converter (31 MB, first time only)…`
          : `Converting "${file.name}" so this browser can play it… ${Math.round(fraction * 100)}%`,
      }), signal);
      return { file: converted, ...(await videoSize(converted)) };
    } catch (error) {
      if (signal.aborted) throw error;
      throw named(error);
    } finally {
      setLibraryState({ status: null });
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    return { file, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    // iPhone photos are often HEIC, which most browsers can't decode.
    if (/\.hei[cf]$/iu.test(file.name) || /^image\/hei[cf]/iu.test(file.type)) {
      throw new Error(`"${file.name}" is a HEIC photo, which this browser can't open. Save it as JPEG or PNG, then upload it again.`);
    }
    throw new Error(`"${file.name}" could not be opened as an image.`);
  } finally { URL.revokeObjectURL(url); }
}

// --- Host -------------------------------------------------------------------

export function MediaLibraryHost() {
  const coordinator = useToolcraftSourceAssetCoordinator();
  const operation = useSyncExternalStore(coordinator.subscribe, () => coordinator.getOperation(postaTargets.media));
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  const input = useRef<HTMLInputElement>(null);
  const replaceId = useRef<string | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const { busy, cancel, error, open, status } = useMediaLibraryState();
  // The file whose Delete is waiting for a yes.
  const [confirming, setConfirming] = useState<string | null>(null);
  const mediaAssets = useToolcraftSelector((s) => s.mediaAssets);
  const deckValue = useToolcraftSelector((s) => s.values[postaTargets.deck]);
  const layoutValue = useToolcraftSelector((s) => s.values[postaTargets.layout]);
  // The slide being worked on: media not on it yet can be added to it.
  const currentSlide = useToolcraftSelector((s) => readEditorContext(s).slide?.id ?? null);
  const [portalRoot, setPortalRoot] = useState<Element | null>(null);
  useEffect(() => setPortalRoot(document.querySelector('[data-slot="toolcraft-runtime-app"]') ?? document.body), []);
  // A removed file's thumbnail is released; Undo makes it again if needed.
  useEffect(() => pruneMediaThumbnails(mediaAssets as readonly (MediaAsset & { resourceRef?: string })[]), [mediaAssets]);

  useEffect(() => {
    chooser = (assetId) => {
      replaceId.current = assetId;
      if (input.current) { input.current.multiple = !assetId; input.current.click(); }
    };
    return () => { chooser = null; };
  }, []);

  // Popover dismissal works even when Safari leaves focus on the opener.
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setLibraryState({ open: false }); };
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || panelRef.current?.contains(target) || target.closest('[data-posta-insert]')) return;
      setLibraryState({ open: false });
    };
    // Capture phase: the slides stop their own presses from bubbling, and a
    // click there must close the popover too.
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", outside, true); };
  }, [open]);

  // Update every reference so a library action never leaves a dangling frame.
  const changeReferences = (assetId: string, replacement: string | null, kind?: MediaKind) => {
    const current = store.getState();
    const currentDeck = readDeck(current.values, current.mediaAssets);
    let nextLayout = current.values[postaTargets.layout];
    for (const entry of currentDeck.slides) {
      const entryLayout = readSlideLayout(nextLayout, entry.id);
      if (!entryLayout.mediaFrames) continue;
      nextLayout = withSlideLayout(nextLayout, entry.id, { ...entryLayout,
        mediaFrames: replacement
          ? entryLayout.mediaFrames?.map((item) => item.assetId === assetId ? { ...item, assetId: replacement, clipStart: 0 } : item)
          : entryLayout.mediaFrames?.filter((item) => item.assetId !== assetId),
      });
    }
    const group = `media-library-${crypto.randomUUID()}`;
    dispatch({ type: "controls.setValue", target: postaTargets.layout, value: nextLayout, history: "merge", historyGroup: group, label: replacement ? "Replace media" : "Delete media" });
    writeDeck(dispatch, { ...currentDeck, slides: currentDeck.slides.map((entry) => entry.media?.assetId === assetId
      ? { ...entry, media: replacement ? { assetId: replacement } : null, ...(kind ? { mediaKind: kind } : {}) } : entry) }, { label: replacement ? "Replace media" : "Delete media", historyGroup: group });
    // Same history group: one undo brings the file and its frames back.
    if (!replacement) dispatch({ historyGroup: group, label: "Delete media", type: "media.delete", mediaId: assetId });
    else dispatch({ type: "media.delete", mediaId: assetId });
  };

  // Uploads run one batch at a time; files picked or dropped meanwhile wait
  // their turn instead of being dropped.
  const queue = useRef<{ files: File[]; replacing: string | null; slideId: string; point: Readonly<{ x: number; y: number }> | null }[]>([]);
  const running = useRef(false);

  const enqueue = (files: File[], slideId: string | null, replacing: string | null, point: Readonly<{ x: number; y: number }> | null = null) => {
    const targetSlide = slideId ?? readEditorContext(store.getState()).slide?.id;
    if (!files.length || !targetSlide) return;
    queue.current.push({ files, point, replacing, slideId: targetSlide });
    if (!running.current) void drain();
  };

  const drain = async () => {
    running.current = true;
    setLibraryState({ busy: true, error: null, open: true });
    const errors: string[] = [];
    try {
      while (queue.current.length) {
        const batch = queue.current.shift()!;
        errors.push(...(await upload(batch.files, batch.slideId, batch.replacing, batch.point)));
      }
    } finally {
      running.current = false;
      setLibraryState({ busy: false, cancel: null, status: null, error: errors.length ? errors.join("\n") : null });
    }
  };

  /** One batch. A file that fails is reported and the rest still upload. */
  const upload = async (files: File[], targetSlide: string, replacing: string | null, point: Readonly<{ x: number; y: number }> | null): Promise<string[]> => {
    // Check the original batch before decoding / converting, since this UI
    // sends prepared files individually through the runtime's admission hook.
    const spaceError = await checkProjectImport(replacing ? files.slice(0, 1) : files);
    if (spaceError) return [spaceError];
    const errors: string[] = [];
    // Persist the deck before importing so legacy migration cannot turn files into slides.
    const before = store.getState();
    if (!before.values[postaTargets.deck]) writeDeck(dispatch, readDeck(before.values, before.mediaAssets), { label: "Initialize slides" });
    for (const [index, original] of (replacing ? files.slice(0, 1) : files).entries()) {
      const controller = new AbortController();
      setLibraryState({ cancel: () => { controller.abort(); coordinator.cancelTarget(postaTargets.media); } });
      try {
        const { file, ...source } = await prepare(original, controller.signal);
        const result = await coordinator.importBatch({ files: [file], origin: "panel", target: postaTargets.media }, mediaUploadControl);
        if (result.kind === "rejected") throw new Error(`Could not upload ${file.name}: ${result.feedback.message}`);
        if (result.kind !== "committed" || !result.assetIds[0]) throw new Error(`Could not upload ${file.name}.`);
        const assetId = result.assetIds[0];
        const kind: MediaKind = isVideoFile(file) ? "video" : "image";
        if (replacing) changeReferences(replacing, assetId, kind);
        else {
          const current = store.getState();
          if (!readDeck(current.values, current.mediaAssets).slides.some((entry) => entry.id === targetSlide)) continue;
          const currentLayout = readSlideLayout(current.values[postaTargets.layout], targetSlide);
          const id = crypto.randomUUID();
          const frame = initialMediaFrame(current.canvas.size, source);
          // Dropped files land where they were dropped; the rest stagger.
          const stagger = point ? index * 24 : ((currentLayout.mediaFrames?.length ?? 0) % 5) * 24;
          const at = point ? { x: Math.round(point.x - frame.width / 2), y: Math.round(point.y - frame.height / 2) } : frame;
          const item: MediaItem = { ...frame, x: at.x + stagger, y: at.y + stagger, id, assetId, fit: "fit", zoom: 100, clipStart: 0 };
          writeSlideLayout(dispatch, current.values[postaTargets.layout], targetSlide, { ...currentLayout, mediaFrames: [...(currentLayout.mediaFrames ?? []), item] }, { label: "Add media frame" });
          // The upload the user started is done: open Selection for it.
          markSelectionIntent();
          writeSelection(dispatch, { element: "media", id, slideId: targetSlide });
        }
      } catch (err) {
        errors.push(controller.signal.aborted
          ? `Stopped importing "${original.name}".`
          : err instanceof Error ? err.message : `"${original.name}" couldn't be uploaded.`);
      } finally {
        setLibraryState({ cancel: null });
      }
    }
    return errors;
  };

  /** Places another frame of an uploaded file on `slideId`, the size of one already placed, or fitted like a new upload. */
  const addToSlide = async (asset: MediaAsset, slideId: string, placed: MediaItem | undefined) => {
    const size = placed ?? await mediaAssetSize(asset, coordinator.resolveResource);
    if (!size) {
      setMediaError(`"${asset.fileName}" couldn't be read.`);
      return;
    }
    const current = store.getState();
    if (!readDeck(current.values, current.mediaAssets).slides.some((entry) => entry.id === slideId)) return;
    const layout = readSlideLayout(current.values[postaTargets.layout], slideId);
    const canvas = current.canvas.size;
    const frame = placed
      ? { height: placed.height, width: placed.width, x: Math.round((canvas.width - placed.width) / 2), y: Math.round((canvas.height - placed.height) / 2) }
      : initialMediaFrame(canvas, size);
    const id = crypto.randomUUID();
    const item: MediaItem = { ...frame, assetId: asset.id, clipStart: 0, fit: "fit", id, zoom: 100 };
    writeSlideLayout(dispatch, current.values[postaTargets.layout], slideId, { ...layout, mediaFrames: [...(layout.mediaFrames ?? []), item] }, { label: "Add media frame" });
    markSelectionIntent();
    writeSelection(dispatch, { element: "media", id, slideId });
  };

  useEffect(() => {
    dropper = (files, slideId, point) => enqueue(files, slideId, null, point);
    return () => { dropper = null; };
  });

  const assets = slideMediaAssets(mediaAssets);
  const deck = readDeck({ [postaTargets.deck]: deckValue }, mediaAssets);
  const close = () => setLibraryState({ open: false });
  const place = useInsertAnchor(open);

  return <>
    <input ref={input} type="file" accept={accept} multiple className={styles.hiddenInput} data-posta-media-input="" aria-label="Upload media"
      onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        const replacing = replaceId.current;
        replaceId.current = null;
        enqueue(files, null, replacing);
      }} />
    {open && portalRoot && createPortal(<section role="dialog" aria-label="Uploaded media" aria-modal="false"
      ref={panelRef} className={`posta-tray ${libraryStyles.panel}`} data-posta-media-library=""
      style={place ? { maxHeight: place.maxHeight, right: place.right, top: place.top } : undefined}
      onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") close(); }}>
      <header className={libraryStyles.header}><span className={libraryStyles.title}>Uploaded media</span><button aria-label="Close media library" className={libraryStyles.close} onClick={close} type="button"><PanelAssetIcon size={12} src={panelIcons.crossMedium} /></button></header>
      <p className={styles.hint}>Select a file to find it on a slide.</p>
      {busy && <div className={styles.row}>
        <p role="status" className={`${styles.hint} ${styles.grow}`}>{status ?? (operation.progress !== undefined ? `Uploading media… ${Math.round(operation.progress * 100)}%` : "Uploading media…")}</p>
        {cancel ? <Button onClick={cancel} size="sm" variant="outline">Cancel</Button> : null}
      </div>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={libraryStyles.list}>
        {assets.map((asset) => {
          const placements = deck.slides.flatMap((entry, index) => {
            const items = readSlideLayout(layoutValue, entry.id).mediaFrames ?? [];
            return [...items.filter((item) => item.assetId === asset.id).map((item) => ({ slideId: entry.id, id: item.id, number: index + 1 })),
              ...(entry.media?.assetId === asset.id ? [{ slideId: entry.id, id: undefined, number: index + 1 }] : [])];
          });
          const firstFrame = deck.slides.flatMap((entry) => readSlideLayout(layoutValue, entry.id).mediaFrames ?? []).find((item) => item.assetId === asset.id);
          const currentNumber = deck.slides.findIndex((entry) => entry.id === currentSlide) + 1;
          const onCurrent = placements.some((placed) => placed.slideId === currentSlide);
          return <article key={asset.id} className={libraryStyles.item} data-media-library-item={asset.id}>
            <button className={libraryStyles.select} disabled={!placements.length} onClick={() => {
              const placed = placements[0]; if (placed) writeSelection(dispatch, { element: "media", slideId: placed.slideId, ...(placed.id ? { id: placed.id } : {}) });
            }}>
              <MediaThumbnail asset={asset} />
              <span><span className={libraryStyles.name}>{asset.fileName}</span><small>{placements.length ? `Slide ${[...new Set(placements.map((p) => p.number))].join(", ")}` : "Not on a slide"}</small></span>
            </button>
            {confirming === asset.id ? <div className={styles.confirm} role="group" aria-label={`Delete ${asset.fileName}?`}>
              <p className={styles.hint}>{placements.length
                ? `Used on slide${new Set(placements.map((p) => p.number)).size > 1 ? "s" : ""} ${[...new Set(placements.map((p) => p.number))].join(", ")}. Delete it from ${placements.length > 1 ? "them" : "it"} too?`
                : "Delete this file?"}</p>
              <div className={styles.row}>
                <Button size="sm" variant="destructive" onClick={() => { setConfirming(null); changeReferences(asset.id, null); }}>Delete</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>Cancel</Button>
              </div>
            </div> : <>
              <button aria-label={`Delete ${asset.fileName}`} className={libraryStyles.delete} disabled={busy} onClick={() => setConfirming(asset.id)} title="Delete" type="button"><Trash2 /></button>
              <div className={libraryStyles.actions}>
                {currentSlide && currentNumber > 0 && !onCurrent
                  ? <button className={libraryStyles.action} disabled={busy} onClick={() => void addToSlide(asset, currentSlide, firstFrame)} type="button">Import into slide {currentNumber}</button>
                  : null}
                <button className={libraryStyles.action} disabled={busy} onClick={() => chooseMediaFile(asset.id)} type="button">Replace</button>
              </div>
            </>}
          </article>;
        })}
        {!assets.length && !busy && <p className={styles.hint}>No media uploaded yet.</p>}
      </div>
      <button className="posta-upload" onClick={() => chooseMediaFile()} type="button"><span><PanelAssetIcon size={14} src={panelIcons.cloudUpload} />{busy ? "Add more" : "Add media"}</span></button>
    </section>, portalRoot)}
  </>;
}

/**
 * Where the library popover sits: 24 px left of the Insert section, its top
 * level with Insert's, like Insert's Shapes, Icons and Brand popovers. Follows
 * the panel while it scrolls or the window resizes.
 */
function useInsertAnchor(open: boolean): { maxHeight: number; right: number; top: number } | null {
  const [place, setPlace] = useState<{ maxHeight: number; right: number; top: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const anchor = document.querySelector('[role="group"][aria-label="Insert"]') ?? document.querySelector("[data-toolcraft-controls-panel-shell]");
      if (!anchor) return setPlace(null);
      const box = anchor.getBoundingClientRect();
      const top = Math.max(16, Math.min(box.top, window.innerHeight - 240));
      setPlace({ maxHeight: Math.min(480, window.innerHeight - top - 16), right: Math.max(16, Math.min(window.innerWidth - 288, window.innerWidth - box.left + 24)), top });
    };
    measure();
    // Sections above Insert can grow or shrink (an upload, a warning), which
    // moves Insert without any scroll or resize event.
    const sizes = new ResizeObserver(measure);
    for (const section of document.querySelectorAll("[data-toolcraft-controls-panel-shell], [data-toolcraft-controls-panel-shell] section")) sizes.observe(section);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open]);
  return place;
}
