// Slides: pick the Instagram format (sizes every slide), how many slides, and
// the default background. All slides show side by side on the canvas. A
// slide's own background is in Selection (MovementControl.tsx).

import { Minus, Plus } from "lucide-react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, ColorOpacity, Segmented } from "@/toolcraft/ui";

import {
  colorOpacity,
  maxSlides,
  readHexColor,
  setSlideCount,
  slideFormats,
  type SlideFormat,
  withColorOpacity,
} from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeDeck, writeSelection } from "./layout-commands";
import { fitWholeDeckNext } from "./canvas-fit";
import { NumberField } from "./MovementControl";
import styles from "./PanelControls.module.css";

const formatOrder: readonly SlideFormat[] = ["reel", "story", "carousel", "custom"];

export function SlidesControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { deck, slide, slides } = readEditorContext(state);
  const size = state.canvas.size;

  const chooseFormat = (format: SlideFormat) => {
    const { height, width } = slideFormats[format];
    if (format !== "custom" && (size.width !== width || size.height !== height)) {
      // applySettings (not setSize) so Settings' aspect ratio and size fields
      // follow the format instead of showing the previous ratio.
      dispatch({ label: "Change format", mode: state.canvas.mode, size: { height, unit: "px", width }, type: "canvas.applySettings" });
    }
    if (deck.format !== format) writeDeck(dispatch, { ...deck, format }, { label: "Change format" });
    fitWholeDeckNext();
    dispatch({ type: "canvas.center" });
  };

  const setCount = (count: number) => {
    const next = setSlideCount(deck, count);
    if (next === deck) return;
    writeDeck(dispatch, next, { label: "Change slide count" });
    fitWholeDeckNext();
    dispatch({ type: "canvas.center" });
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
            fitWholeDeckNext(); dispatch({ type: "canvas.center" });
          }} />
        </label>)}
      </div> : null}
      <p className={styles.hint}>
        {deck.format !== "custom" && sizeMatches(deck.format)
          ? `${size.width} × ${size.height} px, Instagram's ${slideFormats[deck.format].label.toLowerCase()} size.`
          : `${size.width} × ${size.height} px (custom size).`}
      </p>

      <p className={styles.hint}>Click a slide label to select it; Shift-click labels to select several. Export GIF uses selected slides, or all slides when none are selected. Delete removes selected slides.</p>
      {/* Slide count and the default background share one row. */}
      <div className={styles.slidesRow}>
        <div className={styles.field}>
          <span className={`${styles.label} ${styles.nowrap}`}>Number of slides</span>
          <div className={styles.stepper}>
            <Button
              aria-label="Fewer slides"
              disabled={slides.length <= 1}
              onClick={() => setCount(slides.length - 1)}
              size="icon"
              type="button"
              variant="outline"
            >
              <Minus />
            </Button>
            <NumberField ariaLabel="Number of slides" onCommit={setCount} value={slides.length} />
            <Button
              aria-label="More slides"
              disabled={slides.length >= maxSlides}
              onClick={() => setCount(slides.length + 1)}
              size="icon"
              type="button"
              variant="outline"
            >
              <Plus />
            </Button>
          </div>
        </div>

        <ColorOpacity
          hex={deck.background.slice(0, 7)}
          opacity={colorOpacity(deck.background)}
          name="Background"
          showLabel
          onValueChange={(value, meta) => {
            const background = readHexColor(withColorOpacity(value.hex, value.opacity));
            if (background) writeDeck(dispatch, { ...deck, background }, { historyGroup: gestureGroup(meta, "posta-deck-background"), label: "Change background" });
          }}
        />
      </div>
    </div>
  );
}
