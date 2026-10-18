// Transient editor state shared by the canvas and the panel: which text box is
// being typed into. Not saved and not part of undo. React reads it with
// useEditingTextId (src/app/editor-hooks.ts).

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

export function subscribeEditingTextId(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
