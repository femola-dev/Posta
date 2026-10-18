// The top of the Selection section. With an element selected (text box,
// media frame, shape, icon or logo) it names it, offers Delete, and holds the
// one Position & size block every kind shares: the Position grid snaps it to
// the slide's safe margins, X/Y/W/H set it exactly, and Alignment lines it up
// with the slide (or a multi-selection with each other) (logos keep their
// proportions). Dragging on the canvas does the same. A shift-click
// multi-selection gets the same block for the group's box: aligning or moving
// it moves every element, W/H scale them together. With no element selected
// it shows the selected slide's own settings.

import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  BringToFront, ChevronDown, ChevronUp, SendToBack, Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { AnchorGrid, Button, ColorOpacity, InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/toolcraft/ui";

import type { MediaFrame } from "../posta/media-frame";
import { alignElements, arrangeLayers, boundsOf, describeRefs, moveElements, orderedElements, removeElements, sameRef, scaleElements, type AlignEdge, type LayerMove } from "../posta/elements";
import {
  matchMediaAnchor,
  matchTextBoxAnchor,
  matchVectorAnchor,
  placeMedia,
  placeTextBox,
  placeVector,
  removeTextBox,
  updateTextBox,
  type Anchor,
  type ElementRef,
  type SlideLayout,
} from "../posta/layout";
import { colorOpacity, readBrand, readHexColor, updateDeckSlide, withColorOpacity } from "../posta/slide-model";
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

const alignButtons: readonly Readonly<{ edge: AlignEdge; icon: React.ReactNode; label: string }>[] = [
  { edge: "left", icon: <AlignStartVertical />, label: "Align left edges" },
  { edge: "center", icon: <AlignCenterVertical />, label: "Align horizontal centers" },
  { edge: "right", icon: <AlignEndVertical />, label: "Align right edges" },
  { edge: "top", icon: <AlignStartHorizontal />, label: "Align top edges" },
  { edge: "middle", icon: <AlignCenterHorizontal />, label: "Align vertical centers" },
  { edge: "bottom", icon: <AlignEndHorizontal />, label: "Align bottom edges" },
];

/**
 * The one Position & size block: the Position grid (the nine spots inside
 * the safe margins) beside X/Y/W/H, then Alignment: one element lines up
 * with the slide's edges or center, several with each other.
 */
function PositionSize({
  anchor,
  onAlign,
  onAlignEdge,
  onRect,
  rect,
}: Readonly<{
  anchor: Anchor | null;
  onAlign: (anchor: Anchor) => void;
  onAlignEdge?: (edge: AlignEdge) => void;
  onRect?: (patch: Partial<Rect>) => void;
  rect?: Rect;
}>) {
  return (
    <>
      <div className={styles.arrange} data-posta-position="">
        <AnchorGrid compact name="Position" onValueChange={(next) => onAlign(next as Anchor)} value={anchor} />
        {rect && onRect ? (
          <div className={styles.pair}>
            {fields.map(({ key, label, name }) => (
              <NumberField ariaLabel={name} key={key} label={label} onCommit={(value) => onRect({ [key]: value })} value={Math.round(rect[key])} />
            ))}
          </div>
        ) : null}
      </div>
      {onAlignEdge ? (
        <div className={styles.field} data-posta-alignment="">
          <span className={styles.label}>Alignment</span>
          <div aria-label="Alignment" className={styles.segments} role="group">
            {alignButtons.map(({ edge, icon, label }) => (
              <Button aria-label={label} key={edge} onClick={() => onAlignEdge(edge)} size="icon" title={label} type="button" variant="ghost">
                {icon}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

const arrangeButtons: readonly Readonly<{ icon: React.ReactNode; label: string; move: LayerMove; shortcut: string }>[] = [
  { icon: <BringToFront />, label: "Bring to front", move: "front", shortcut: "⇧⌘]" },
  { icon: <ChevronUp />, label: "Bring forward", move: "forward", shortcut: "⌘]" },
  { icon: <ChevronDown />, label: "Send backward", move: "backward", shortcut: "⌘[" },
  { icon: <SendToBack />, label: "Send to back", move: "back", shortcut: "⇧⌘[" },
];

/** Stacking order for the selected elements (Cmd+] / Cmd+[ on the canvas). */
function Arrange({ layout, onArrange, refs }: Readonly<{ layout: SlideLayout; onArrange: (move: LayerMove) => void; refs: readonly ElementRef[] }>) {
  const order = orderedElements(layout);
  const positions = refs.map((ref) => order.findIndex((item) => sameRef(item, ref))).filter((index) => index >= 0);
  const atTop = positions.length > 0 && Math.min(...positions) >= order.length - positions.length;
  const atBottom = positions.length > 0 && Math.max(...positions) < positions.length;
  return (
    <div className={styles.field} data-posta-arrange="">
      <span className={styles.label}>Arrange</span>
      <div aria-label="Arrange" className={styles.segments} role="group">
        {arrangeButtons.map(({ icon, label, move, shortcut }) => (
          <Button aria-label={label} disabled={order.length < 2 || (move === "front" || move === "forward" ? atTop : atBottom)}
            key={move} onClick={() => onArrange(move)} size="icon" title={`${label} (${shortcut})`} type="button" variant="ghost">
            {icon}
          </Button>
        ))}
      </div>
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

export function MovementControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const values = state.values;
  const { deck, layout, layoutValue, selection, slide } = readEditorContext(state);
  if (!slide) return <p className={styles.hint}>Add a slide in Slides to start.</p>;
  const slideId = slide.id;
  const frame = state.canvas.size;
  const margin = readBrand(values).margin;
  const write = (next: SlideLayout, label: string) => writeSlideLayout(dispatch, layoutValue, slideId, next, { label });
  const arrange = (refs: readonly ElementRef[]) => <Arrange layout={layout} refs={refs}
    onArrange={(move) => write(arrangeLayers(layout, refs, move), arrangeButtons.find((item) => item.move === move)!.label)} />;
  const selectSlide = () => writeSelection(dispatch, { element: "slide", slideId });
  // Whole pixels (the workspace's pixel grid is only a background), sizes at least 16px.
  const clean = (patch: Partial<Rect>): Partial<Rect> => Object.fromEntries(Object.entries(patch).map(([key, value]) =>
    [key, key === "width" || key === "height" ? Math.max(16, Math.round(value)) : Math.round(value)]));
  const prefix = `Slide ${slide.index + 1}`;
  // Alignment: one element against the slide, several against their group's box.
  const alignTo = (refs: readonly ElementRef[]) => (edge: AlignEdge) => {
    const target = refs.length > 1 ? boundsOf(layout, refs) : { height: frame.height, width: frame.width, x: 0, y: 0 };
    if (target) write(alignElements(layout, refs, edge, target), refs.length > 1 ? "Align elements" : "Align element");
  };

  // --- Nothing on the slide selected: the slide itself --------------------
  if (!selection || selection.element === "slide") {
    return (
      <div className={styles.stack} data-posta-selected-slide={slide.index + 1}>
        <Header title={prefix} />
        <div className={styles.row}>
          <div className={styles.grow}>
            <ColorOpacity
              hex={slide.background.slice(0, 7)}
              opacity={colorOpacity(slide.background)}
              name={`${prefix} background`}
              showLabel
              onValueChange={(value, meta) => {
                const background = readHexColor(withColorOpacity(value.hex, value.opacity));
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
          Click something on the slide to edit it; shift-click to select several. Export PNG and Export MP4 save this slide.
        </p>
      </div>
    );
  }

  // --- Several elements (shift-click) --------------------------------------
  if (selection.element === "multi") {
    const refs = selection.items;
    const bounds = boundsOf(layout, refs);
    if (!bounds) return null;
    const moveTo = (x: number, y: number, label: string) => write(moveElements(layout, refs, x - bounds.x, y - bounds.y), label);
    return (
      <div className={styles.stack} data-posta-movement="multi">
        <Header
          deleteLabel="Delete selected elements"
          onDelete={() => { write(removeElements(layout, refs), "Delete elements"); selectSlide(); }}
          title={`${prefix} · ${describeRefs(refs)}`}
        />
        <PositionSize
          anchor={matchVectorAnchor(bounds, frame, margin)}
          onAlign={(anchor) => {
            const at = placeVector(bounds, anchor, frame, margin);
            moveTo(at.x, at.y, "Position elements");
          }}
          onAlignEdge={alignTo(refs)}
          onRect={(patch) => {
            const next = clean(patch);
            if (next.x !== undefined || next.y !== undefined) {
              moveTo(next.x ?? bounds.x, next.y ?? bounds.y, "Move elements");
              return;
            }
            // W or H scales the whole group, keeping its proportions.
            const factor = next.width !== undefined ? next.width / bounds.width : (next.height ?? bounds.height) / bounds.height;
            write(scaleElements(layout, refs, bounds, { ...bounds, height: bounds.height * factor, width: bounds.width * factor }), "Resize elements");
          }}
          rect={bounds}
        />
        {arrange(refs)}
        <p className={styles.hint}>Shift-click or drag a box on the slide to add elements.</p>
      </div>
    );
  }

  // --- Logo -----------------------------------------------------------------
  if (selection.element === "logo") {
    const logo = layout.logos?.find((item) => item.id === selection.id);
    if (!logo) return null;
    const update = (next: MediaFrame, label: string) =>
      write({ ...layout, logos: layout.logos?.map((item) => (item.id === logo.id ? { ...item, ...next } : item)) }, label);
    return (
      <div className={styles.stack} data-posta-movement="logo">
        <Header
          deleteLabel="Remove logo from this slide"
          onDelete={() => { write(removeElements(layout, [{ element: "logo", id: logo.id }]), "Remove logo"); selectSlide(); }}
          title={`${prefix} · Logo`}
        />
        <PositionSize
          anchor={matchVectorAnchor(logo, frame, margin)}
          onAlign={(anchor) => update({ ...logo, ...placeVector(logo, anchor, frame, margin) }, "Position logo")}
          onAlignEdge={alignTo([{ element: "logo", id: logo.id }])}
          onRect={(patch) => {
            // Proportions stay locked: width drives height and vice versa.
            const next = { ...logo, ...clean(patch) };
            if (patch.width !== undefined) next.height = next.width * logo.height / logo.width;
            if (patch.height !== undefined) next.width = next.height * logo.width / logo.height;
            update(next, "Edit logo frame");
          }}
          rect={logo}
        />
        {arrange([{ element: "logo", id: logo.id }])}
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
          onAlign={(anchor) => update(placeVector(item, anchor, frame, margin), "Position media frame")}
          onAlignEdge={alignTo([{ element: "media", id: item.id }])}
          onRect={(patch) => update(clean(patch), "Edit media frame")}
          rect={item}
        />
        {arrange([{ element: "media", id: item.id }])}
      </div>
    );
  }

  // --- A 1.1.1.0 slide photo/video (fills the slide; only its crop moves) -------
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
    const kind = vector.kind === "icon" ? "Icon" : vector.kind === "svg" ? "SVG" : "Shape";
    // "mdi:heart-outline" → "Heart outline"; shapes and SVG files by name.
    const name = (vector.kind === "icon" ? vector.shape.split(":").pop()! : vector.shape).replace(/[-_]+/gu, " ");
    const update = (patch: Partial<Rect>, label: string) =>
      write({ ...layout, vectors: layout.vectors?.map((item) => item.id === vector.id ? { ...item, ...patch } : item) }, label);
    return (
      <div className={styles.stack} data-posta-movement="vector">
        <Header
          deleteLabel={`Delete ${kind.toLowerCase()}`}
          onDelete={() => { write({ ...layout, vectors: layout.vectors?.filter((item) => item.id !== vector.id) }, "Delete element"); selectSlide(); }}
          title={`${prefix} · ${kind} · ${name.charAt(0).toUpperCase()}${name.slice(1)}`}
        />
        <PositionSize
          anchor={matchVectorAnchor(vector, frame, margin)}
          onAlign={(anchor) => update(placeVector(vector, anchor, frame, margin), "Position element")}
          onAlignEdge={alignTo([{ element: "vector", id: vector.id }])}
          onRect={(patch) => update(clean(patch), "Edit element")}
          rect={vector}
        />
        {arrange([{ element: "vector", id: vector.id }])}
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
        onAlign={(anchor) => write(updateTextBox(layout, box.id, placeTextBox(box, anchor, frame, margin)), "Position text")}
        onAlignEdge={alignTo([{ element: "text", id: box.id }])}
        onRect={(patch) => write(updateTextBox(layout, box.id, clean(patch)), patch.width !== undefined || patch.height !== undefined ? "Resize text" : "Move text")}
        rect={box}
      />
      {arrange([{ element: "text", id: box.id }])}
    </div>
  );
}
