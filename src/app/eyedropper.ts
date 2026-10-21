// The Color row's eyedropper. Chromium's EyeDropper samples any pixel on
// screen; Safari and Firefox have none, so there the next click on a slide
// reads that pixel of its preview canvas instead. Escape cancels either.

import { readHexColor } from "../posta/slide-model";

type EyeDropperWindow = Window & { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } };

/** Whether the browser has its own screen eyedropper. */
export function hasScreenEyedropper(): boolean {
  return typeof window !== "undefined" && typeof (window as EyeDropperWindow).EyeDropper === "function";
}

/** "#RRGGBB" from the eyedropper, which some browsers report as rgb(…). */
export function eyedropperHex(value: string): string | null {
  const hex = readHexColor(value);
  if (hex) return hex.toUpperCase();
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/iu.exec(value);
  return rgb ? `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`.toUpperCase() : null;
}

/** Picks a color; resolves null when cancelled or the click missed a slide. */
export async function pickColor(): Promise<string | null> {
  const EyeDropper = typeof window !== "undefined" ? (window as EyeDropperWindow).EyeDropper : undefined;
  if (EyeDropper) {
    try {
      const { sRGBHex } = await new EyeDropper().open();
      return eyedropperHex(sRGBHex);
    } catch {
      return null;
    }
  }
  return pickFromSlides();
}

/**
 * The next click on a slide reads that pixel of its preview canvas. Resolves
 * null for a click elsewhere or Escape.
 */
function pickFromSlides(): Promise<string | null> {
  return new Promise((resolve) => {
    document.documentElement.dataset.postaPicking = "";
    const finish = (hex: string | null) => {
      delete document.documentElement.dataset.postaPicking;
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      resolve(hex);
    };
    const onDown = (event: PointerEvent) => {
      // The pick is the whole click: nothing underneath reacts to it.
      event.preventDefault();
      event.stopPropagation();
      finish(sampleSlides(event.clientX, event.clientY));
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      finish(null);
    };
    // After the click that started picking has finished.
    setTimeout(() => {
      window.addEventListener("pointerdown", onDown, true);
      window.addEventListener("keydown", onKey, true);
    });
  });
}

function sampleSlides(x: number, y: number): string | null {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>("[data-posta-slide] canvas")) {
    const box = canvas.getBoundingClientRect();
    if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) continue;
    try {
      const pixel = canvas.getContext("2d")?.getImageData(
        Math.floor(((x - box.left) / box.width) * canvas.width),
        Math.floor(((y - box.top) / box.height) * canvas.height),
        1,
        1,
      ).data;
      if (!pixel) return null;
      return `#${[pixel[0]!, pixel[1]!, pixel[2]!].map((value) => value.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    } catch {
      return null;
    }
  }
  return null;
}
