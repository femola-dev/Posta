// Text inspector: "Format text" in Selection when a text box is selected
// (the Figma panel design): font, weight, size, line height, letter spacing
// and alignment. Color lives in the shared Color block (ColorControl.tsx),
// with the text Effect under it (TextEffectControl, here); font files live
// in Insert > Brand (BrandKit.tsx). `addTextBox` is shared with Insert > Text and font
// uploads.

import { useEffect, useRef, useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import type { ToolcraftCommand, ToolcraftState } from "@/toolcraft/runtime/state/types";
import {
  ColorOpacity,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  ControlFieldLabel,
  Field,
  PanelAssetIcon,
  StaticSelect,
  ToggleGroup,
  ToggleGroupItem,
} from "@/toolcraft/ui";

import { setEditingTextId } from "../posta/editor-ui";
import { describeFontWeight } from "../posta/font-files";
import { getFontCatalog, type FontFamilyEntry } from "../posta/font-library";
import { useFontCatalog } from "./editor-hooks";
import { getInstalledFonts, inspectInstalledFamily, useInstalledFonts, type InstalledFontsState } from "../posta/installed-fonts";
import { FontPicker, type FontChoice } from "./FontPicker";
import { describeMissingFont, missingFontReason } from "./missing-fonts";
import { selectionRefs } from "../posta/elements";
import {
  createTextBox,
  defaultTextStyle,
  updateTextBox,
  type LineHeight,
  type TextAlignH,
  type TextAlignV,
  type TextBox,
  defaultTextEffect,
  outlineWidthRange,
  textEffectOrder,
  withTextEffect,
  type TextEffect,
  type TextStyle,
  textEffectDefaults,
} from "../posta/layout";
import { colorOpacity, readBrand, readHexColor, withColorOpacity } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { gestureGroup, writeSelection, writeSlideLayout } from "./layout-commands";
import { hugsText, refitTextBox, whenTextFontReady } from "./text-fit";
import styles from "./PanelControls.module.css";
import letterSpacingIcon from "./panel-icons/letter-spacing.svg?raw";
import lineHeightIcon from "./panel-icons/line-height.svg?raw";
import sizePresetsChevron from "./panel-icons/size-presets-chevron.svg?raw";
import alignBottomIcon from "./panel-icons/text-align-bottom.svg?raw";
import alignCenterIcon from "./panel-icons/text-align-center.svg?raw";
import alignLeftIcon from "./panel-icons/text-align-left.svg?raw";
import alignMiddleIcon from "./panel-icons/text-align-middle.svg?raw";
import alignRightIcon from "./panel-icons/text-align-right.svg?raw";
import alignTopIcon from "./panel-icons/text-align-top.svg?raw";
import trashIcon from "./panel-icons/trash-can.svg?raw";
import weightChevron from "./panel-icons/weight-chevron.svg?raw";

const sizePresets = [12, 16, 20, 24, 32, 40, 48, 56, 64, 72, 88, 96, 120, 160, 200];
const systemFaces: FontFamilyEntry["faces"] = [
  { style: "normal", weight: 400 },
  { style: "italic", weight: 400 },
  { style: "normal", weight: 700 },
  { style: "italic", weight: 700 },
];

// Style for the next new text box: the last one edited here.
let lastStyle: TextStyle | null = null;

// Changes that alter how much room the text takes, so the box is refitted.
const metricKeys: readonly (keyof TextStyle)[] = ["family", "fontFace", "fontSize", "fontSource", "fontStyle", "fontWeight", "letterSpacing", "lineHeight"];
let styleChangeCounter = 0;

function styleOf(box: TextBox): TextStyle {
  const { align, color, family, fontFace, fontSize, fontSource, fontStyle, fontWeight, letterSpacing, lineHeight, verticalAlign } = box;
  return { align, color, family, fontFace, fontSize, fontSource, fontStyle, fontWeight, letterSpacing, lineHeight, verticalAlign };
}

/** One entry in the Weight menu. Installed fonts list every face by its own name. */
type FaceOption = Readonly<{
  face: string | null;
  label: string;
  style: "normal" | "italic";
  value: string;
  weight: number;
  width: number;
}>;

/** The face closest to the current one: same width first, then style, then weight. */
function closestOption(options: readonly FaceOption[], weight: number, style: "normal" | "italic", width = 5): FaceOption {
  const score = (option: FaceOption) =>
    Math.abs(option.width - width) * 10_000 + (option.style === style ? 0 : 1_000) + Math.abs(option.weight - weight);
  return options.reduce((best, option) => (score(option) < score(best) ? option : best), options[0]!);
}

export function formatLineHeight(value: LineHeight): string {
  if (value.unit === "auto") return "Auto";
  if (value.unit === "percent") return `${Math.round(value.value * 10) / 10}%`;
  return String(Math.round(value.value * 10) / 10);
}

/** "Auto", "120%" or a pixel value like "72". */
export function parseLineHeight(input: string): LineHeight | null {
  const text = input.trim().toLowerCase();
  if (text === "" || text === "auto") return { unit: "auto" };
  const number = Number.parseFloat(text);
  if (!Number.isFinite(number) || number <= 0) return null;
  return text.endsWith("%") ? { unit: "percent", value: number } : { unit: "px", value: number };
}

// The faces a font offers. Installed fonts list every face the Mac has, by
// its own style name and weight; unknown fonts offer the basic four.
function basicOptions(faces: FontFamilyEntry["faces"]): FaceOption[] {
  return faces.map((face) => ({
    face: null,
    label: describeFontWeight(face.weight, face.style),
    style: face.style,
    value: `${face.weight}-${face.style}`,
    weight: face.weight,
    width: 5,
  }));
}

function optionsFor(choice: FontChoice, uploaded: readonly FontFamilyEntry[], installed: InstalledFontsState): FaceOption[] {
  if (choice.family === null) return basicOptions(systemFaces);
  if (choice.source === "installed") {
    const entry = installed.families.find((item) => item.family === choice.family);
    if (!entry) return basicOptions(systemFaces);
    return entry.faces.map((face) => ({
      face: face.postscriptName,
      label: `${face.styleName} · ${face.weight}`,
      style: face.style,
      value: face.postscriptName,
      weight: face.weight,
      width: face.width,
    }));
  }
  return basicOptions(uploaded.find((entry) => entry.family === choice.family)?.faces ?? systemFaces);
}

function faceStyle(option: FaceOption): Partial<TextStyle> {
  return { fontFace: option.face, fontStyle: option.style, fontWeight: option.weight };
}

/**
 * Adds a text box to the selected slide and starts typing into it. Without a
 * font choice it reuses the selected box's style, then the last style edited,
 * then the first uploaded (brand) font.
 */
export function addTextBox(dispatch: React.Dispatch<ToolcraftCommand>, state: ToolcraftState, choice?: FontChoice): void {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  if (!slide) return;
  const catalog = getFontCatalog();
  const box = selection?.element === "text" ? layout.texts.find((item) => item.id === selection.id) : undefined;
  const base = box ? styleOf(box) : (lastStyle ?? { ...defaultTextStyle, family: catalog.families.find((entry) => !entry.bundled)?.family ?? null });
  const font = choice ?? { family: base.family, source: base.fontSource };
  if (font.source === "installed" && font.family) void inspectInstalledFamily(font.family);
  const option = closestOption(optionsFor(font, catalog.families, getInstalledFonts()), base.fontWeight, base.fontStyle);
  const next = createTextBox(state.canvas.size, readBrand(state.values).margin, {
    ...base,
    ...faceStyle(option),
    family: font.family,
    fontSource: font.family === null ? "uploaded" : font.source,
  });
  writeSlideLayout(dispatch, layoutValue, slide.id, { ...layout, texts: [...layout.texts, next] }, { label: "Add text" });
  writeSelection(dispatch, { element: "text", id: next.id, slideId: slide.id });
  setEditingTextId(next.id);
}

/** Applies a font to the selected text boxes (font uploads use it too). */
export function applyFontToSelection(dispatch: React.Dispatch<ToolcraftCommand>, state: ToolcraftState, family: string): boolean {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const textIds = selectionRefs(selection).filter((ref) => ref.element === "text").map((ref) => ref.id);
  const boxes = layout.texts.filter((item) => textIds.includes(item.id));
  if (!slide || boxes.length === 0) return false;
  const patch = { family, fontFace: null, fontSource: "uploaded" as const };
  lastStyle = styleOf({ ...boxes[0]!, ...patch });
  let next = layout;
  for (const item of boxes) next = updateTextBox(next, item.id, patch);
  writeSlideLayout(dispatch, layoutValue, slide.id, next, { label: "Change font" });
  return true;
}

function TextField({
  ariaLabel,
  display,
  icon,
  onCommit,
}: Readonly<{ ariaLabel: string; display: string; icon: string; onCommit: (text: string) => boolean }>) {
  const [draft, setDraft] = useState(display);
  useEffect(() => setDraft(display), [display]);
  const commit = () => {
    if (draft === display) return;
    if (!onCommit(draft)) setDraft(display);
  };
  return (
    <InputGroup>
      <InputGroupAddon><PanelAssetIcon size={14} src={icon} /></InputGroupAddon>
      <InputGroupInput
        aria-label={ariaLabel}
        onBlur={commit}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(display);
        }}
        value={draft}
      />
    </InputGroup>
  );
}

