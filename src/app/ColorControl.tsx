// The one Color block for whatever is selected (one element or a shift-click
// multi-selection): text color, shape and icon fill, and logo or media tint. Brand swatches come first; text keeps a brand
// role (Light/Dark/Accent) so it follows the brand colors, everything else
// stores the hex. Logo and media tints can be removed again. Below them sits
// Toolcraft's own color picker, open inline (color area, hue, HEX/HSL/RGB),
// and an eyedropper that samples any color on screen.

import { Pipette } from "lucide-react";
import { useRef, useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, Slider, StyleGuideColorPicker } from "@/toolcraft/ui";

import { opacityKey, selectionRefs } from "../posta/elements";
import { isTextColorRole, updateTextBox, updateVector, type ElementRef, type SlideLayout, type TextColorRole } from "../posta/layout";
import { readBrand, readHexColor } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeSlideLayout } from "./layout-commands";
import styles from "./PanelControls.module.css";

type EyeDropperWindow = Window & { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } };

/**
 * The eyedropper where the browser has none: the next click on a slide reads
 * that pixel of its preview canvas. Resolves null for a click elsewhere or
 * Escape.
 */
function pickFromSlides(): Promise<string | null> {
  return new Promise((resolve) => {
    document.documentElement.dataset.postaPicking = "";
    const finish = (hex: string | null) => {
      delete document.documentElement.dataset.postaPicking;
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      resolve(hex);
    };
    const onDown = (event: PointerEvent) => {
      // The pick is the whole click: nothing underneath reacts to it.
      event.preventDefault();
      event.stopPropagation();
      finish(sampleSlides(event.clientX, event.clientY));
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      finish(null);
    };
    // After the click that started picking has finished.
    setTimeout(() => {
      window.addEventListener("pointerdown", onDown, true);
      window.addEventListener("keydown", onKey, true);
    });
  });
}

