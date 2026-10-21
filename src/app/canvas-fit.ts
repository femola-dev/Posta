// What the next "Center canvas" frames. The toolbar button centers the slide
// being worked on; a format or slide-size change and a fresh workspace fit the
// whole row of slides instead, by calling fitWholeDeckNext() first. Adding or
// deleting slides leaves the view alone.

let wholeDeck = false;

export function fitWholeDeckNext(): void {
  wholeDeck = true;
}

/** Reads and clears the request (the center resolver calls it once per center). */
export function takeWholeDeckFit(): boolean {
  const next = wholeDeck;
  wholeDeck = false;
  return next;
}
