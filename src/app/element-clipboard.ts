// The canvas clipboard: Cmd+C / Cmd+X keep the selected elements here, Cmd+V
// pastes them onto the slide being worked on (shifted when they land on the
// slide they came from, so the copy doesn't hide the original). Kept in
// memory for this tab; it isn't part of saved work or undo.

import type { ElementClip } from "../posta/elements";

let clip: Readonly<{ data: ElementClip; pastes: number; slideId: string }> | null = null;

export function setElementClip(data: ElementClip, slideId: string): void {
  clip = data.items.length ? { data, pastes: 0, slideId } : clip;
}

/** The clip and how far to shift this paste. */
export function takeElementClip(slideId: string): { data: ElementClip; offset: number } | null {
  if (!clip) return null;
  const pastes = clip.slideId === slideId ? clip.pastes + 1 : 0;
  clip = { ...clip, pastes, slideId };
  return { data: clip.data, offset: pastes * 24 };
}
