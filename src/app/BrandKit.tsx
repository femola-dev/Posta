// The brand kit: any number of logo files and the brand font files, shared by
// every slide. Insert > Brand opens BrandPanel in a popover: drag a logo onto
// a slide (or click it to add it to the selected slide). The file inputs and the
// "use the font once it has loaded" step live in BrandUploadsHost, which is
// always mounted (EditorHosts.tsx), so an upload still finishes after the
// popover closes.

import { Plus, Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef } from "react";

import { useToolcraftDispatch, useToolcraftMediaPresentationUrls, type ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import type { ToolcraftControlSchema } from "@/toolcraft/runtime/schema/types";
import { Button } from "@/toolcraft/ui";

import { fontsTarget } from "../posta/font-library";
import { useFontCatalog } from "./editor-hooks";
import { readSlideLayout, withSlideLayout } from "../posta/layout";
import { postaTargets, readDeck, type MediaAsset } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { logoDragType, placeLogo } from "./logo-placement";
import { insertSection } from "./posta-controls";
import { chooseFontFiles, registerFontChooser } from "./font-upload";
import { addTextBox, applyFontToSelection } from "./TypographyControl";
import styles from "./PanelControls.module.css";

const fontAccept = ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2";

// The file-drop schemas the runtime importer uses: the logo's hidden slot in
// Insert, and the fonts' upload slot (no panel control).
const logoUploadControl = insertSection.controls.logoFile;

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

// The host registers its file choosers; callers run them synchronously inside
// a click so the browser still treats it as a user gesture.
let logoChooser: (() => void) | null = null;

export function chooseLogoFile(): void {
  logoChooser?.();
}

export function BrandUploadsHost() {
  const coordinator = useToolcraftSourceAssetCoordinator();
  const dispatch = useToolcraftDispatch();
  const store = useToolcraftStore();
  const catalog = useFontCatalog();
  const logoInput = useRef<HTMLInputElement>(null);
  const fontInput = useRef<HTMLInputElement>(null);
  // Font uploads that should land on the slide as a text box once loaded.
  const pendingFonts = useRef<ReadonlySet<string> | null>(null);

  useEffect(() => {
    logoChooser = () => logoInput.current?.click();
    registerFontChooser(() => fontInput.current?.click());
    return () => {
      logoChooser = null;
      registerFontChooser(null);
    };
  }, []);

  // A finished font upload restyles the selected text box, or drops a new
  // text box in that font onto the selected slide.
  useEffect(() => {
    const before = pendingFonts.current;
    if (!before) return;
    const fresh = catalog.files.filter((file) => !before.has(file.assetId));
    if (fresh.length === 0 || fresh.some((file) => file.status === "loading")) return;
    pendingFonts.current = null;
    const family = fresh.find((file) => file.status === "ready")?.info?.family;
    if (!family) return;
    const state = store.getState();
    if (!applyFontToSelection(dispatch, state, family)) addTextBox(dispatch, state, { family, source: "uploaded" });
  });

  return (
    <>
      <input
        accept={logoUploadControl.accept}
        aria-label="Upload logo"
        className={styles.hiddenInput}
        data-posta-logo-input=""
        multiple
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void coordinator.importBatch({ files, origin: "panel", target: postaTargets.logo }, logoUploadControl);
        }}
        ref={logoInput}
        type="file"
      />
      <input
        accept={fontAccept}
        aria-label="Upload font"
        className={styles.hiddenInput}
        data-posta-font-input=""
        multiple
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length === 0) return;
          pendingFonts.current = new Set(catalog.files.map((file) => file.assetId));
          void coordinator.importBatch({ files, origin: "panel", target: fontsTarget }, fontUploadControl);
        }}
        ref={fontInput}
        type="file"
      />
    </>
  );
}

export function logoAssets(mediaAssets: readonly MediaAsset[]): MediaAsset[] {
  return mediaAssets.filter((asset) => asset.sourceTarget === postaTargets.logo && asset.lifecycle !== "unavailable");
}

