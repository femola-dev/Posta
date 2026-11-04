import { describe, expect, it } from "vitest";
import type { VectorElement } from "./layout";
import { vectorImageUrl } from "./vector-image";

const vector = (color: string, svg = '<svg fill="currentColor"><path d="M0 0h1v1z"/></svg>'): VectorElement =>
  ({ color, height: 10, id: "v", kind: "icon", shape: "ph:square", svg, width: 10, x: 0, y: 0 }) as VectorElement;

describe("vectorImageUrl", () => {
  it("builds each icon's URL once (export asks for it every frame)", () => {
    const own = '<svg><path fill="#f00" stroke="currentColor" d="M0 0h1v1z"/></svg>';
    const first = vectorImageUrl(vector("#123456", own));
    expect(vectorImageUrl(vector("#123456", own))).toBe(first);
    expect(first).toContain(encodeURIComponent("#123456"));
    expect(vectorImageUrl(vector("#abcdef", own))).not.toBe(first);
    expect(vectorImageUrl({ ...vector("#000"), svg: undefined })).toBeNull();
  });
});
