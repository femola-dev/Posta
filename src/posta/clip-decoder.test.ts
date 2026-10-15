import { describe, expect, it } from "vitest";

import { initialAcceleration } from "./clip-decoder";

describe("decoder choice", () => {
  it("decodes H.264 profiles hardware lacks in software", () => {
    // High 4:2:2 (stock footage), High 10, High 4:4:4.
    expect(initialAcceleration("avc1.7a0032")).toBe("prefer-software");
    expect(initialAcceleration("avc1.6e0028")).toBe("prefer-software");
    expect(initialAcceleration("avc1.f40033")).toBe("prefer-software");
    // Baseline, Main, High and anything else: the browser picks.
    expect(initialAcceleration("avc1.42e01e")).toBe("no-preference");
    expect(initialAcceleration("avc1.4d401f")).toBe("no-preference");
    expect(initialAcceleration("avc1.640028")).toBe("no-preference");
    expect(initialAcceleration("hvc1.2.4.L153.B0")).toBe("no-preference");
    expect(initialAcceleration(null)).toBe("no-preference");
  });
});
