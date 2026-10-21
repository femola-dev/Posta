// Insert: every way to add something to the selected slide, in one track of
// tiles (the Figma panel design's icons): Text, Media, Shapes, Icons and Brand. Shapes (with a
// custom SVG upload), Icons (searched on Iconify) and Brand open glass
// popovers. Whatever gets added is selected, and the
// Selection section opens for it (EditorHosts.tsx).

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { FileUp, Images } from "lucide-react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button, PanelAssetIcon, Popover, PopoverContent, PopoverTrigger } from "@/toolcraft/ui";

import { cleanSvgFile, maxSvgBytes, svgAspect } from "../posta/iconify";
import { newVectorId, type VectorElement } from "../posta/layout";
import { readBrand } from "../posta/slide-model";
import { BrandPanel } from "./BrandKit";
import { readEditorContext } from "./editor-context";
import { IconPicker } from "./IconPicker";
import { writeSelection, writeSlideLayout } from "./layout-commands";
import { chooseMediaFile, setMediaLibraryOpen, slideMediaAssets, useMediaLibraryState } from "./MediaLibrary";
import { onInsertPopoverRequest } from "./insert-requests";
import { addTextBox } from "./TypographyControl";
import styles from "./PanelControls.module.css";
import brandIcon from "./panel-icons/subscription-tick.svg";
import iconsIcon from "./panel-icons/shapes-plus-x-square-circle.svg";
import mediaIcon from "./panel-icons/multi-media.svg";
import shapesIcon from "./panel-icons/playground.svg";
import textIcon from "./panel-icons/text-highlight.svg";

const shapeOptions = [
  { label: "Rectangle", preview: styles.rectPreview },
  { label: "Ellipse", preview: styles.ellipsePreview },
  { label: "Triangle", preview: styles.trianglePreview },
  { label: "Line", preview: styles.linePreview },
] as const;

type TileProps = Readonly<{ icon: string; label: string; title: string }>;

/** One Insert tile: the design's 16 px icon over its label; raised on hover or while its popover is open. */
function tile({ icon, label, title }: TileProps, rest: Readonly<Record<string, unknown>> = {}) {
  return (
    <button aria-label={title} className={styles.insertTile} title={title} type="button" {...rest}>
      <PanelAssetIcon size={16} src={icon} />
      <span>{label}</span>
    </button>
  );
}

