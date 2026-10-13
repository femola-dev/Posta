// Typography: fonts and text style in one place. Upload font files here; pick
// a font to drop a new text box on the slide (or restyle the selected one);
// then weight, size, line height, letter spacing, alignment and color.

import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  FoldVertical,
  MoveHorizontal,
  MoveVertical,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import type { ToolcraftControlSchema } from "@/toolcraft/runtime/schema/types";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  StaticSelect,
} from "@/toolcraft/ui";

import { setEditingTextId } from "../posta/editor-ui";
import { describeFontWeight } from "../posta/font-files";
import { fontsTarget, useFontCatalog, type FontFamilyEntry } from "../posta/font-library";
import { inspectInstalledFamily, useInstalledFonts } from "../posta/installed-fonts";
import { FontPicker, type FontChoice } from "./FontPicker";
import {
  createTextBox,
  defaultTextStyle,
  updateTextBox,
  type LineHeight,
  type TextAlignH,
  type TextAlignV,
  type TextBox,
  type TextColorRole,
  type TextStyle,
} from "../posta/layout";
import { readBrand } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeSelection, writeSlideLayout } from "./layout-commands";
import styles from "./PanelControls.module.css";

const fontAccept = ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2";

// The file-drop schema the runtime importer uses for font uploads.
const fontUploadControl = {
  accept: fontAccept,
  applicability: { mode: "always" },
  assetKind: "file",
  defaultValue: null,
  label: "Fonts",
  multiple: true,
  target: fontsTarget,
  type: "fileDrop",
} as const satisfies ToolcraftControlSchema;

const sizePresets = [12, 16, 20, 24, 32, 40, 48, 56, 64, 72, 88, 96, 120, 160, 200];
const systemFaces: FontFamilyEntry["faces"] = [
  { style: "normal", weight: 400 },
  { style: "italic", weight: 400 },
  { style: "normal", weight: 700 },
  { style: "italic", weight: 700 },
];

// Style for the next new text box: the last one edited here.
let lastStyle: TextStyle | null = null;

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