function sampleSlides(x: number, y: number): string | null {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>("[data-posta-slide] canvas")) {
    const box = canvas.getBoundingClientRect();
    if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) continue;
    try {
      const pixel = canvas.getContext("2d")?.getImageData(
        Math.floor(((x - box.left) / box.width) * canvas.width),
        Math.floor(((y - box.top) / box.height) * canvas.height),
        1,
        1,
      ).data;
      if (!pixel) return null;
      return `#${[pixel[0]!, pixel[1]!, pixel[2]!].map((value) => value.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    } catch {
      return null;
    }
  }
  return null;
}

/** "#rrggbb" from the eyedropper, which some browsers report as rgb(…). */
export function eyedropperHex(value: string): string | null {
  const hex = readHexColor(value);
  if (hex) return hex;
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/iu.exec(value);
  return rgb ? `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`.toUpperCase() : null;
}

let gestureCounter = 0;

const roles: readonly Readonly<{ label: string; role: TextColorRole }>[] = [
  { label: "Light", role: "light" },
  { label: "Dark", role: "dark" },
  { label: "Accent", role: "accent" },
];

export function ColorControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  // One drag in the picker is one undo step; it ends when the picker commits.
  const gesture = useRef(`posta-color-${gestureCounter}`);
  const [picking, setPicking] = useState(false);
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const brand = readBrand(state.values);
  // Everything selected that has a color: one element, or a multi-selection.
  const refs = selectionRefs(selection);
  const has = (element: ElementRef["element"], id: string) => refs.some((ref) => ref.element === element && ref.id === id);
  const texts = layout.texts.filter((item) => has("text", item.id));
  const vectors = (layout.vectors ?? []).filter((item) => has("vector", item.id));
  const frames = (layout.mediaFrames ?? []).filter((item) => has("media", item.id));
  const logos = (layout.logos ?? []).filter((item) => has("logo", item.id));
  const backgroundMedia = selection?.element === "media" && !selection.id && !!slide?.asset;
  const tints = [...frames.map((item) => item.tint), ...logos.map((item) => item.tint), ...(backgroundMedia ? [layout.mediaTint] : [])];
  const tint = tints.find((value) => value !== undefined);
  const firstText = texts[0];
  const selectedColor = firstText ? (isTextColorRole(firstText.color) ? brand.colors[firstText.color] : firstText.color) : vectors[0]?.color ?? tint;
  if (!slide || (texts.length === 0 && vectors.length === 0 && frames.length === 0 && logos.length === 0 && !backgroundMedia)) return null;

  // Only media and logos selected: their color is a tint.
  const isTint = texts.length === 0 && vectors.length === 0;
  const write = (next: SlideLayout, label: string, historyGroup?: string) =>
    writeSlideLayout(dispatch, layoutValue, slide.id, next, { historyGroup, label });
  const tinted = <T extends { id: string; tint?: string }>(items: readonly T[] | undefined, chosen: readonly T[], color: string | null): T[] | undefined =>
    items?.map((item) => {
      if (!chosen.some((entry) => entry.id === item.id)) return item;
      if (color) return { ...item, tint: color };
      const { tint: _removed, ...rest } = item;
      return rest as T;
    });
  // One write for every selected element. One drag in the picker merges into
  // one undo step (historyGroup).
  const commit = (color: string, role?: TextColorRole, historyGroup?: string) => {
    let next: SlideLayout = layout;
    for (const text of texts) next = updateTextBox(next, text.id, { color: role ?? (color as `#${string}`) });
    for (const vector of vectors) next = updateVector(next, vector.id, { color });
    next = {
      ...next,
      ...(frames.length > 0 ? { mediaFrames: tinted(next.mediaFrames, frames, color) } : {}),
      ...(logos.length > 0 ? { logos: tinted(next.logos, logos, color) } : {}),
      ...(backgroundMedia ? { mediaTint: color } : {}),
    };
    write(next, refs.length > 1 ? "Change colors" : texts.length > 0 ? "Change text color" : isTint ? "Tint" : "Change element color", historyGroup);
  };
  const removeTint = () => {
    let next: SlideLayout = {
      ...layout,
      ...(frames.length > 0 ? { mediaFrames: tinted(layout.mediaFrames, frames, null) } : {}),
      ...(logos.length > 0 ? { logos: tinted(layout.logos, logos, null) } : {}),
    };
    if (backgroundMedia) {
      const { mediaTint: _removed, ...rest } = next;
      next = rest;
    }
    write(next, "Remove tint");
  };
  const logoOnly = isTint && frames.length === 0 && !backgroundMedia;
  const eyedropper = typeof window !== "undefined" ? (window as EyeDropperWindow).EyeDropper : undefined;
  // Chromium's eyedropper samples any pixel on screen. Safari and Firefox have
  // none: there the next click samples the slides instead. Escape cancels.
  const pickFromScreen = () => {
    if (picking) return;
    setPicking(true);
    if (eyedropper) {
      new eyedropper().open().then(
        ({ sRGBHex }) => {
          const hex = eyedropperHex(sRGBHex);
          if (hex) commit(hex);
        },
        () => undefined,
      ).finally(() => setPicking(false));
      return;
    }
    void pickFromSlides().then((hex) => {
      if (hex) commit(hex);
    }).finally(() => setPicking(false));
  };

  return <div className={`${styles.stack} ${styles.group}`} data-posta-color="">
    <div className={styles.row}>
      <span className={`${styles.groupTitle} ${styles.grow}`}>{isTint ? "Tint" : "Color"}</span>
      {isTint && tint ? <Button onClick={removeTint} size="sm" type="button" variant="ghost">Remove tint</Button> : null}
      <Button
        aria-label={eyedropper ? "Pick a color from the screen" : "Pick a color from a slide"}
        aria-pressed={picking}
        onClick={pickFromScreen}
        size="icon-sm"
        title={eyedropper ? "Pick a color from anywhere on screen" : "Click a slide to pick a color from it (Escape cancels)"}
        type="button"
        variant={picking ? "secondary" : "ghost"}
      >
        <Pipette />
      </Button>
    </div>
    <div aria-label="Brand colors" className={styles.segments} role="group">
      {roles.map(({ label, role }) => {
        const hex = brand.colors[role];
        const pressed = firstText ? texts.every((item) => item.color === role) : (selectedColor ?? "").toUpperCase() === hex.toUpperCase();
        return (
          <Button
            aria-pressed={pressed}
            key={role}
            onClick={() => commit(hex, role)}
            type="button"
            variant={pressed ? "secondary" : "ghost"}
          >
            <span className={styles.swatch} style={{ background: hex }} />
            {label}
          </Button>
        );
      })}
    </div>
    <Slider name="Opacity" min={0} max={100} step={1} unit="%"
      value={Math.round((layout.opacity?.[refs[0] ? opacityKey(refs[0]) : "media:background"] ?? 1) * 100)}
      onValueChange={(value, meta) => write({ ...layout, opacity: { ...layout.opacity,
        ...Object.fromEntries((refs.length ? refs.map(opacityKey) : ["media:background"]).map(key => [key, value / 100]))
      } }, "Change opacity", gestureGroup(meta, "posta-opacity"))} />
    <div className={styles.inlinePicker} data-posta-color-picker="">
      <StyleGuideColorPicker
        defaultFormatMode="hex"
        hexInputLabel={isTint ? "Tint color hex" : "Color hex"}
        hueLabel={isTint ? "Tint hue" : "Color hue"}
        onChange={(value) => {
          const hex = readHexColor(value);
          if (hex) commit(hex, undefined, gesture.current);
        }}
        onCommit={() => {
          gestureCounter += 1;
          gesture.current = `posta-color-${gestureCounter}`;
        }}
        // A wide, short color area so the hue bar and HEX field stay in view.
        surfaceClassName="!aspect-auto h-40"
        surfaceLabel={isTint ? "Tint saturation and brightness" : "Color saturation and brightness"}
        value={selectedColor ?? "#FFFFFF"}
      />
    </div>
    {isTint && !tint ? <p className={styles.hint}>Pick a color to tint the {logoOnly ? (logos.length > 1 ? "logos" : "logo") : "media"}.</p> : null}
  </div>;
}