// The popovers open beside the panel, level with the Insert row, so they never
// cover the panel itself.
function InsertPopover({ anchor, children, onOpenChange, open, trigger, width }: Readonly<{
  anchor: RefObject<HTMLDivElement | null>;
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  trigger: TileProps;
  width: number;
}>) {
  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <PopoverTrigger render={tile(trigger)} />
      <PopoverContent align="start" anchor={anchor} className={`toolcraft-panel-surface ${styles.glassPopover}`} side="left" sideOffset={24} style={{ width }}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function InsertControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { busy } = useMediaLibraryState();
  const [open, setOpen] = useState<"shapes" | "icons" | "brand" | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const svgInput = useRef<HTMLInputElement>(null);
  const [svgError, setSvgError] = useState<string | null>(null);
  // Safari doesn't focus a clicked button, so after a drag out of a popover
  // focus may sit outside it: Escape closes it from anywhere.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  // The empty-slide card's "Upload your logo & fonts" opens Brand.
  useEffect(() => onInsertPopoverRequest((name) => {
    bar.current?.scrollIntoView({ block: "nearest" });
    setOpen(name);
  }), []);
  const { layout, layoutValue, slide } = readEditorContext(state);
  if (!slide) return <p className={styles.hint}>Add a slide in Slides to start.</p>;
  const mediaCount = slideMediaAssets(state.mediaAssets).length;
  const toggle = (name: NonNullable<typeof open>) => (next: boolean) => setOpen(next ? name : null);

  // Shapes start 240×180; icons and SVG files keep their own proportions.
  const insertVector = (shape: string, kind: VectorElement["kind"], svg?: string) => {
    const id = newVectorId();
    const aspect = svg ? svgAspect(svg) : 240 / 180;
    const width = svg ? Math.round(aspect >= 1 ? 240 : 240 * aspect) : 240;
    const height = svg ? Math.round(aspect >= 1 ? 240 / aspect : 240) : 180;
    const vector: VectorElement = { color: readBrand(state.values).colors.accent, height, id, kind, shape, ...(svg ? { svg } : {}), width, x: Math.round((state.canvas.size.width - width) / 2), y: Math.round((state.canvas.size.height - height) / 2) };
    writeSlideLayout(dispatch, layoutValue, slide.id, { ...layout, vectors: [...(layout.vectors ?? []), vector] }, { label: `Insert ${shape}` });
    writeSelection(dispatch, { element: "vector", id, slideId: slide.id });
    setOpen(null);
  };

  const insertSvgFile = async (file: File) => {
    setSvgError(null);
    if (file.size > maxSvgBytes) {
      setSvgError(`"${file.name}" is over ${Math.round(maxSvgBytes / 1000)} KB. Simplify it or export it smaller.`);
      return;
    }
    const svg = cleanSvgFile(await file.text());
    if (!svg) {
      setSvgError(`"${file.name}" isn't an SVG file.`);
      return;
    }
    insertVector(file.name.replace(/\.svg$/iu, ""), "svg", svg);
  };

  return <div className={styles.stack} data-posta-insert="">
    <div aria-label="Insert" className={styles.insertBar} ref={bar} role="group">
      {tile({ icon: textIcon, label: "Text", title: "Add text" }, { onClick: () => addTextBox(dispatch, state) })}
      {tile({ icon: mediaIcon, label: busy ? "Uploading…" : "Media", title: "Add media" }, { onClick: () => chooseMediaFile() })}
      <InsertPopover anchor={bar} onOpenChange={toggle("shapes")} open={open === "shapes"} trigger={{ icon: shapesIcon, label: "Shapes", title: "Shapes" }} width={232}>
        <div aria-label="Shapes" className={styles.shapeGrid} role="group">
          {shapeOptions.map(({ label, preview }) => (
            <Button aria-label={`Insert ${label}`} className={styles.pickTile} key={label} onClick={() => insertVector(label.toLowerCase(), "shape")} title={label} type="button" variant="ghost">
              <span className={preview} />
              <span>{label}</span>
            </Button>
          ))}
          <Button aria-label="Custom SVG" className={`${styles.pickTile} ${styles.wideTile}`} onClick={() => svgInput.current?.click()} title="Upload an SVG file as a shape" type="button" variant="outline">
            <FileUp />
            <span>Custom SVG</span>
          </Button>
        </div>
        {svgError ? <p className={styles.error} role="alert">{svgError}</p> : (
          <p className={styles.hint}>Custom SVG keeps its own colors; parts drawn in currentColor follow the color picker.</p>
        )}
      </InsertPopover>
      <InsertPopover anchor={bar} onOpenChange={toggle("icons")} open={open === "icons"} trigger={{ icon: iconsIcon, label: "Icons", title: "Icons" }} width={300}>
        <IconPicker onPick={(full, svg) => insertVector(full, "icon", svg)} />
      </InsertPopover>
      <InsertPopover anchor={bar} onOpenChange={toggle("brand")} open={open === "brand"} trigger={{ icon: brandIcon, label: "Brand", title: "Brand: logo and fonts" }} width={272}>
        <BrandPanel dispatch={dispatch} state={state} />
      </InsertPopover>
    </div>
    <input
      accept=".svg,image/svg+xml"
      aria-label="Upload SVG"
      className={styles.hiddenInput}
      data-posta-svg-input=""
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void insertSvgFile(file);
      }}
      ref={svgInput}
      type="file"
    />
    {/* The design shows the tiles alone; the library link appears once there is media. */}
    {mediaCount > 0 ? (
      <div className={styles.row}>
        <Button onClick={() => setMediaLibraryOpen(true)} size="sm" type="button" variant="ghost">
          <Images /> Uploaded media ({mediaCount})
        </Button>
      </div>
    ) : null}
  </div>;
}
