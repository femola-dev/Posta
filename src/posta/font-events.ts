// Fonts added from file bytes (uploaded and installed fonts) are loaded before
// they are added, so document.fonts fires no "loadingdone" for them. Code that
// caches text measurements (render-slide.ts) listens here instead.

const listeners = new Set<() => void>();

export function notifyFontsChanged(): void {
  for (const listener of listeners) listener();
}

export function onFontsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
