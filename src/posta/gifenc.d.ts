// Types for gifenc 1.0.3 (MIT, https://github.com/mattdesl/gifenc), which
// ships without them. Only what Posta's GIF export uses.
declare module "gifenc" {
  export type Palette = number[][];
  export type GifEncoder = Readonly<{
    bytes: () => Uint8Array;
    finish: () => void;
    writeFrame: (
      index: Uint8Array,
      width: number,
      height: number,
      options?: Readonly<{ delay?: number; palette?: Palette; repeat?: number }>,
    ) => void;
  }>;
  export function GIFEncoder(): GifEncoder;
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, maxColors: number, options?: Readonly<{ format?: "rgb565" | "rgb444" | "rgba4444" }>): Palette;
  export function applyPalette(rgba: Uint8Array | Uint8ClampedArray, palette: Palette, format?: "rgb565" | "rgb444" | "rgba4444"): Uint8Array;
}
