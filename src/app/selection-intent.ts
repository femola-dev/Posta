// Whether a new selection comes from something the user just did (a click,
// a key, or an upload they started) rather than from restoring a workspace.
// EditorHosts' SelectionRevealHost opens the Selection section only then.

let lastIntent = 0;

/** Marks that the next selection is the user's (an upload that finishes later calls it too). */
export function markSelectionIntent(): void {
  lastIntent = performance.now();
}

export function hasRecentSelectionIntent(withinMs = 1000): boolean {
  return performance.now() - lastIntent <= withinMs;
}
