import type { ToolcraftCanvasSize } from "../schema/types";

// Posta: imports keep the File itself (a Blob); nothing is copied into memory
// except while hashing it.
export type ToolcraftImportedImageFile = {
  blob: Blob;
  size: ToolcraftCanvasSize;
};

export type ToolcraftImportedFile = {
  blob: Blob;
};

function createAbortError(): Error {
  const error = new Error("Media file reading was cancelled");
  error.name = "AbortError";
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function readImageBlobSize(
  blob: Blob,
  signal?: AbortSignal,
): Promise<ToolcraftCanvasSize | null> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  if (typeof Image === "undefined") {
    return Promise.resolve(null);
  }

  if (typeof URL.createObjectURL !== "function") {
    return Promise.resolve(null);
  }

  const objectUrl = URL.createObjectURL(blob);

  return new Promise((resolve, reject) => {
    const image = new Image();
    let resolved = false;
    let fallbackTimeout: number | undefined;
    const jsdomFallback =
      typeof navigator !== "undefined" &&
      navigator.userAgent.toLowerCase().includes("jsdom");
    const cleanup = (): void => {
      if (fallbackTimeout !== undefined) {
        window.clearTimeout(fallbackTimeout);
        fallbackTimeout = undefined;
      }
      image.removeEventListener("error", handleError);
      image.removeEventListener("load", handleLoad);
      signal?.removeEventListener("abort", handleAbort);
      URL.revokeObjectURL(objectUrl);
    };
    const finish = (size: ToolcraftCanvasSize | null): void => {
      if (resolved) {
        return;
      }

      resolved = true;
      cleanup();
      resolve(size);
    };
    const handleAbort = (): void => {
      if (resolved) {
        return;
      }

      resolved = true;
      cleanup();
      image.src = "";
      reject(createAbortError());
    };
    const handleLoad = (): void => {
      const width = Math.round(image.naturalWidth || image.width);
      const height = Math.round(image.naturalHeight || image.height);

      finish(
        width > 0 && height > 0
          ? {
              height,
              unit: "px",
              width,
            }
          : null,
      );
    };
    const handleError = (): void => finish(null);

    fallbackTimeout = window.setTimeout(
      () => finish(null),
      jsdomFallback ? 0 : 5000,
    );
    image.addEventListener("error", handleError);
    image.addEventListener("load", handleLoad);
    signal?.addEventListener("abort", handleAbort, { once: true });
    image.src = objectUrl;
  });
}

export function isToolcraftImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    /\.(avif|gif|heic|heif|jpe?g|png|svg|tiff?|webp)$/i.test(file.name)
  );
}

export async function readImportedFile(
  file: File,
  signal?: AbortSignal,
): Promise<ToolcraftImportedFile | null> {
  throwIfAborted(signal);
  return { blob: file };
}

export async function readImportedImageFile(
  file: File,
  fallbackSize: ToolcraftCanvasSize,
  signal?: AbortSignal,
): Promise<ToolcraftImportedImageFile | null> {
  throwIfAborted(signal);

  return {
    blob: file,
    size: (await readImageBlobSize(file, signal)) ?? fallbackSize,
  };
}