/** Insert > Brand: the logo files (drag onto a slide, click to add, remove) and the brand fonts. */
export function BrandPanel({ dispatch, state }: Pick<ToolcraftCustomControlRendererProps, "dispatch" | "state">) {
  const catalog = useFontCatalog();
  const store = useToolcraftStore();
  const logos = logoAssets(state.mediaAssets as readonly MediaAsset[]);
  const urls = useToolcraftMediaPresentationUrls(state.mediaAssets);
  const { slide } = readEditorContext(state);

  // Removing a logo file also removes it from every slide it was placed on.
  const removeLogo = (assetId: string) => {
    let layoutValue: unknown = state.values[postaTargets.layout];
    for (const item of readDeck(state.values, state.mediaAssets as readonly MediaAsset[]).slides) {
      const layout = readSlideLayout(layoutValue, item.id);
      if (layout.logos?.some((logo) => logo.assetId === assetId)) {
        layoutValue = withSlideLayout(layoutValue, item.id, { ...layout, logos: layout.logos.filter((logo) => logo.assetId !== assetId) });
      }
    }
    if (layoutValue !== state.values[postaTargets.layout]) {
      dispatch({ label: "Remove logo", target: postaTargets.layout, type: "controls.setValue", value: layoutValue });
    }
    dispatch({ mediaId: assetId, type: "media.delete" });
  };

  return (
    <div className={styles.stack} data-posta-brand="">
      <div className={styles.stack}>
        <span className={styles.groupTitle}>Logos</span>
        {logos.length > 0 ? (
          <ul aria-label="Brand logos" className={styles.logoGrid}>
            {logos.map((asset) => {
              const url = urls.get(asset.id);
              return (
                <li className={styles.logoTile} key={asset.id}>
                  <button
                    aria-label={`Add ${asset.fileName}${slide ? ` to slide ${slide.index + 1}` : ""}`}
                    className={styles.logoThumb}
                    draggable
                    onClick={() => { if (slide) void placeLogo(dispatch, store.getState, asset.id, slide.id); }}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(logoDragType, asset.id);
                      event.dataTransfer.effectAllowed = "copy";
                    }}
                    title={`${asset.fileName}: drag onto a slide, or click to add it to slide ${(slide?.index ?? 0) + 1}`}
                    type="button"
                  >
                    {url ? <img alt="" draggable={false} src={url} /> : null}
                  </button>
                  <Button
                    aria-label={`Remove ${asset.fileName}`}
                    className={styles.logoRemove}
                    onClick={() => removeLogo(asset.id)}
                    size="icon-xs"
                    title={`Remove ${asset.fileName} from the brand kit and every slide`}
                    type="button"
                    variant="secondary"
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
            <li>
              <button aria-label="Upload logos" className={`${styles.logoThumb} ${styles.logoAdd}`} onClick={chooseLogoFile} title="Upload logos" type="button">
                <Plus />
              </button>
            </li>
          </ul>
        ) : (
          <Button onClick={chooseLogoFile} type="button" variant="outline">
            <Upload /> Upload logos
          </Button>
        )}
        <p className={styles.hint}>
          {logos.length > 0
            ? "Drag a logo onto any slide, or click it to add it to the selected slide."
            : "Upload as many as you like. SVG stays sharp at any size; PNG works too, keep it transparent."}
        </p>
      </div>

      <div className={`${styles.stack} ${styles.group}`}>
        <span className={styles.groupTitle}>Fonts</span>
        {catalog.files.length > 0 ? (
          <ul aria-label="Uploaded fonts" className={styles.fileList}>
            {catalog.files.map((file) => (
              <li className={styles.fileRow} key={file.assetId}>
                <span className={styles.grow}>
                  <span className={styles.selected}>{file.info?.family ?? file.fileName}</span>
                  <span className={styles.hint}>
                    {file.status === "error" ? "Failed to load" : file.status === "loading" ? "Loading…" : file.fileName}
                  </span>
                </span>
                <Button
                  aria-label={`Remove ${file.fileName}`}
                  onClick={() => dispatch({ mediaId: file.assetId, type: "media.delete" })}
                  size="icon-sm"
                  title={`Remove ${file.fileName}`}
                  type="button"
                  variant="ghost"
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <Button onClick={chooseFontFiles} type="button" variant="outline">
          <Upload /> Upload font
        </Button>
        <p className={styles.hint}>TTF, OTF or WOFF. Uploaded fonts are saved in this browser and included in Download project (Posta menu, top left). Fonts installed on this computer are in the font menu, but aren't included.</p>
      </div>
    </div>
  );
}
