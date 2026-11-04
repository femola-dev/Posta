// Posta: setValue keeps unchanged parts of a value (control-value-codecs.ts).
import { describe, expect, it } from "vitest";
import { shareToolcraftJsonStructure } from "./control-value-codecs";

describe("shareToolcraftJsonStructure", () => {
  it("keeps every unchanged entry's identity and replaces only what changed", () => {
    const previous = { a: { texts: [{ id: "t1", x: 1 }] }, b: { texts: [{ id: "t2", x: 2 }] } };
    const next = JSON.parse(JSON.stringify(previous)) as typeof previous;
    next.a.texts[0]!.x = 5;
    const shared = shareToolcraftJsonStructure(previous, next) as typeof previous;
    expect(shared).toEqual(next);
    expect(shared.b).toBe(previous.b);
    expect(shared.a).not.toBe(previous.a);
  });

  it("returns the previous value when nothing changed, and matches list items by id", () => {
    const previous = { slides: [{ id: "s1" }, { id: "s2" }] };
    expect(shareToolcraftJsonStructure(previous, JSON.parse(JSON.stringify(previous)))).toBe(previous);
    const moved = shareToolcraftJsonStructure(previous, { slides: [{ id: "s0" }, { id: "s1" }, { id: "s2" }] }) as typeof previous;
    expect(moved.slides[1]).toBe(previous.slides[0]);
    expect(moved.slides[2]).toBe(previous.slides[1]);
    expect(shareToolcraftJsonStructure({ a: 1 }, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
    expect(shareToolcraftJsonStructure({ a: 1, b: 2 }, { a: 1 })).toEqual({ a: 1 });
  });
});
