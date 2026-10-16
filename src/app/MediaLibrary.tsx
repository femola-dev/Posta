// The media library: uploads, replacements and deletions of slide media, and
// the "Uploaded media" popup that lists every file in the deck. It lives in an
// always-mounted host (EditorHosts.tsx) so Insert > Media and the media
// inspector share one file input and one popup, even while their panel
// sections are collapsed.

import { Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { useToolcraftDispatch, useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import type { ToolcraftControlSchema } from "@/toolcraft/runtime/schema/types";
import { Button } from "@/toolcraft/ui";

import { convertClip } from "../posta/clip-convert";
import { ClipDecoder, ClipUnsupportedError } from "../posta/clip-decoder";
import { initialMediaFrame, type MediaItem } from "../posta/media-frame";
import { getPresentationUrl } from "../posta/media-resources";
import { readSlideLayout, withSlideLayout } from "../posta/layout";
import { getMediaKind, postaTargets, readDeck, type MediaAsset, type MediaKind } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeDeck, writeSelection, writeSlideLayout } from "./layout-commands";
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
type LibraryState = Readonly<{ busy: boolean; error: string | null; open: boolean; status: string | null }>;
let libraryState: LibraryState = { busy: false, error: null, open: false, status: null };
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
async function prepare(file: File): Promise<{ file: File; width: number; height: number }> {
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
      const converted = await convertClip(file, ({ fraction, stage }) => setLibraryState({
        status: stage === "loading"
          ? `"${file.name}" uses a video format this browser can't play. Loading the converter (31 MB, first time only)…`
          : `Converting "${file.name}" so this browser can play it… ${Math.round(fraction * 100)}%`,
      }));
      return { file: converted, ...(await videoSize(converted)) };
    } catch (error) {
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
    throw new Error(`"${file.name}" could not be opened as an image.`);
  } finally { URL.revokeObjectURL(url); }
}

// --- Host -------------------------------------------------------------------

export function MediaLibraryHost() {
  const coordinator = useToolcraftSourceAssetCoordinator();
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  const input = useRef<HTMLInputElement>(null);
  const replaceId = useRef<string | null>(null);
  const { busy, error, open, status } = useMediaLibraryState();
  const mediaAssets = useToolcraftSelector((s) => s.mediaAssets);
  const deckValue = useToolcraftSelector((s) => s.values[postaTargets.deck]);
  const layoutValue = useToolcraftSelector((s) => s.values[postaTargets.layout]);
  const [portalRoot, setPortalRoot] = useState<Element | null>(null);
  useEffect(() => setPortalRoot(document.querySelector('[data-slot="toolcraft-runtime-app"]') ?? document.body), []);

  useEffect(() => {
    chooser = (assetId) => {
      replaceId.current = assetId;
      if (input.current) { input.current.multiple = !assetId; input.current.click(); }
    };
    return () => { chooser = null; };
  }, []);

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
    dispatch({ type: "media.delete", mediaId: assetId });
  };

  const upload = async (files: File[]) => {
    if (!files.length || libraryState.busy) return;
    const targetSlide = readEditorContext(store.getState()).slide?.id;
    if (!targetSlide) return;
    const replacing = replaceId.current;
    replaceId.current = null;
    setLibraryState({ busy: true, error: null, open: true });
    // Persist the deck before importing so legacy migration cannot turn files into slides.
    const before = store.getState();
    if (!before.values[postaTargets.deck]) writeDeck(dispatch, readDeck(before.values, before.mediaAssets), { label: "Initialize slides" });
    try {
      for (const original of replacing ? files.slice(0, 1) : files) {
        const { file, ...source } = await prepare(original);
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
          const stagger = ((currentLayout.mediaFrames?.length ?? 0) % 5) * 24;
          const item: MediaItem = { ...frame, x: frame.x + stagger, y: frame.y + stagger, id, assetId, fit: "fit", zoom: 100, clipStart: 0 };
          writeSlideLayout(dispatch, current.values[postaTargets.layout], targetSlide, { ...currentLayout, mediaFrames: [...(currentLayout.mediaFrames ?? []), item] }, { label: "Add media frame" });
          // The upload the user started is done: open Selection for it.
          markSelectionIntent();
          writeSelection(dispatch, { element: "media", id, slideId: targetSlide });
        }
      }
    } catch (err) { setLibraryState({ error: err instanceof Error ? err.message : "Upload failed. Please try again." }); }
    finally { setLibraryState({ busy: false }); }
  };

  const assets = slideMediaAssets(mediaAssets);
  const deck = readDeck({ [postaTargets.deck]: deckValue }, mediaAssets);
  const close = () => setLibraryState({ open: false });

  return <>
    <input ref={input} type="file" accept={accept} multiple className={styles.hiddenInput} data-posta-media-input="" aria-label="Upload media"
      onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void upload(files); }} />
    {open && portalRoot && createPortal(<section role="dialog" aria-label="Uploaded media" aria-modal="false" className={libraryStyles.panel}
      onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") close(); }}>
      <header className={libraryStyles.header}><strong>Uploaded media</strong><Button size="icon" variant="ghost" aria-label="Close media library" onClick={close}><X /></Button></header>
      <p className={styles.hint}>All media in this deck. Select a file to find its frame.</p>
      {busy && <p role="status" className={styles.hint}>{status ?? "Uploading media…"}</p>}
      {error && <p role="alert" className={styles.hint}>{error}</p>}
      <div className={libraryStyles.list}>
        {assets.map((asset) => {
          const placements = deck.slides.flatMap((entry, index) => {
            const items = readSlideLayout(layoutValue, entry.id).mediaFrames ?? [];
            return [...items.filter((item) => item.assetId === asset.id).map((item) => ({ slideId: entry.id, id: item.id, number: index + 1 })),
              ...(entry.media?.assetId === asset.id ? [{ slideId: entry.id, id: undefined, number: index + 1 }] : [])];
          });
          const url = getPresentationUrl(asset.id);
          return <article key={asset.id} className={libraryStyles.item} data-media-library-item={asset.id}>
            <button className={libraryStyles.select} disabled={!placements.length} onClick={() => {
              const placed = placements[0]; if (placed) writeSelection(dispatch, { element: "media", slideId: placed.slideId, ...(placed.id ? { id: placed.id } : {}) });
            }}>
              {url && (getMediaKind(asset) === "image" ? <img src={url} alt="" /> : <video src={url} muted preload="metadata" />)}
              <span><span className={libraryStyles.name}>{asset.fileName}</span><small>{placements.length ? `Slide ${[...new Set(placements.map((p) => p.number))].join(", ")}` : "Not on a slide"}</small></span>
            </button>
            <div className={styles.row}>
              <Button disabled={busy} variant="outline" onClick={() => chooseMediaFile(asset.id)}>Replace</Button>
              <Button disabled={busy} variant="ghost" aria-label={`Delete ${asset.fileName}`} onClick={() => changeReferences(asset.id, null)}><Trash2 /> Delete</Button>
            </div>
          </article>;
        })}
        {!assets.length && !busy && <p className={styles.hint}>No media uploaded yet.</p>}
      </div>
      <Button disabled={busy} variant="outline" onClick={() => chooseMediaFile()}><Upload /> Add media</Button>
    </section>, portalRoot)}
  </>;
}
