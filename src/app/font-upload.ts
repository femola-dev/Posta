// Opens the font file chooser of Insert > Brand (BrandUploadsHost registers
// its hidden input here), so the font menu can offer uploads too, for
// browsers that can't use installed fonts. Call it inside a click: browsers
// only open a file chooser for a user gesture.

let chooser: (() => void) | null = null;

export function registerFontChooser(next: (() => void) | null): void {
  chooser = next;
}

export function chooseFontFiles(): void {
  chooser?.();
}
