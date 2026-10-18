// Lets other parts of the editor open an Insert popover (the empty-slide card
// opens Brand to upload a logo and fonts). InsertControl listens.

export type InsertPopoverName = "shapes" | "icons" | "brand";

const listeners = new Set<(name: InsertPopoverName) => void>();

export function requestInsertPopover(name: InsertPopoverName): void {
  for (const listener of listeners) listener(name);
}

export function onInsertPopoverRequest(listener: (name: InsertPopoverName) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
