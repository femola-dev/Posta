// Slides: pick the Instagram format (sizes every slide), how many slides, and
// their backgrounds. All slides show side by side on the canvas.

import { Minus, Plus } from "lucide-react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, Color, Segmented, Switch } from "@/toolcraft/ui";

import {
  maxSlides,
  readHexColor,
  setSlideCount,
  slideFormats,
  updateDeckSlide,
  type SlideFormat,
} from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeDeck, writeSelection } from "./layout-commands";
import { NumberField } from "./MovementControl";
import styles from "./PanelControls.module.css";

const formatOrder: readonly SlideFormat[] = ["reel", "story", "carousel"];

export function SlidesControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { deck, slide, slides } = readEditorContext(state);
  const size = state.canvas.size;

  const chooseFormat = (format: SlideFormat) => {
    const { height, width } = slideFormats[format];
    if (size.width !== width || size.height !== height) {
      dispatch({ size: { height, unit: "px", width }, type: "canvas.setSize" });
    }
    if (deck.format !== format) writeDeck(dispatch, { ...deck, format }, { label: "Change format" });
    dispatch({ type: "canvas.center" });
  };

  const setCount = (count: number) => {
    const next = setSlideCount(deck, count);
    if (next === deck) return;
    writeDeck(dispatch, next, { label: "Change slide count" });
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
      <p className={styles.hint}>
        {sizeMatches(deck.format)
          ? `${size.width} × ${size.height} px, Instagram's ${slideFormats[deck.format].label.toLowerCase()} size.`
          : `${size.width} × ${size.height} px (custom size). Pick a format to reset it.`}
      </p>

      <div className={styles.field}>
        <span className={styles.label}>Number of slides</span>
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

      <Color
        hex={deck.background}
        name="Background"
        showLabel
        onValueChange={(value, meta) => {
          const background = readHexColor(value.hex);
          if (background) writeDeck(dispatch, { ...deck, background }, { historyGroup: gestureGroup(meta, "posta-deck-background"), label: "Change background" });
        }}
      />

      {slide ? (
        <div className={styles.stack} data-posta-selected-slide={slide.index + 1}>
          <div className={styles.row}>
            <div className={styles.grow}>
              <Color
                hex={slide.background}
                name={`Slide ${slide.index + 1} background`}
                showLabel
                onValueChange={(value, meta) => {
                  const background = readHexColor(value.hex);
                  if (background) {
                    writeDeck(dispatch, updateDeckSlide(deck, slide.id, { background }), {
                      historyGroup: gestureGroup(meta, `posta-slide-background-${slide.id}`),
                      label: "Change slide background",
                    });
                  }
                }}
              />
            </div>
            {slide.settings.background ? (
              <Button
                className={styles.alignEnd}
                onClick={() => writeDeck(dispatch, updateDeckSlide(deck, slide.id, { background: null }), { label: "Use default background" })}
                type="button"
                variant="ghost"
              >
                Use default
              </Button>
            ) : null}
          </div>
          <Switch
            checked={slide.settings.logo}
            name="Logo on this slide"
            onCheckedChange={(logo) => writeDeck(dispatch, updateDeckSlide(deck, slide.id, { logo }), { label: "Toggle logo" })}
          />
        </div>
      ) : null}
    </div>
  );
}
