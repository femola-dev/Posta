// The top of the Selection section. With an element selected (text box,
// media frame, shape, icon or logo) it names it, offers Delete, and holds the
// one Position & size block every kind shares: the nine-position grid snaps it
// to the slide's safe margins and X/Y/W/H set it exactly (the logo keeps its
// proportions). Dragging on the canvas does the same. With no element
// selected it shows the selected slide's own settings.

import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { AnchorGrid, Button, Color, InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/toolcraft/ui";

import type { MediaFrame } from "../posta/media-frame";
import { getLoadedImage, getPresentationUrl } from "../posta/media-resources";
import { getLogoPlacement } from "../posta/render-slide";
import {
  matchMediaAnchor,
  matchTextBoxAnchor,
  matchVectorAnchor,
  pixelGridSize,
  placeMedia,
  placeTextBox,
  placeVector,
  removeTextBox,
  updateTextBox,
  type Anchor,
  type SlideLayout,
} from "../posta/layout";
import { findUploadedAsset, postaTargets, readBrand, readHexColor, updateDeckSlide } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeDeck, writeSelection, writeSlideLayout } from "./layout-commands";
import styles from "./PanelControls.module.css";

export function NumberField({
  ariaLabel,
  label,
  onCommit,
  suffix,
  value,
}: Readonly<{
  ariaLabel: string;
  label?: React.ReactNode;
  onCommit: (value: number) => void;
  suffix?: string;
  value: number;
}>) {
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = () => {
    const parsed = Number.parseFloat(draft);
    if (Number.isFinite(parsed) && parsed !== value) onCommit(parsed);
    else setDraft(shown);
  };
  return (
    <InputGroup>
      {label ? (
        <InputGroupAddon>
          <InputGroupText>{label}</InputGroupText>
        </InputGroupAddon>
      ) : null}
      <InputGroupInput
        aria-label={ariaLabel}
        inputMode="decimal"
        onBlur={commit}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(shown);
        }}
        value={draft}
      />
      {suffix ? (
        <InputGroupAddon align="inline-end">
          <InputGroupText>{suffix}</InputGroupText>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

type Rect = MediaFrame;
const fields = [
  { key: "x", label: "X", name: "X" },
  { key: "y", label: "Y", name: "Y" },
  { key: "width", label: "W", name: "Width" },
  { key: "height", label: "H", name: "Height" },
] as const;

/** Align grid beside X/Y/W/H: the one Position & size block. */
function PositionSize({
  anchor,
  onAlign,
  onRect,
  rect,
}: Readonly<{
  anchor: Anchor | null;
  onAlign: (anchor: Anchor) => void;
  onRect?: (patch: Partial<Rect>) => void;
  rect?: Rect;
}>) {
  return (
    <div className={styles.arrange} data-posta-position="">
      <AnchorGrid compact name="Align" onValueChange={(next) => onAlign(next as Anchor)} value={anchor} />
      {rect && onRect ? (
        <div className={styles.pair}>
          {fields.map(({ key, label, name }) => (
            <NumberField ariaLabel={name} key={key} label={label} onCommit={(value) => onRect({ [key]: value })} value={Math.round(rect[key])} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Header({ onDelete, deleteLabel, title }: Readonly<{ deleteLabel?: string; onDelete?: () => void; title: string }>) {
  return (
    <div className={styles.row} data-posta-selection-title="">
      <p className={`${styles.selected} ${styles.grow}`} title={title}>{title}</p>
      {onDelete && deleteLabel ? (
        <Button aria-label={deleteLabel} onClick={onDelete} size="icon-sm" title={`${deleteLabel} (Delete)`} type="button" variant="ghost">
          <Trash2 />
        </Button>
      ) : null}
    </div>
  );
}

/**
 * When something new is selected on the canvas and its controls are cut off,
 * scroll the panel so the Selection section starts at the top.
 */
function useRevealSelection(key: string | null): void {
  useEffect(() => {
    if (!key) return;
    const target = document.querySelector('[data-toolcraft-control-target="editor.selection"]');
    const section = target?.closest("[data-toolcraft-controls-section-anchor]");
    let scroller = section?.parentElement ?? null;
    while (scroller && !/(auto|scroll)/u.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!section || !scroller) return;
    const view = scroller.getBoundingClientRect();
    const box = section.getBoundingClientRect();
    if (box.top >= view.top && box.bottom <= view.bottom) return;
    scroller.scrollTo({ behavior: "smooth", top: scroller.scrollTop + box.top - view.top });
  }, [key]);
}

export function MovementControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const values = state.values;
  const { deck, layout, layoutValue, selection, slide } = readEditorContext(state);
  useRevealSelection(selection && selection.element !== "slide"
    ? `${selection.slideId}:${selection.element}:${"id" in selection ? (selection.id ?? "") : ""}`
    : null);
  if (!slide) return <p className={styles.hint}>Add a slide in Slides to start.</p>;
  const slideId = slide.id;
  const frame = state.canvas.size;
  const margin = readBrand(values).margin;
  const snap = (value: number) => values["canvas.workspaceBackground"] === "pixel-grid" ? Math.round(value / pixelGridSize) * pixelGridSize : value;
  const write = (next: SlideLayout, label: string) => writeSlideLayout(dispatch, layoutValue, slideId, next, { label });
  const selectSlide = () => writeSelection(dispatch, { element: "slide", slideId });
  // Snaps positions to the pixel grid and keeps sizes at least 16px.
  const clean = (patch: Partial<Rect>): Partial<Rect> => Object.fromEntries(Object.entries(patch).map(([key, value]) =>
    [key, key === "width" || key === "height" ? Math.max(16, snap(value)) : snap(value)]));
  const prefix = `Slide ${slide.index + 1}`;

  // --- Nothing on the slide selected: the slide itself --------------------
  if (!selection || selection.element === "slide") {
    const hasLogo = !!findUploadedAsset(state.mediaAssets, postaTargets.logo);
    return (
      <div className={styles.stack} data-posta-selected-slide={slide.index + 1}>
        <Header title={prefix} />
        <div className={styles.row}>
          <div className={styles.grow}>
            <Color
              hex={slide.background}
              name={`${prefix} background`}
              showLabel
              onValueChange={(value, meta) => {
                const background = readHexColor(value.hex);
                if (background) {
                  writeDeck(dispatch, updateDeckSlide(deck, slideId, { background }), {
                    historyGroup: gestureGroup(meta, `posta-slide-background-${slideId}`),
                    label: "Change slide background",
                  });
                }
              }}
            />
          </div>
          {slide.settings.background ? (
            <Button
              className={styles.alignEnd}
              onClick={() => writeDeck(dispatch, updateDeckSlide(deck, slideId, { background: null }), { label: "Use default background" })}
              type="button"
              variant="ghost"
            >
              Use default
            </Button>
          ) : null}
        </div>
        <p className={styles.hint}>
          Click text, media, a shape{hasLogo ? " or the logo" : ""} on the slide to edit it. Export saves this slide.
        </p>
      </div>
    );
  }

  // --- Logo -----------------------------------------------------------------
  if (selection.element === "logo") {
    const asset = findUploadedAsset(state.mediaAssets, postaTargets.logo);
    const url = asset ? getPresentationUrl(asset.id) : null;
    const image = url ? getLoadedImage(url) : null;
    const logo = layout.logoFrame
      ?? (image ? getLogoPlacement(frame.width, frame.height, { height: image.naturalHeight, width: image.naturalWidth }, readBrand(values)) : null);
    const remove = () => {
      writeDeck(dispatch, updateDeckSlide(deck, slideId, { logo: false }), { label: "Hide logo on slide" });
      selectSlide();
    };
    return (
      <div className={styles.stack} data-posta-movement="logo">
        <Header deleteLabel="Remove logo from this slide" onDelete={remove} title={`${prefix} · Logo`} />
        {logo ? (
          <PositionSize
            anchor={matchVectorAnchor(logo, frame, margin)}
            onAlign={(anchor) => write({ ...layout, logoFrame: { ...logo, ...placeVector(logo, anchor, frame, margin) } }, "Align logo")}
            onRect={(patch) => {
              // Proportions stay locked: width drives height and vice versa.
              const next = { ...logo, ...clean(patch) };
              if (patch.width !== undefined) next.height = next.width * logo.height / logo.width;
              if (patch.height !== undefined) next.width = next.height * logo.width / logo.height;
              write({ ...layout, logoFrame: next }, "Edit logo frame");
            }}
            rect={logo}
          />
        ) : <p className={styles.hint}>Loading logo…</p>}
      </div>
    );
  }

  // --- Media frame ----------------------------------------------------------
  if (selection.element === "media" && selection.id) {
    const item = layout.mediaFrames?.find((entry) => entry.id === selection.id);
    if (!item) return null;
    const update = (patch: Partial<Rect>, label: string) =>
      write({ ...layout, mediaFrames: layout.mediaFrames?.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry) }, label);
    return (
      <div className={styles.stack} data-posta-movement="media">
        <Header
          deleteLabel="Delete media frame"
          onDelete={() => { write({ ...layout, mediaFrames: layout.mediaFrames?.filter((entry) => entry.id !== item.id) }, "Delete media frame"); selectSlide(); }}
          title={`${prefix} · Media frame`}
        />
        <PositionSize
          anchor={matchVectorAnchor(item, frame, margin)}
          onAlign={(anchor) => update(placeVector(item, anchor, frame, margin), "Align media frame")}
          onRect={(patch) => update(clean(patch), "Edit media frame")}
          rect={item}
        />
      </div>
    );
  }

  // --- A v2.1 slide photo/video (fills the slide; only its crop moves) -------
  if (selection.element === "media") {
    return (
      <div className={styles.stack} data-posta-movement="media">
        <Header
          deleteLabel="Remove media from this slide"
          onDelete={() => { writeDeck(dispatch, updateDeckSlide(deck, slideId, { media: null }), { label: "Remove media" }); selectSlide(); }}
          title={`${prefix} · ${slide.kind === "video" ? "Video" : "Photo"}`}
        />
        <PositionSize anchor={matchMediaAnchor(layout.media)} onAlign={(anchor) => write({ ...layout, media: placeMedia(anchor) }, "Align media")} />
        <p className={styles.hint}>Or drag it on the slide. Raise Zoom to give it room to move.</p>
      </div>
    );
  }

  // --- Shape or icon ---------------------------------------------------------
  if (selection.element === "vector") {
    const vector = layout.vectors?.find((item) => item.id === selection.id);
    if (!vector) return null;
    const kind = vector.kind === "icon" ? "Icon" : "Shape";
    const update = (patch: Partial<Rect>, label: string) =>
      write({ ...layout, vectors: layout.vectors?.map((item) => item.id === vector.id ? { ...item, ...patch } : item) }, label);
    return (
      <div className={styles.stack} data-posta-movement="vector">
        <Header
          deleteLabel={`Delete ${kind.toLowerCase()}`}
          onDelete={() => { write({ ...layout, vectors: layout.vectors?.filter((item) => item.id !== vector.id) }, "Delete element"); selectSlide(); }}
          title={`${prefix} · ${kind} · ${vector.shape.charAt(0).toUpperCase()}${vector.shape.slice(1)}`}
        />
        <PositionSize
          anchor={matchVectorAnchor(vector, frame, margin)}
          onAlign={(anchor) => update(placeVector(vector, anchor, frame, margin), "Align element")}
          onRect={(patch) => update(clean(patch), "Edit element")}
          rect={vector}
        />
      </div>
    );
  }

  // --- Text box ---------------------------------------------------------------
  const box = layout.texts.find((item) => item.id === selection.id);
  if (!box) return null;
  const preview = box.text.trim().split("\n")[0] ?? "";
  return (
    <div className={styles.stack} data-posta-movement="text">
      <Header
        deleteLabel="Delete text"
        onDelete={() => { write(removeTextBox(layout, box.id), "Delete text"); selectSlide(); }}
        title={`${prefix} · Text${preview ? ` · ${preview.length > 28 ? `${preview.slice(0, 28)}…` : preview}` : ""}`}
      />
      <PositionSize
        anchor={matchTextBoxAnchor(box, frame, margin)}
        onAlign={(anchor) => write(updateTextBox(layout, box.id, placeTextBox(box, anchor, frame, margin)), "Align text")}
        onRect={(patch) => write(updateTextBox(layout, box.id, clean(patch)), patch.width !== undefined || patch.height !== undefined ? "Resize text" : "Move text")}
        rect={box}
      />
    </div>
  );
}
