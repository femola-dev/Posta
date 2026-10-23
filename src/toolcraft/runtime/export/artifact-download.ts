import {
  normalizeToolcraftExportError,
  type ToolcraftArtifactExportFailure,
} from "./export-error";

export type ToolcraftArtifactFileExtension =
  | ".jpg"
  | ".mp4"
  | ".png"
  | ".svg"
  | ".webm"
  // Posta: Export all slides saves one zip; Export GIF a GIF.
  | ".zip"
  | ".gif";

type ToolcraftDownloadAnchor = {
  click: () => void;
  download: string;
  href: string;
  remove: () => void;
};

export type ToolcraftArtifactDownloadRequest = Readonly<{
  appendAnchor?: (anchor: ToolcraftDownloadAnchor) => void;
  blob: Blob;
  createAnchor?: () => ToolcraftDownloadAnchor;
  createObjectUrl?: (blob: Blob) => string;
  extension: ToolcraftArtifactFileExtension;
  rawBaseFileName: string;
  revokeObjectUrl?: (url: string) => void;
  schedule?: (callback: () => void, delay: number) => unknown;
}>;

export type ToolcraftArtifactDownloadResult = Readonly<{ fileName: string }>;

/**
 * Posta: an export can be written somewhere other than the browser's
 * downloads (a folder the user picked, src/app/export-folder.ts). The saver
 * returns true when it takes the file (and falls back to a download itself if
 * writing fails), false for a normal download.
 */
export type ToolcraftArtifactSaver = (blob: Blob, fileName: string) => boolean;
let artifactSaver: ToolcraftArtifactSaver | undefined;
export function installToolcraftArtifactSaver(saver: ToolcraftArtifactSaver | undefined): void {
  artifactSaver = saver;
}

export function sanitizeToolcraftArtifactBaseFileName(value: string): string {
  const sanitized = value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");

  return sanitized || "toolcraft-export";
}

const downloadFailure: ToolcraftArtifactExportFailure = Object.freeze({
  code: "artifact-download-failed",
  message: "Posta couldn't start the download. Try the export again.",
});

export function downloadToolcraftArtifact(
  request: ToolcraftArtifactDownloadRequest,
): ToolcraftArtifactDownloadResult {
  const createAnchor =
    request.createAnchor ?? (() => document.createElement("a"));
  const appendAnchor =
    request.appendAnchor ??
    ((anchor) => document.body.append(anchor as HTMLAnchorElement));
  const createObjectUrl = request.createObjectUrl ?? URL.createObjectURL;
  const revokeObjectUrl = request.revokeObjectUrl ?? URL.revokeObjectURL;
  const schedule = request.schedule ?? globalThis.setTimeout;
  const fileName = `${sanitizeToolcraftArtifactBaseFileName(
    request.rawBaseFileName,
  )}${request.extension}`;
  let anchor: ToolcraftDownloadAnchor | null = null;
  let objectUrl: string | null = null;

  // Posta: tests pass their own anchor; real exports may go to the saver.
  if (!request.createAnchor && artifactSaver?.(request.blob, fileName)) return { fileName };

  try {
    objectUrl = createObjectUrl(request.blob);
    anchor = createAnchor();
    anchor.download = fileName;
    anchor.href = objectUrl;
    appendAnchor(anchor);
    anchor.click();
    return { fileName };
  } catch (error) {
    throw normalizeToolcraftExportError(error, downloadFailure);
  } finally {
    anchor?.remove();
    if (objectUrl) {
      const urlToRevoke = objectUrl;
      schedule(() => revokeObjectUrl(urlToRevoke), 0);
    }
  }
}
