// The one Color block for whatever is selected (one element or a shift-click
// multi-selection): text color, shape and icon fill, and logo or media tint,
// as the Figma panel design draws it: a swatch, the hex and an opacity (the
// element's opacity). The swatch opens Toolcraft's color picker beside the
// panel (color-picker-popover.tsx). Logo and media tints can be removed
// again. A selected text box's Effect sits under its color.

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, ColorOpacity } from "@/toolcraft/ui";

import { opacityKey, selectionRefs } from "../posta/elements";
import { isTextColorRole, updateTextBox, updateVector, type ElementRef, type SlideLayout, type TextColorRole } from "../posta/layout";
import { readBrand, readHexColor } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeSlideLayout } from "./layout-commands";
import { TextEffectControl } from "./TypographyControl";
import styles from "./PanelControls.module.css";

export function ColorControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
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
  const opacityKeys = refs.length ? refs.map(opacityKey) : ["media:background"];
  const opacity = Math.round((layout.opacity?.[opacityKeys[0]!] ?? 1) * 100);
  const hex = (selectedColor ?? "#FFFFFF").slice(0, 7);

  return <div className={`${styles.stack} ${styles.colorBlock}`} data-posta-color="">
    <div className={styles.row}>
      <div className={styles.grow}>
        <ColorOpacity
          hex={hex}
          name={isTint ? "Tint" : "Color Picker"}
          onValueChange={(value, meta) => {
            const group = gestureGroup(meta, "posta-color");
            if (value.opacity !== opacity) {
              write({ ...layout, opacity: { ...layout.opacity, ...Object.fromEntries(opacityKeys.map((key) => [key, value.opacity / 100])) } }, "Change opacity", group);
              return;
            }
            const next = readHexColor(value.hex);
            if (next && next.toUpperCase() !== hex.toUpperCase()) commit(next, undefined, group);
          }}
          opacity={opacity}
          showLabel
        />
      </div>
      {isTint && tint ? <Button className={styles.alignEnd} onClick={removeTint} size="sm" type="button" variant="ghost">Remove tint</Button> : null}
    </div>
    {isTint && !tint ? <p className={styles.hint}>Pick a color to tint the {logoOnly ? (logos.length > 1 ? "logos" : "logo") : "media"}.</p> : null}
    {texts.length > 0 ? <TextEffectControl dispatch={dispatch} state={state} /> : null}
  </div>;
}
