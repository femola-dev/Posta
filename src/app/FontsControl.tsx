// Brand > Fonts: upload brand font files and remove them. A finished upload
// restyles the selected text box, or drops a new text box in that font onto
// the selected slide.

import { Trash2, Upload } from "lucide-react";
import { useEffect, useRef } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import type { ToolcraftControlSchema } from "@/toolcraft/runtime/schema/types";
import { Button } from "@/toolcraft/ui";

import { fontsTarget, useFontCatalog } from "../posta/font-library";
import { addTextBox, applyFontToSelection } from "./TypographyControl";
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

export function FontsControl({ dispatch }: ToolcraftCustomControlRendererProps) {
  const catalog = useFontCatalog();
  const coordinator = useToolcraftSourceAssetCoordinator();
  const store = useToolcraftStore();
  const fileInput = useRef<HTMLInputElement | null>(null);
  // Font uploads that should land on the slide as a text box once loaded.
  const pendingUpload = useRef<ReadonlySet<string> | null>(null);

  useEffect(() => {
    const before = pendingUpload.current;
    if (!before) return;
    const fresh = catalog.files.filter((file) => !before.has(file.assetId));
    if (fresh.length === 0 || fresh.some((file) => file.status === "loading")) return;
    pendingUpload.current = null;
    const family = fresh.find((file) => file.status === "ready")?.info?.family;
    if (!family) return;
    const state = store.getState();
    if (!applyFontToSelection(dispatch, state, family)) addTextBox(dispatch, state, { family, source: "uploaded" });
  });

  const upload = (files: File[]) => {
    if (files.length === 0) return;
    pendingUpload.current = new Set(catalog.files.map((file) => file.assetId));
    void coordinator.importBatch({ files, origin: "panel", target: fontsTarget }, fontUploadControl);
  };

  return (
    <div className={`${styles.stack} ${styles.group}`} data-posta-fonts="">
      <span className={styles.label}>Fonts</span>
      {catalog.files.length > 0 ? (
        <ul className={styles.fileList} aria-label="Uploaded fonts">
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
      <Button onClick={() => fileInput.current?.click()} type="button" variant="outline">
        <Upload /> Upload font
      </Button>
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
      <p className={styles.hint}>
        TTF, OTF or WOFF. Uploaded fonts travel with this project; fonts installed on this Mac are in the font menu.
      </p>
    </div>
  );
}
