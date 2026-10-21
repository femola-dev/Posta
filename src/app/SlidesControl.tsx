// Slides: pick the Instagram format (sizes every slide), how many slides, and
// the selected slide's background, with an option to apply it to all slides.
// All slides show side by side on the canvas. Lowering the
// count asks first when the slides it would remove hold anything; each
// slide's own ⋯ menu (SlideLabel.tsx) duplicates, inserts, moves or deletes it.

import { useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, ColorOpacity, PanelAssetIcon, Segmented } from "@/toolcraft/ui";

import {
  colorOpacity,
  maxSlides,
  postaTargets,
  readHexColor,
  setSlideCount,
  slideFormats,
  updateDeckSlide,
  type SlideFormat,
  withColorOpacity,
} from "../posta/slide-model";
import { deleteSlides, slideHasContent } from "../posta/deck-ops";
import { readEditorContext } from "./editor-context";
import { applyDeckEdit } from "./slide-commands";
import { gestureGroup, writeDeck, writeSelection } from "./layout-commands";
import { NumberField } from "./MovementControl";
import styles from "./PanelControls.module.css";
import minusIcon from "./panel-icons/minus-large.svg";
import plusIcon from "./panel-icons/plus-large.svg";

const formatOrder: readonly SlideFormat[] = ["reel", "story", "carousel", "custom"];

// A carousel has slides; Reels and Stories laid out side by side are separate posts.
const countLabels: Readonly<Record<SlideFormat, { label: string; unit: string }>> = {
  carousel: { label: "Number of slides", unit: "slide" },
  custom: { label: "Number of slides", unit: "slide" },
  reel: { label: "Reels side by side", unit: "reel" },
  story: { label: "Stories in sequence", unit: "story" },
};

