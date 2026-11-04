function equalJsonValues(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) =>
        Object.hasOwn(right, key) &&
        equalJsonValues(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key],
        ),
    )
  );
}

// Codec read/write may reorder object keys. Array order and every saved value matter.
export function equalToolcraftPersistenceSnapshots(
  left: string | null,
  right: string | null,
): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  // Posta: JSON.stringify output of equal values differs at most in key
  // order, never in length, so a length change skips parsing megabytes.
  if (left.length !== right.length) return false;
  try {
    return equalJsonValues(JSON.parse(left), JSON.parse(right));
  } catch {
    return false;
  }
}

// Posta fork: how this tab is looking at the work, not the work itself. Each
// tab sets these on its own (opening the editor collapses panel sections;
// zooming, panning or clicking a slide changes the rest), so another tab
// writing only these must not pause this tab's saving.
const viewOnlyValues = ["editor.selection"];

function withoutViewState(snapshot: unknown): unknown {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return snapshot;
  const { state, ...rest } = snapshot as { state?: unknown };
  if (!state || typeof state !== "object" || Array.isArray(state)) return snapshot;
  const { panels: _panels, canvas, values, ...work } = state as { canvas?: unknown; panels?: unknown; values?: unknown };
  const next: Record<string, unknown> = { ...work };
  if (canvas && typeof canvas === "object" && !Array.isArray(canvas)) {
    const { offset: _offset, zoom: _zoom, ...canvasWork } = canvas as Record<string, unknown>;
    next.canvas = canvasWork;
  } else if (canvas !== undefined) next.canvas = canvas;
  if (values && typeof values === "object" && !Array.isArray(values)) {
    next.values = Object.fromEntries(Object.entries(values).filter(([key]) => !viewOnlyValues.includes(key)));
  } else if (values !== undefined) next.values = values;
  return { ...rest, state: next };
}

/** Same work, ignoring each tab's own view (panel layout, zoom and pan, selection). */
export function equalToolcraftPersistenceWork(left: string | null, right: string | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  try {
    return equalJsonValues(withoutViewState(JSON.parse(left)), withoutViewState(JSON.parse(right)));
  } catch {
    return false;
  }
}
