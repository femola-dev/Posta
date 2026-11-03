import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ResolvedToolcraftAppSchema } from "../schema/resolved-app-schema";
import { createToolcraftPersistenceController, type ToolcraftPersistenceStatus } from "./persistence-controller";
import type { ToolcraftState } from "./types";

// Posta: writes that finish later (IndexedDB), and whether anything is unsaved.

const key = "workspace";
const schema = { persistence: { key, storage: "localStorage" } } as unknown as ResolvedToolcraftAppSchema;

function setup(initial: string | null = null) {
  let value = 0;
  const saved = new Map<string, string>();
  if (initial !== null) saved.set(key, initial);
  const writes: { resolve: () => void; reject: (error: unknown) => void; value: string }[] = [];
  const statuses: ToolcraftPersistenceStatus["status"][] = [];
  const controller = createToolcraftPersistenceController({
    checkpoint: { current: { snapshot: initial } },
    createSnapshot: () => ({ state: { values: { n: value } }, version: 1 }) as never,
    getCommittedState: () => ({}) as ToolcraftState,
    onStatusChange: (status) => statuses.push(status.status),
    schema,
    storage: {
      getItem: (k) => saved.get(k) ?? null,
      setItem: (k, v) => {
        saved.set(k, v);
        return new Promise<void>((resolve, reject) => writes.push({ reject, resolve, value: v }));
      },
    },
  });
  return { change: () => { value += 1; }, controller, saved, statuses, writes };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("persistence controller with writes that finish later", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => vi.useRealTimers());

  it("never flushes the outgoing editor over a project replacement, even with an older timer pending", () => {
    const setItem = vi.fn();
    const storage = { getItem: () => null, setItem, replacing: false };
    const controller = createToolcraftPersistenceController({ schema, storage, getCommittedState: () => ({}) as ToolcraftState, createSnapshot: () => ({ version: 1, state: {} }) });
    controller.schedule({ changed: true });
    storage.replacing = true;
    vi.advanceTimersByTime(200);
    controller.flush();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("reports success only once the write is stored", async () => {
    const { change, controller, writes } = setup();
    change();
    controller.schedule({ changed: true });
    expect(controller.hasUnsavedChanges()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(writes).toHaveLength(1);
    expect(controller.getStatus().status).toBe("pending");
    expect(controller.hasUnsavedChanges()).toBe(true);
    writes[0]!.resolve();
    vi.useRealTimers();
    await settle();
    expect(controller.getStatus().status).toBe("success");
    expect(controller.hasUnsavedChanges()).toBe(false);
  });

  it("reports a failed write and tries again on the next flush even without a change", async () => {
    const { change, controller, writes } = setup();
    change();
    controller.schedule({ changed: true });
    vi.advanceTimersByTime(200);
    writes[0]!.reject(new DOMException("full", "QuotaExceededError"));
    vi.useRealTimers();
    await settle();
    expect(controller.getStatus()).toEqual({ reason: "quota", status: "failed" });
    expect(controller.hasUnsavedChanges()).toBe(true);
    controller.flush();
    expect(writes).toHaveLength(2);
    writes[1]!.resolve();
    await settle();
    expect(controller.getStatus().status).toBe("success");
    expect(controller.hasUnsavedChanges()).toBe(false);
  });

  it("an older write finishing doesn't report success while a newer edit waits", async () => {
    const { change, controller, writes } = setup();
    change();
    controller.schedule({ changed: true });
    vi.advanceTimersByTime(200);
    change();
    controller.schedule({ changed: true });
    writes[0]!.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getStatus().status).toBe("pending");
    expect(controller.hasUnsavedChanges()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(writes).toHaveLength(2);
    writes[1]!.resolve();
    vi.useRealTimers();
    await settle();
    expect(controller.getStatus().status).toBe("success");
  });

  it("checking the saved state at startup isn't an unsaved change", () => {
    const { controller } = setup(JSON.stringify({ state: { values: { n: 0 } }, version: 1 }));
    controller.schedule();
    vi.advanceTimersByTime(200);
    expect(controller.getStatus().status).toBe("success");
    expect(controller.hasUnsavedChanges()).toBe(false);
  });

  it("another tab's save pauses saving and keeps the edit unsaved", () => {
    const { change, controller, saved } = setup();
    saved.set(key, "from another tab");
    change();
    controller.schedule({ changed: true });
    vi.advanceTimersByTime(200);
    expect(controller.getStatus()).toEqual({ reason: "stale-snapshot", status: "failed" });
    expect(controller.hasUnsavedChanges()).toBe(true);
  });
});