export function SlidesControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { deck, slide, slides } = readEditorContext(state);
  const size = state.canvas.size;
  // A lower count that would delete slides with content waits for a yes.
  const [pending, setPending] = useState<number | null>(null);
  const counting = countLabels[deck.format];

  const chooseFormat = (format: SlideFormat) => {
    const { height, width } = slideFormats[format];
    if (format !== "custom" && (size.width !== width || size.height !== height)) {
      // applySettings (not setSize) so Settings' aspect ratio and size fields
      // follow the format instead of showing the previous ratio.
      dispatch({ label: "Change format", mode: state.canvas.mode, size: { height, unit: "px", width }, type: "canvas.applySettings" });
    }
    if (deck.format !== format) writeDeck(dispatch, { ...deck, format }, { label: "Change format" });
    dispatch({ type: "canvas.center", wholeDeck: true });
  };

  const setCount = (count: number, confirmed = false) => {
    const next = setSlideCount(deck, count);
    if (next === deck) return;
    const removed = deck.slides.filter((item) => !next.slides.some((kept) => kept.id === item.id));
    const layoutValue = state.values[postaTargets.layout];
    if (removed.length && !confirmed && removed.some((item) => slideHasContent(deck, layoutValue, item.id))) {
      setPending(next.slides.length);
      return;
    }
    setPending(null);
    if (removed.length) {
      // Their layouts go too, in the same undo step.
      const edit = deleteSlides(deck, layoutValue, removed.map((item) => item.id));
      if (edit) applyDeckEdit(dispatch, { ...edit, selectId: slide && next.slides.some((item) => item.id === slide.id) ? slide.id : next.slides.at(-1)!.id }, "Change slide count");
      return;
    }
    // The view stays put: a new slide appears to the right without re-zooming.
    writeDeck(dispatch, next, { label: "Change slide count" });
    // Keep the selection on a slide that still exists.
    if (slide && !next.slides.some((item) => item.id === slide.id)) {
      writeSelection(dispatch, { element: "slide", slideId: next.slides.at(-1)!.id });
    }
  };

  const sizeMatches = (format: SlideFormat) =>
    size.width === slideFormats[format].width && size.height === slideFormats[format].height;

  return (
    <div className={styles.stack} data-posta-slides="">
      <Segmented
        name="Format"
        onValueChange={(value) => chooseFormat(value as SlideFormat)}
        options={formatOrder.map((format) => ({ label: slideFormats[format].label, value: format }))}
        value={deck.format}
      />
      {deck.format === "custom" ? <div className={styles.row}>
        {(["width", "height"] as const).map(axis => <label className={styles.field} key={axis}>
          <span className={styles.label}>{axis === "width" ? "Width (px)" : "Height (px)"}</span>
          <NumberField ariaLabel={`Slide ${axis}`} value={size[axis]} onCommit={value => {
            const next = Math.round(Math.min(8192, Math.max(16, value)));
            if (!Number.isFinite(next)) return;
            dispatch({ type: "canvas.applySettings", label: "Resize slides", mode: "finite", size: { ...size, [axis]: next, unit: "px" } });
            dispatch({ type: "canvas.center", wholeDeck: true });
          }} />
        </label>)}
      </div> : null}
      <p className={styles.hint}>
        {deck.format !== "custom" && sizeMatches(deck.format)
          ? `Instagram ${slideFormats[deck.format].label.toLowerCase()} : ${size.width} × ${size.height} px`
          : `Custom : ${size.width} × ${size.height} px`}
      </p>

      {pending !== null ? (
        <div className={styles.confirm} data-posta-count-warning="" role="alert">
          <p className={styles.hint}>
            {(() => {
              const numbers = deck.slides.slice(pending).flatMap((item, offset) =>
                slideHasContent(deck, state.values[postaTargets.layout], item.id) ? [pending + offset + 1] : []);
              return `${counting.unit === "slide" ? "Slide" : counting.unit === "reel" ? "Reel" : "Story"}${numbers.length > 1 ? "s" : ""} ${numbers.join(", ")} ${numbers.length > 1 ? "have" : "has"} content. Delete ${deck.slides.length - pending > 1 ? `the last ${deck.slides.length - pending}` : "the last one"}?`;
            })()}
          </p>
          <div className={styles.row}>
            <Button onClick={() => setCount(pending, true)} size="sm" type="button" variant="destructive">Delete</Button>
            <Button onClick={() => setPending(null)} size="sm" type="button" variant="ghost">Keep them</Button>
          </div>
        </div>
      ) : null}

      {/* Slide count and the selected slide's background share one row. */}
      <div className={styles.slidesRow}>
        <div className={styles.field}>
          <span className={`${styles.label} ${styles.nowrap}`}>{counting.label}</span>
          {/* The design's stepper: raised − and + keys in one track. */}
          <div className={styles.stepper}>
            <button
              aria-label="Fewer slides"
              className={styles.raisedKey}
              disabled={slides.length <= 1}
              onClick={() => setCount(slides.length - 1)}
              type="button"
            >
              <PanelAssetIcon size={16} src={minusIcon} />
            </button>
            <NumberField ariaLabel="Number of slides" onCommit={(count) => setCount(count)} value={slides.length} />
            <button
              aria-label="More slides"
              className={styles.raisedKey}
              disabled={slides.length >= maxSlides}
              onClick={() => setCount(slides.length + 1)}
              type="button"
            >
              <PanelAssetIcon size={16} src={plusIcon} />
            </button>
          </div>
        </div>

        {/* The selected slide's background; each slide can have its own. */}
        {slide ? (
          <ColorOpacity
            hex={slide.background.slice(0, 7)}
            opacity={colorOpacity(slide.background)}
            name={`Slide ${slide.index + 1} background`}
            showLabel
            onValueChange={(value, meta) => {
              const background = readHexColor(withColorOpacity(value.hex, value.opacity));
              if (background) {
                writeDeck(dispatch, updateDeckSlide(deck, slide.id, { background }), {
                  historyGroup: gestureGroup(meta, `posta-slide-background-${slide.id}`),
                  label: "Change slide background",
                });
              }
            }}
          />
        ) : null}
      </div>
      {slide && slides.some((item) => item.background !== slide.background) ? (
        <Button
          className={styles.alignEnd}
          onClick={() => writeDeck(dispatch, {
            ...deck,
            background: slide.background,
            slides: deck.slides.map((item) => (item.background ? { ...item, background: null } : item)),
          }, { label: "Apply background to all slides" })}
          size="sm"
          type="button"
          variant="ghost"
        >
          Apply to all slides
        </Button>
      ) : null}
    </div>
  );
}
