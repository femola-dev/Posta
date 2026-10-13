// Transient editor state shared by the canvas and the panel: which text box is
// being typed into. Not saved and not part of undo.

import { useSyncExternalStore } from "react";

let editingTextId: string | null = null;
const listeners = new Set<() => void>();

export function getEditingTextId(): string | null {
  return editingTextId;
}

export function setEditingTextId(id: string | null): void {
  if (editingTextId === id) return;
  editingTextId = id;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEditingTextId(): string | null {
  return useSyncExternalStore(subscribe, getEditingTextId, getEditingTextId);
}
