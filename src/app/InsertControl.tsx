// Insert: every way to add something to the selected slide, in one place.
// Text, media and the logo first, then editable vector shapes and Lucide
// icons. Whatever gets added is selected, so Selection shows its controls.

import { createElement, useRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArrowRight, Heart, Home, Image as ImageIcon, Images, Sparkles, Star, Stamp, Type } from "lucide-react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { Button } from "@/toolcraft/ui";

import { newVectorId, type VectorElement } from "../posta/layout";
import { findUploadedAsset, postaTargets, readBrand, updateDeckSlide } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeDeck, writeSelection, writeSlideLayout } from "./layout-commands";
import { chooseMediaFile, setMediaLibraryOpen, slideMediaAssets, useMediaLibraryState } from "./MediaLibrary";
import { logoSection } from "./posta-controls";
import { addTextBox } from "./TypographyControl";
import styles from "./PanelControls.module.css";

const shapeOptions = [
  { label: "Rectangle", preview: styles.rectPreview },
  { label: "Ellipse", preview: styles.ellipsePreview },
  { label: "Triangle", preview: styles.trianglePreview },
  { label: "Line", preview: styles.linePreview },
] as const;

const iconOptions = [
  { component: Star, label: "Star" }, { component: Heart, label: "Heart" },
  { component: Sparkles, label: "Sparkles" }, { component: Home, label: "Home" },
  { component: ArrowRight, label: "Arrow" },
] as const;

function iconSvg(Component: (typeof iconOptions)[number]["component"]): string {
  return renderToStaticMarkup(createElement(Component, { color: "currentColor", size: 24, strokeWidth: 2 }));
}

function AddButton({ children, label, onClick, title }: Readonly<{ children: React.ReactNode; label: string; onClick: () => void; title?: string }>) {
  return <button aria-label={label} className={styles.insertButton} onClick={onClick} title={title ?? label} type="button">{children}</button>;
}

export function InsertControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const coordinator = useToolcraftSourceAssetCoordinator();
  const logoInput = useRef<HTMLInputElement>(null);
  const { busy } = useMediaLibraryState();
  const { deck, layout, layoutValue, slide } = readEditorContext(state);
  if (!slide) return <p className={styles.hint}>Add a slide in Slides to start.</p>;
  const logoAsset = findUploadedAsset(state.mediaAssets, postaTargets.logo);
  const mediaCount = slideMediaAssets(state.mediaAssets).length;

  const insertVector = (shape: string, kind: VectorElement["kind"], svg?: string) => {
    const id = newVectorId();
    const vector: VectorElement = { color: readBrand(state.values).colors.accent, height: 180, id, kind, shape, ...(svg ? { svg } : {}), width: 240, x: Math.round((state.canvas.size.width - 240) / 2), y: Math.round((state.canvas.size.height - 180) / 2) };
    writeSlideLayout(dispatch, layoutValue, slide.id, { ...layout, vectors: [...(layout.vectors ?? []), vector] }, { label: `Insert ${shape}` });
    writeSelection(dispatch, { element: "vector", id, slideId: slide.id });
  };
  const insertLogo = () => {
    if (!logoAsset) { logoInput.current?.click(); return; }
    if (!slide.settings.logo) writeDeck(dispatch, updateDeckSlide(deck, slide.id, { logo: true }), { label: "Show logo" });
    writeSelection(dispatch, { element: "logo", slideId: slide.id });
  };
  const logoOnSlide = !!logoAsset && slide.settings.logo;

  return <div className={styles.stack} data-posta-insert="">
    <div className={styles.addGrid}>
      <AddButton label="Add text" onClick={() => addTextBox(dispatch, state)} title={`Add a text box to slide ${slide.index + 1}`}><Type /><span>Text</span></AddButton>
      <AddButton label="Add media" onClick={() => chooseMediaFile()} title={busy ? "Uploading…" : "Upload images or videos as frames"}><ImageIcon /><span>{busy ? "Uploading…" : "Media"}</span></AddButton>
      <AddButton label={logoAsset ? "Add logo" : "Upload logo"} onClick={insertLogo}
        title={logoAsset ? (logoOnSlide ? "Select the logo on this slide" : "Show the logo on this slide") : "Upload your logo (SVG or PNG)"}>
        <Stamp /><span>Logo</span>
      </AddButton>
    </div>
    <div className={styles.shapeGrid} aria-label="Shapes and icons" role="group">
      {shapeOptions.map(({ label, preview }) => (
        <AddButton key={label} label={`Insert ${label}`} onClick={() => insertVector(label.toLowerCase(), "shape")}><span className={preview} /></AddButton>
      ))}
      {iconOptions.map(({ component: Icon, label }) => (
        <AddButton key={label} label={`Insert ${label}`} onClick={() => insertVector(label.toLowerCase(), "icon", iconSvg(Icon))}><Icon size={18} /></AddButton>
      ))}
    </div>
    <div className={styles.row}>
      <p className={`${styles.hint} ${styles.grow}`}>Adds to slide {slide.index + 1}.</p>
      {mediaCount > 0 ? (
        <Button onClick={() => setMediaLibraryOpen(true)} size="sm" type="button" variant="ghost">
          <Images /> Uploaded media ({mediaCount})
        </Button>
      ) : null}
    </div>
    <input
      accept={logoSection.controls.file.accept}
      aria-label="Upload logo"
      className={styles.hiddenInput}
      onChange={(event) => {
        const files = [...(event.target.files ?? [])].slice(0, 1);
        event.target.value = "";
        if (files.length) void coordinator.importBatch({ files, origin: "panel", target: postaTargets.logo }, logoSection.controls.file);
      }}
      ref={logoInput}
      type="file"
    />
  </div>;
}
