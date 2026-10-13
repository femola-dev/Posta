// Movement: one place to position whatever is selected on the slide, whether
// that is the photo/video or a text box. The 3x3 grid snaps it to the top,
// middle or bottom and left, center or right of the slide's safe margins;
// X/Y/W/H set a text box exactly. Dragging on the canvas does the same.

import { useEffect, useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { AnchorGrid, InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/toolcraft/ui";

import { matchMediaAnchor, matchTextBoxAnchor, placeMedia, placeTextBox, updateTextBox, type Anchor } from "../posta/layout";
import { readBrand } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeSlideLayout } from "./layout-commands";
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

export function MovementControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const values = state.values;
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const slideId = slide?.id ?? null;
  const frame = state.canvas.size;
  const margin = readBrand(values).margin;

  if (!slide || !slideId || !selection) {
    return <p className={styles.hint}>Click a photo, video or text box on a slide to move it.</p>;
  }
  if (selection.element === "slide") {
    return (
      <p className={styles.hint}>
        Slide {slide.index + 1} has no photo or video. Add one in Media, or click a text box to move it.
      </p>
    );
  }

  if (selection.element === "media") {
    const anchor = matchMediaAnchor(layout.media);
    return (
      <div className={styles.stack} data-posta-movement="media">
        <p className={styles.selected}>
          Slide {slide.index + 1} · {slide.kind === "video" ? "Video" : "Photo"}
        </p>
        <AnchorGrid
          name="Align"
          onValueChange={(next) =>
            writeSlideLayout(dispatch, layoutValue, slideId, { ...layout, media: placeMedia(next as Anchor) }, { label: "Align media" })
          }
          value={anchor}
        />
        <p className={styles.hint}>Or drag it on the slide. Raise Zoom in Media to give it room to move.</p>
      </div>
    );
  }

  const box = layout.texts.find((item) => item.id === selection.id)!;
  const update = (patch: Parameters<typeof updateTextBox>[2], label: string) =>
    writeSlideLayout(dispatch, layoutValue, slideId, updateTextBox(layout, box.id, patch), { label });
  const preview = box.text.trim().split("\n")[0] ?? "";
  return (
    <div className={styles.stack} data-posta-movement="text">
      <p className={styles.selected} title={box.text}>
        Slide {slide.index + 1} · Text{preview ? ` · ${preview.length > 28 ? `${preview.slice(0, 28)}…` : preview}` : ""}
      </p>
      <AnchorGrid
        name="Align"
        onValueChange={(next) => update(placeTextBox(box, next as Anchor, frame, margin), "Align text")}
        value={matchTextBoxAnchor(box, frame, margin)}
      />
      <div className={styles.pair}>
        <NumberField ariaLabel="X" label="X" onCommit={(x) => update({ x }, "Move text")} value={box.x} />
        <NumberField ariaLabel="Y" label="Y" onCommit={(y) => update({ y }, "Move text")} value={box.y} />
      </div>
      <div className={styles.pair}>
        <NumberField ariaLabel="Width" label="W" onCommit={(width) => update({ width: Math.max(16, width) }, "Resize text")} value={box.width} />
        <NumberField ariaLabel="Height" label="H" onCommit={(height) => update({ height: Math.max(16, height) }, "Resize text")} value={box.height} />
      </div>
    </div>
  );
}