/** Three of the design's 28 px icon keys; the chosen one sits on a light fill. */
function SegmentButtons<T extends string>({
  label,
  onChange,
  options,
  value,
}: Readonly<{
  label: string;
  onChange: (value: T) => void;
  options: readonly Readonly<{ icon: string; label: string; value: T }>[];
  value: T;
}>) {
  return (
    <div aria-label={label} className={styles.alignRow3} role="group">
      {options.map((option) => (
        <button
          aria-label={option.label}
          aria-pressed={option.value === value}
          className={styles.iconKey}
          key={option.value}
          onClick={() => onChange(option.value)}
          title={option.label}
          type="button"
        >
          <PanelAssetIcon size={14} src={option.icon} />
        </button>
      ))}
    </div>
  );
}

export function TypographyControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const catalog = useFontCatalog();
  const installed = useInstalledFonts();
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const slideId = slide?.id ?? null;
  // Every selected text box (one, or several from a shift-click selection);
  // the controls show the first and change them all.
  const textIds = selectionRefs(selection).filter((ref) => ref.element === "text").map((ref) => ref.id);
  const boxes = layout.texts.filter((item) => textIds.includes(item.id));
  // With nothing on the slide selected, Selection still shows these controls,
  // disabled, for a default text box: the section is never empty.
  const placeholder = selectionRefs(selection).length === 0;
  const box = boxes[0] ?? (placeholder ? { ...createTextBox(state.canvas.size, 0, defaultTextStyle, ""), id: "posta-placeholder-text" } : null);

  // Read the real weights of the selected box's installed family.
  const inspectFamily = box?.fontSource === "installed" && installed.status === "ready" ? box.family : null;
  useEffect(() => {
    if (inspectFamily) void inspectInstalledFamily(inspectFamily);
  }, [inspectFamily]);

  // The newest state, for the refit that runs once a new font has loaded.
  const latestState = useRef(state);
  latestState.current = state;

  if (!box || !slideId) return null;

  const applyStyle = (patch: Partial<TextStyle>, label: string) => {
    lastStyle = styleOf({ ...box, ...patch });
    let next = layout;
    for (const item of boxes) next = updateTextBox(next, item.id, patch);
    if (!metricKeys.some((key) => key in patch)) {
      writeSlideLayout(dispatch, layoutValue, slideId, next, { label });
      return;
    }
    // Resize the boxes to the new text in the same undo step, measured once
    // the new font is ready (an installed font loads the first time it's used).
    const frame = state.canvas.size;
    const hugged = new Set(boxes.filter((item) => hugsText(item, frame)).map((item) => item.id));
    const historyGroup = `text-style-${(styleChangeCounter += 1)}`;
    writeSlideLayout(dispatch, layoutValue, slideId, next, { historyGroup, label });
    const restyled = next.texts.filter((item) => textIds.includes(item.id));
    void Promise.all(restyled.map(whenTextFontReady)).then(() => {
      const current = readEditorContext(latestState.current);
      if (current.slide?.id !== slideId) return;
      let fitted = current.layout;
      for (const item of current.layout.texts) {
        const before = restyled.find((other) => other.id === item.id);
        // Skip boxes changed again meanwhile.
        if (!before || metricKeys.some((key) => JSON.stringify(item[key]) !== JSON.stringify(before[key]))) continue;
        const size = refitTextBox(item, hugged.has(item.id), latestState.current.canvas.size);
        if (size) fitted = updateTextBox(fitted, item.id, size);
      }
      if (fitted !== current.layout) writeSlideLayout(dispatch, current.layoutValue, slideId, fitted, { historyGroup, label });
    });
  };

  const boxFont: FontChoice = { family: box.family, source: box.fontSource };
  const faceOptions = optionsFor(boxFont, catalog.families, installed);
  const faceValue = box.fontFace ?? `${box.fontWeight}-${box.fontStyle}`;
  const missingFont = missingFontReason(box, catalog, installed);

  const content = (
    <div className={`${styles.stack} ${styles.formatText}`} data-posta-typography={placeholder ? "placeholder" : "text"}>
      <span className={styles.subTitle}>{boxes.length > 1 ? `Format text · ${boxes.length} boxes` : "Format text"}</span>
      <FontPicker
        onPick={(choice) => {
          if (choice.source === "installed" && choice.family) void inspectInstalledFamily(choice.family);
          const option = closestOption(optionsFor(choice, catalog.families, installed), box.fontWeight, box.fontStyle);
          applyStyle(
            { ...faceStyle(option), family: choice.family, fontSource: choice.family === null ? "uploaded" : choice.source },
            "Change font",
          );
        }}
        placeholder="Pick a font"
        uploaded={catalog.families}
        value={boxFont}
      />
      <div className={styles.pair}>
        <StaticSelect
          ariaLabel="Weight"
          chevronSrc={weightChevron}
          onValueChange={(value) => {
            const option = faceOptions.find((item) => item.value === value);
            if (option) applyStyle(faceStyle(option), "Change weight");
          }}
          options={faceOptions.map(({ label, value }) => ({ label, value }))}
          unlistedValueLabel={describeFontWeight(box.fontWeight, box.fontStyle)}
          value={faceOptions.some((option) => option.value === faceValue) ? faceValue : ""}
        />
        <SizeField onCommit={(fontSize) => applyStyle({ fontSize }, "Change size")} value={box.fontSize} />
      </div>
      <div className={styles.pair}>
        <div className={`${styles.field} ${styles.softField}`}>
          <span className={styles.textLabel}>Line height</span>
          <TextField
            ariaLabel="Line height"
            display={formatLineHeight(box.lineHeight)}
            icon={lineHeightIcon}
            onCommit={(text) => {
              const lineHeight = parseLineHeight(text);
              if (!lineHeight) return false;
              applyStyle({ lineHeight }, "Change line height");
              return true;
            }}
          />
        </div>
        <div className={`${styles.field} ${styles.softField}`}>
          <span className={styles.textLabel}>Letter spacing</span>
          <TextField
            ariaLabel="Letter spacing"
            display={`${Math.round(box.letterSpacing * 10) / 10}%`}
            icon={letterSpacingIcon}
            onCommit={(text) => {
              const letterSpacing = Number.parseFloat(text);
              if (!Number.isFinite(letterSpacing)) return false;
              applyStyle({ letterSpacing }, "Change letter spacing");
              return true;
            }}
          />
        </div>
      </div>
      <div className={styles.field}>
        <span className={styles.textLabel}>Alignment</span>
        <div className={styles.pair}>
          <SegmentButtons<TextAlignH>
            label="Horizontal alignment"
            onChange={(align) => applyStyle({ align }, "Align text")}
            options={[
              { icon: alignLeftIcon, label: "Align left", value: "left" },
              { icon: alignCenterIcon, label: "Align center", value: "center" },
              { icon: alignRightIcon, label: "Align right", value: "right" },
            ]}
            value={box.align}
          />
          <SegmentButtons<TextAlignV>
            label="Vertical alignment"
            onChange={(verticalAlign) => applyStyle({ verticalAlign }, "Align text")}
            options={[
              { icon: alignTopIcon, label: "Align top", value: "top" },
              { icon: alignMiddleIcon, label: "Align middle", value: "middle" },
              { icon: alignBottomIcon, label: "Align bottom", value: "bottom" },
            ]}
            value={box.verticalAlign}
          />
        </div>
      </div>
      {missingFont && box.family ? (
        <p className={styles.warning} data-posta-missing-font="" role="status">
          {describeMissingFont(box.family, missingFont)}
        </p>
      ) : null}
    </div>
  );
  return placeholder ? <fieldset aria-label="Text formatting (select a text box to use it)" className={styles.placeholderSet} disabled>{content}</fieldset> : content;
}

