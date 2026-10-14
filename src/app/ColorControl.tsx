// The one Color block for whatever is selected: text color, shape and icon
// fill, and logo or media tint. Brand swatches come first; text keeps a brand
// role (Light/Dark/Accent) so it follows the brand colors, everything else
// stores the hex. Logo and media tints can be removed again.

import { useEffect, useState } from "react";
import { HexColorInput, HexColorPicker } from "react-colorful";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button } from "@/toolcraft/ui";

import { isTextColorRole, updateTextBox, updateVector, type SlideLayout, type TextColorRole } from "../posta/layout";
import { readBrand } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeSlideLayout } from "./layout-commands";
import styles from "./PanelControls.module.css";

const roles: readonly Readonly<{ label: string; role: TextColorRole }>[] = [
  { label: "Light", role: "light" },
  { label: "Dark", role: "dark" },
  { label: "Accent", role: "accent" },
];

export function ColorControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const brand = readBrand(state.values);
  const text = selection?.element === "text" ? layout.texts.find((item) => item.id === selection.id) : undefined;
  const vector = selection?.element === "vector" ? layout.vectors?.find((item) => item.id === selection.id) : undefined;
  const mediaFrame = selection?.element === "media" && selection.id ? layout.mediaFrames?.find((item) => item.id === selection.id) : undefined;
  const backgroundMedia = selection?.element === "media" && !selection.id && !!slide?.asset;
  const logo = selection?.element === "logo";
  const tint = mediaFrame ? mediaFrame.tint : backgroundMedia ? layout.mediaTint : logo ? layout.logoTint : undefined;
  const selectedColor = text ? (isTextColorRole(text.color) ? brand.colors[text.color] : text.color) : vector?.color ?? tint;
  const [draft, setDraft] = useState(selectedColor ?? "#ffffff");
  useEffect(() => setDraft(selectedColor ?? "#ffffff"), [selectedColor]);
  if (!slide || !selection || (!text && !vector && !mediaFrame && !backgroundMedia && !logo)) return null;

  const isTint = !text && !vector;
  const write = (next: SlideLayout, label: string) => writeSlideLayout(dispatch, layoutValue, slide.id, next, { label });
  const commit = (color: string, role?: TextColorRole) => {
    setDraft(color);
    if (text) write(updateTextBox(layout, text.id, { color: role ?? (color as `#${string}`) }), "Change text color");
    if (vector) write(updateVector(layout, vector.id, { color }), "Change element color");
    if (mediaFrame) write({ ...layout, mediaFrames: layout.mediaFrames?.map((item) => item.id === mediaFrame.id ? { ...item, tint: color } : item) }, "Tint media frame");
    if (backgroundMedia) write({ ...layout, mediaTint: color }, "Tint slide media");
    if (logo) write({ ...layout, logoTint: color }, "Tint logo");
  };
  const removeTint = () => {
    if (mediaFrame) {
      write({ ...layout, mediaFrames: layout.mediaFrames?.map((item) => {
        if (item.id !== mediaFrame.id) return item;
        const { tint: _removed, ...rest } = item;
        return rest;
      }) }, "Remove media tint");
    }
    if (backgroundMedia) {
      const { mediaTint: _removed, ...rest } = layout;
      write(rest, "Remove media tint");
    }
    if (logo) {
      const { logoTint: _removed, ...rest } = layout;
      write(rest, "Remove logo tint");
    }
  };

  return <div className={`${styles.stack} ${styles.group}`} data-posta-color="">
    <div className={styles.row}>
      <span className={`${styles.groupTitle} ${styles.grow}`}>{isTint ? "Tint" : "Color"}</span>
      {isTint && tint ? <Button onClick={removeTint} size="sm" type="button" variant="ghost">Remove tint</Button> : null}
    </div>
    <div aria-label="Brand colors" className={styles.segments} role="group">
      {roles.map(({ label, role }) => {
        const hex = brand.colors[role];
        const pressed = text ? text.color === role : (selectedColor ?? "").toUpperCase() === hex.toUpperCase();
        return (
          <Button
            aria-pressed={pressed}
            key={role}
            onClick={() => commit(hex, text ? role : undefined)}
            type="button"
            variant={pressed ? "secondary" : "ghost"}
          >
            <span className={styles.swatch} style={{ background: hex }} />
            {label}
          </Button>
        );
      })}
    </div>
    <HexColorPicker className={styles.colorPicker} color={draft} onChange={setDraft} onChangeEnd={commit} />
    <div className={styles.row}>
      <input aria-label="Selected element color" className={styles.colorInput} onChange={(event) => commit(event.target.value)} type="color" value={draft} />
      <HexColorInput aria-label="Hex color" className={styles.hexInput} prefixed color={draft} onChange={setDraft} onBlur={() => { if (draft.toLowerCase() !== (selectedColor ?? "").toLowerCase()) commit(draft); }}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    </div>
    {isTint && !tint ? <p className={styles.hint}>Pick a color to tint the {logo ? "logo" : "media"}.</p> : null}
  </div>;
}