function TextField({
  ariaLabel,
  display,
  icon,
  onCommit,
}: Readonly<{ ariaLabel: string; display: string; icon: React.ReactNode; onCommit: (text: string) => boolean }>) {
  const [draft, setDraft] = useState(display);
  useEffect(() => setDraft(display), [display]);
  const commit = () => {
    if (draft === display) return;
    if (!onCommit(draft)) setDraft(display);
  };
  return (
    <InputGroup>
      <InputGroupAddon>{icon}</InputGroupAddon>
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

function SegmentButtons<T extends string>({
  label,
  onChange,
  options,
  value,
}: Readonly<{
  label: string;
  onChange: (value: T) => void;
  options: readonly Readonly<{ icon: React.ReactNode; label: string; value: T }>[];
  value: T;
}>) {
  return (
    <div aria-label={label} className={styles.segments} role="group">
      {options.map((option) => (
        <Button
          aria-label={option.label}
          aria-pressed={option.value === value}
          key={option.value}
          onClick={() => onChange(option.value)}
          size="icon"
          title={option.label}
          type="button"
          variant={option.value === value ? "secondary" : "ghost"}
        >
          {option.icon}
        </Button>
      ))}
    </div>
  );
}

export function TypographyControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const catalog = useFontCatalog();
  const installed = useInstalledFonts();
  const coordinator = useToolcraftSourceAssetCoordinator();
  const fileInput = useRef<HTMLInputElement | null>(null);
  // Font uploads that should land on the slide as a text box once loaded.
  const pendingUpload = useRef<ReadonlySet<string> | null>(null);

  const values = state.values;
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const slideId = slide?.id ?? null;
  const box = selection?.element === "text" ? (layout.texts.find((item) => item.id === selection.id) ?? null) : null;
  const brand = readBrand(values);

  // The faces a font offers. Installed fonts list every face the Mac has, by
  // its own style name and weight; unknown fonts offer the basic four.
  const basicOptions = (faces: FontFamilyEntry["faces"]): FaceOption[] =>
    faces.map((face) => ({
      face: null,
      label: describeFontWeight(face.weight, face.style),
      style: face.style,
      value: `${face.weight}-${face.style}`,
      weight: face.weight,
      width: 5,
    }));
  const optionsFor = (choice: FontChoice): FaceOption[] => {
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
    return basicOptions(catalog.families.find((entry) => entry.family === choice.family)?.faces ?? systemFaces);
  };
  const faceStyle = (option: FaceOption): Partial<TextStyle> => ({
    fontFace: option.face,
    fontStyle: option.style,
    fontWeight: option.weight,
  });

  const addTextBox = (choice: FontChoice | undefined) => {
    if (!slideId) return;
    const base = box ? styleOf(box) : (lastStyle ?? { ...defaultTextStyle, family: catalog.families[0]?.family ?? null });
    const font = choice ?? { family: base.family, source: base.fontSource };
    if (font.source === "installed" && font.family) void inspectInstalledFamily(font.family);
    const option = closestOption(optionsFor(font), base.fontWeight, base.fontStyle);
    const next = createTextBox(state.canvas.size, brand.margin, {
      ...base,
      ...faceStyle(option),
      family: font.family,
      fontSource: font.family === null ? "uploaded" : font.source,
    });
    writeSlideLayout(dispatch, layoutValue, slideId, { ...layout, texts: [...layout.texts, next] }, { label: "Add text" });
    writeSelection(dispatch, { element: "text", id: next.id, slideId });
    setEditingTextId(next.id);
  };

  // A finished font upload drops a text box in the new font onto the slide.
  useEffect(() => {
    const before = pendingUpload.current;
    if (!before) return;
    const fresh = catalog.files.filter((file) => !before.has(file.assetId));
    if (fresh.length === 0 || fresh.some((file) => file.status === "loading")) return;
    pendingUpload.current = null;
    const family = fresh.find((file) => file.status === "ready")?.info?.family;
    if (family && slideId) {
      if (box) applyStyle({ family, fontFace: null, fontSource: "uploaded" }, "Change font");
      else addTextBox({ family, source: "uploaded" });
    }
  });

  // Read the real weights of the selected box's installed family.
  const inspectFamily = box?.fontSource === "installed" && installed.status === "ready" ? box.family : null;
  useEffect(() => {
    if (inspectFamily) void inspectInstalledFamily(inspectFamily);
  }, [inspectFamily]);

  const applyStyle = (patch: Partial<TextStyle>, label: string) => {
    if (!box || !slideId) return;
    const next = { ...box, ...patch };
    lastStyle = styleOf(next);
    writeSlideLayout(dispatch, layoutValue, slideId, updateTextBox(layout, box.id, patch), { label });
  };

  const upload = (files: File[]) => {
    if (files.length === 0) return;
    pendingUpload.current = new Set(catalog.files.map((file) => file.assetId));
    void coordinator.importBatch({ files, origin: "panel", target: fontsTarget }, fontUploadControl);
  };

  const fontFiles = catalog.files;

  const uploadRow = (
    <div className={styles.row}>
      <Button className={styles.grow} onClick={() => addTextBox(undefined)} disabled={!slideId} type="button" variant="secondary">
        <Plus /> Add text
      </Button>
      <Button className={styles.grow} onClick={() => fileInput.current?.click()} type="button" variant="outline">
        <Upload /> Upload font
      </Button>
      {fontFiles.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button aria-label="Manage font files" size="icon" type="button" variant="ghost" />}>
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {fontFiles.map((file) => (
              <DropdownMenuItem key={file.assetId} onClick={() => dispatch({ mediaId: file.assetId, type: "media.delete" })}>
                <Trash2 /> Remove {file.fileName}
                {file.status === "error" ? " (failed to load)" : ""}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <input
        accept={fontAccept}
        className={styles.hiddenInput}
        data-posta-font-input=""
        multiple
        onChange={(event) => {
          upload([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
        ref={fileInput}
        type="file"
      />
    </div>
  );

  if (!box) {
    return (
      <div className={styles.stack} data-posta-typography="empty">
        <FontPicker
          onPick={(choice) => addTextBox(choice)}
          placeholder="Pick a font to add text"
          uploaded={catalog.families}
          value={null}
        />
        {uploadRow}
        <p className={styles.hint}>
          {slide
            ? `Picking a font adds a text box to slide ${slide.index + 1}. Double-click a text box to type; select one to restyle it.`
            : "Add a slide first; text boxes sit on a slide."}
        </p>
      </div>
    );
  }

  const boxFont: FontChoice = { family: box.family, source: box.fontSource };
  const faceOptions = optionsFor(boxFont);
  const faceValue = box.fontFace ?? `${box.fontWeight}-${box.fontStyle}`;
  const missingFont =
    box.family !== null &&
    (box.fontSource === "installed"
      ? installed.status === "ready" && !installed.families.some((entry) => entry.family === box.family)
      : !catalog.families.some((entry) => entry.family === box.family));

  return (
    <div className={styles.stack} data-posta-typography="text">
      <FontPicker
        onPick={(choice) => {
          if (choice.source === "installed" && choice.family) void inspectInstalledFamily(choice.family);
          const option = closestOption(optionsFor(choice), box.fontWeight, box.fontStyle);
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
        <div className={styles.field}>
          <span className={styles.label}>Line height</span>
          <TextField
            ariaLabel="Line height"
            display={formatLineHeight(box.lineHeight)}
            icon={<MoveVertical />}
            onCommit={(text) => {
              const lineHeight = parseLineHeight(text);
              if (!lineHeight) return false;
              applyStyle({ lineHeight }, "Change line height");
              return true;
            }}
          />
        </div>
        <div className={styles.field}>
          <span className={styles.label}>Letter spacing</span>
          <TextField
            ariaLabel="Letter spacing"
            display={`${Math.round(box.letterSpacing * 10) / 10}%`}
            icon={<MoveHorizontal />}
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
        <span className={styles.label}>Alignment</span>
        <div className={styles.pair}>
          <SegmentButtons<TextAlignH>
            label="Horizontal alignment"
            onChange={(align) => applyStyle({ align }, "Align text")}
            options={[
              { icon: <AlignLeft />, label: "Align left", value: "left" },
              { icon: <AlignCenter />, label: "Align center", value: "center" },
              { icon: <AlignRight />, label: "Align right", value: "right" },
            ]}
            value={box.align}
          />
          <SegmentButtons<TextAlignV>
            label="Vertical alignment"
            onChange={(verticalAlign) => applyStyle({ verticalAlign }, "Align text")}
            options={[
              { icon: <ArrowUpToLine />, label: "Align top", value: "top" },
              { icon: <FoldVertical />, label: "Align middle", value: "middle" },
              { icon: <ArrowDownToLine />, label: "Align bottom", value: "bottom" },
            ]}
            value={box.verticalAlign}
          />
        </div>
      </div>
      <div className={styles.field}>
        <span className={styles.label}>Color</span>
        <div className={styles.segments} role="group" aria-label="Text color">
          {(["light", "dark", "accent"] as const satisfies readonly TextColorRole[]).map((role) => (
            <Button
              aria-pressed={box.color === role}
              key={role}
              onClick={() => applyStyle({ color: role }, "Change text color")}
              type="button"
              variant={box.color === role ? "secondary" : "ghost"}
            >
              <span className={styles.swatch} style={{ background: brand.colors[role] }} />
              {role === "light" ? "Light" : role === "dark" ? "Dark" : "Accent"}
            </Button>
          ))}
        </div>
      </div>
      {uploadRow}
      {missingFont ? (
        <p className={styles.hint}>
          {box.fontSource === "installed"
            ? `This box uses "${box.family}", which isn't installed on this Mac. Pick another font.`
            : `This box uses "${box.family}", which isn't uploaded. Upload it, or pick another font.`}
        </p>
      ) : null}
    </div>
  );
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
    <InputGroup>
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
            <ChevronDown />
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