function SizeField({ onCommit, value }: Readonly<{ onCommit: (value: number) => void; value: number }>) {
  const shown = String(Math.round(value * 10) / 10);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = () => {
    const parsed = Number.parseFloat(draft);
    if (Number.isFinite(parsed) && parsed >= 4 && parsed !== value) onCommit(Math.min(1000, parsed));
    else setDraft(shown);
  };
  return (
    <InputGroup className={styles.sizeField}>
      <InputGroupInput
        aria-label="Font size"
        inputMode="decimal"
        onBlur={commit}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(shown);
        }}
        value={draft}
      />
      <InputGroupAddon align="inline-end">
        <DropdownMenu>
          <DropdownMenuTrigger render={<InputGroupButton aria-label="Font size presets" size="icon-xs" />}>
            <PanelAssetIcon size={14} src={sizePresetsChevron} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {sizePresets.map((size) => (
              <DropdownMenuItem key={size} onClick={() => onCommit(size)}>
                {size}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </InputGroupAddon>
    </InputGroup>
  );
}

/**
 * The text effects, under the color in Selection (ColorControl.tsx renders
 * them, as the Figma panel design orders them). Shadow, Outline and Highlight
 * can be on together; None removes them all. Each effect on shows its color
 * and opacity and a trash key that removes just that effect; Outline also
 * has its width in slide pixels.
 */
export function TextEffectControl({ dispatch, state }: Pick<ToolcraftCustomControlRendererProps, "dispatch" | "state">) {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const textIds = selectionRefs(selection).filter((ref) => ref.element === "text").map((ref) => ref.id);
  const boxes = layout.texts.filter((item) => textIds.includes(item.id));
  const box = boxes[0];
  if (!box || !slide) return null;
  const slideId = slide.id;
  const effects = box.effects ?? {};
  const active = textEffectOrder.filter((effect) => effects[effect]);
  const write = (change: (item: TextBox) => TextBox, label: string, historyGroup?: string) => {
    const next = { ...layout, texts: layout.texts.map((entry) => (textIds.includes(entry.id) ? change(entry) : entry)) };
    writeSlideLayout(dispatch, layoutValue, slideId, next, { ...(historyGroup ? { historyGroup } : {}), label });
  };
  const setActive = (pressed: readonly string[]) => {
    if (pressed.includes("none") && active.length > 0) {
      write((item) => textEffectOrder.reduce((next, effect) => withTextEffect(next, effect, null), item), "Remove text effects");
      return;
    }
    const wanted = textEffectOrder.filter((effect) => pressed.includes(effect));
    write((item) => textEffectOrder.reduce((next, effect) => {
      const has = Boolean(next.effects?.[effect]);
      if (wanted.includes(effect) === has) return next;
      return withTextEffect(next, effect, has ? null : defaultTextEffect(effect, next.fontSize));
    }, item), "Change text effects");
  };
  const labels: Readonly<Record<TextEffect, string>> = { highlight: "Highlight", outline: "Outline", shadow: "Shadow" };
  return (
    <div className={styles.effectBlock} data-posta-text-effect="">
      <Field className="min-w-0 gap-2">
        <ControlFieldLabel>Effect</ControlFieldLabel>
        <ToggleGroup
          aria-label="Effect"
          className="w-full"
          multiple
          onValueChange={(pressed) => setActive(pressed)}
          value={active.length > 0 ? [...active] : ["none"]}
          variant="outline"
        >
          {(["none", ...textEffectOrder] as const).map((value) => (
            <ToggleGroupItem aria-label={value === "none" ? "None" : labels[value]} className="min-w-0 flex-1" key={value} value={value}>
              {value === "none" ? "None" : labels[value]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      {active.map((effect) => {
        const current = effects[effect]!;
        return (
          <div className={styles.effectColorRow} data-posta-text-effect-row={effect} key={effect}>
            <div className={styles.grow}>
              <ColorOpacity
                hex={current.color.slice(0, 7)}
                name={`${labels[effect]} color`}
                onValueChange={(value, meta) => {
                  // The opacity is the color's alpha: a shadow's softness.
                  const color = readHexColor(withColorOpacity(value.hex, value.opacity));
                  if (!color) return;
                  write(
                    (item) => withTextEffect(item, effect, { ...(item.effects?.[effect] ?? defaultTextEffect(effect, item.fontSize)), color }),
                    `Change ${effect} color`,
                    gestureGroup(meta, `text-${effect}-color-${slideId}`),
                  );
                }}
                opacity={colorOpacity(current.color)}
                showLabel
              />
            </div>
            {effect === "outline" && effects.outline ? (
              <OutlineWidthField
                onCommit={(width) => write(
                  (item) => withTextEffect(item, "outline", { color: item.effects?.outline?.color ?? textEffectDefaults.outline, width }),
                  "Change outline width",
                )}
                value={effects.outline.width}
              />
            ) : null}
            <button
              aria-label={`Remove ${effect}`}
              className={styles.trashKey}
              onClick={() => write((item) => withTextEffect(item, effect, null), `Remove ${effect}`)}
              title={`Remove ${effect}`}
              type="button"
            >
              <PanelAssetIcon size={14} src={trashIcon} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** The outline's width in slide pixels: how far it reaches outside the letters. */
function OutlineWidthField({ onCommit, value }: Readonly<{ onCommit: (value: number) => void; value: number }>) {
  const shown = String(value);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = () => {
    const parsed = Math.round(Number.parseFloat(draft));
    if (Number.isFinite(parsed) && parsed !== value) onCommit(Math.min(outlineWidthRange.max, Math.max(outlineWidthRange.min, parsed)));
    else setDraft(shown);
  };
  return (
    <InputGroup className={styles.outlineWidth}>
      <InputGroupInput
        aria-label="Outline width"
        inputMode="numeric"
        onBlur={commit}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(shown);
        }}
        value={draft}
      />
      <InputGroupAddon align="inline-end">px</InputGroupAddon>
    </InputGroup>
  );
}
