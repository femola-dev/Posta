// The brand kit: the three brand colors, any number of logo files and the
// brand font files, shared by every slide. Text set to a brand color (Light,
// Dark, Accent) follows an edit here on every slide. Insert > Brand opens BrandPanel in a popover: drag a logo onto
// a slide (or click it to add it to the selected slide). The file inputs and the
// "use the font once it has loaded" step live in BrandUploadsHost, which is
// always mounted (EditorHosts.tsx), so an upload still finishes after the
// popover closes.

import { Plus, Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useToolcraftDispatch, useToolcraftMediaPresentationUrls, type ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import type { ToolcraftControlSchema } from "@/toolcraft/runtime/schema/types";
import { Button, Color } from "@/toolcraft/ui";

import { fontsTarget } from "../posta/font-library";
import { useFontCatalog } from "./editor-hooks";
import { readSlideLayout, withSlideLayout } from "../posta/layout";
import { brandDefaults, postaTargets, readBrand, readDeck, readHexColor, type MediaAsset } from "../posta/slide-model";
import type { TextColorRole } from "../posta/layout";
import { gestureGroup } from "./layout-commands";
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

const brandColorTargets: Readonly<Record<TextColorRole, string>> = {
  accent: postaTargets.colorAccent,
  dark: postaTargets.colorDark,
  light: postaTargets.colorLight,
};

/** Slide numbers where a placed logo uses this file. */
function logoUses(state: Pick<ToolcraftCustomControlRendererProps, "state">["state"], assetId: string): number[] {
  return readDeck(state.values, state.mediaAssets as readonly MediaAsset[]).slides.flatMap((item, index) =>
    readSlideLayout(state.values[postaTargets.layout], item.id).logos?.some((logo) => logo.assetId === assetId) ? [index + 1] : []);
}

/** Slide numbers where text uses this uploaded font family. */
function fontUses(state: Pick<ToolcraftCustomControlRendererProps, "state">["state"], family: string | undefined): number[] {
  if (!family) return [];
  return readDeck(state.values, state.mediaAssets as readonly MediaAsset[]).slides.flatMap((item, index) =>
    readSlideLayout(state.values[postaTargets.layout], item.id).texts.some((box) => box.fontSource === "uploaded" && box.family === family) ? [index + 1] : []);
}

const usedOn = (numbers: readonly number[]) => numbers.length ? `Used on slide${numbers.length > 1 ? "s" : ""} ${numbers.join(", ")}. ` : "";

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

  const brand = readBrand(state.values);
  // The logo or font file whose Remove is waiting for a yes.
  const [confirming, setConfirming] = useState<string | null>(null);

  // Removing a logo file also removes it from every slide it was placed on,
  // in one undo step.
  const removeLogo = (assetId: string) => {
    const group = `posta-remove-logo-${assetId}-${Date.now()}`;
    let layoutValue: unknown = state.values[postaTargets.layout];
    for (const item of readDeck(state.values, state.mediaAssets as readonly MediaAsset[]).slides) {
      const layout = readSlideLayout(layoutValue, item.id);
      if (layout.logos?.some((logo) => logo.assetId === assetId)) {
        layoutValue = withSlideLayout(layoutValue, item.id, { ...layout, logos: layout.logos.filter((logo) => logo.assetId !== assetId) });
      }
    }
    if (layoutValue !== state.values[postaTargets.layout]) {
      dispatch({ history: "merge", historyGroup: group, label: "Remove logo", target: postaTargets.layout, type: "controls.setValue", value: layoutValue });
    }
    dispatch({ historyGroup: group, label: "Remove logo", mediaId: assetId, type: "media.delete" });
  };

  return (
    <div className={styles.stack} data-posta-brand="">
      <div className={styles.stack} data-posta-brand-colors="">
        <span className={styles.groupTitle}>Colors</span>
        <div className={styles.brandColors}>
          {(["light", "dark", "accent"] as const).map((role) => (
            <Color
              hex={brand.colors[role]}
              key={role}
              name={role === "light" ? "Light" : role === "dark" ? "Dark" : "Accent"}
              onValueChange={(value, meta) => {
                const hex = readHexColor(value.hex);
                if (!hex || hex === brand.colors[role]) return;
                const historyGroup = gestureGroup(meta, `posta-brand-${role}`);
                dispatch({
                  history: historyGroup ? "merge" : "record",
                  ...(historyGroup ? { historyGroup } : {}),
                  label: "Change brand color",
                  target: brandColorTargets[role],
                  type: "controls.setValue",
                  value: hex,
                });
              }}
              showLabel
            />
          ))}
        </div>
        <p className={styles.hint}>
          Text set to Light, Dark or Accent follows these on every slide.
          {(["light", "dark", "accent"] as const).some((role) => brand.colors[role] !== brandDefaults.colors[role]) ? (
            <>
              {" "}
              <button className={styles.linkButton} onClick={() => dispatch({
                label: "Reset brand colors",
                type: "controls.apply",
                values: Object.fromEntries((["light", "dark", "accent"] as const).map((role) => [brandColorTargets[role], brandDefaults.colors[role]])),
              })} type="button">Reset</button>
            </>
          ) : null}
        </p>
      </div>

      <div className={`${styles.stack} ${styles.group}`}>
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
                    onClick={() => setConfirming(asset.id)}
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
        {confirming && logos.some((asset) => asset.id === confirming) ? (
          <div aria-label="Remove logo?" className={styles.confirm} role="group">
            <p className={styles.hint}>
              {usedOn(logoUses(state, confirming))}Remove {logos.find((asset) => asset.id === confirming)!.fileName}{logoUses(state, confirming).length ? " from the brand kit and those slides" : ""}?
            </p>
            <div className={styles.row}>
              <Button onClick={() => { removeLogo(confirming); setConfirming(null); }} size="sm" type="button" variant="destructive">Remove</Button>
              <Button onClick={() => setConfirming(null)} size="sm" type="button" variant="ghost">Cancel</Button>
            </div>
          </div>
        ) : null}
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
                  onClick={() => setConfirming(file.assetId)}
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
        {confirming && catalog.files.some((file) => file.assetId === confirming) ? (() => {
          const file = catalog.files.find((item) => item.assetId === confirming)!;
          const uses = fontUses(state, file.info?.family);
          return (
            <div aria-label="Remove font?" className={styles.confirm} role="group">
              <p className={styles.hint}>
                {usedOn(uses)}Remove {file.fileName}?{uses.length ? " That text falls back to the system font until you upload it again." : ""}
              </p>
              <div className={styles.row}>
                <Button onClick={() => { dispatch({ mediaId: file.assetId, type: "media.delete" }); setConfirming(null); }} size="sm" type="button" variant="destructive">Remove</Button>
                <Button onClick={() => setConfirming(null)} size="sm" type="button" variant="ghost">Cancel</Button>
              </div>
            </div>
          );
        })() : null}
        <Button onClick={chooseFontFiles} type="button" variant="outline">
          <Upload /> Upload font
        </Button>
        <p className={styles.hint}>TTF, OTF or WOFF. Uploaded fonts are saved in this browser and included in Download project (Posta menu, top left). Fonts installed on this computer are in the font menu, but aren't included.</p>
      </div>
    </div>
  );
}
