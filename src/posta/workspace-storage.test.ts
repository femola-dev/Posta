import { describe, expect, it } from "vitest";

import { loadWorkspaceStorage, type WorkspaceBackend, type WorkspaceChannel } from "./workspace-storage";

const key = "toolcraft:posta:state:v2";

function memoryBackend(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const writes: string[] = [];
  let failWith: DOMException | null = null;
  let gate: Promise<void> | null = null;
  const backend: WorkspaceBackend = {
    async read(k) {
      return values.get(k) ?? null;
    },
    async remove(k) {
      if (failWith) throw failWith;
      values.delete(k);
    },
    async write(k, value) {
      if (gate) await gate;
      if (failWith) throw failWith;
      writes.push(value);
      values.set(k, value);
    },
  };
  return {
    backend,
    fail: (error: DOMException | null) => { failWith = error; },
    hold: () => {
      let release!: () => void;
      gate = new Promise((resolve) => { release = resolve; });
      return () => { gate = null; release(); };
    },
    values,
    writes,
  };
}

function legacyStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => values.get(k) ?? null,
    removeItem: (k: string) => { values.delete(k); },
    values,
  };
}

/** Lets the other tab re-read what it heard about. */
const heard = () => new Promise((resolve) => setTimeout(resolve, 0));

function channelPair(): [WorkspaceChannel, WorkspaceChannel] {
  const listeners: ((message: { key: string; value?: string | null }) => void)[] = [];
  const make = (index: number): WorkspaceChannel => ({
    close: () => undefined,
    onMessage: (listener) => { listeners[index] = listener; },
    post: (message) => listeners[1 - index]?.(message),
  });
  return [make(0), make(1)];
}

describe("workspace storage", () => {
  it("protects the durable workspace during failed edits and deletions", async () => {
    const memory = memoryBackend({ [key]: "saved" });
    const storage = await loadWorkspaceStorage({ backend: memory.backend, keys: [key] });
    memory.fail(new DOMException("full", "QuotaExceededError"));
    await expect(storage.setItem(key, "unsaved")).rejects.toThrow();
    expect(storage.getItem(key)).toBe("unsaved");
    expect(storage.durableStorage!.getItem(key)).toBe("saved");
    await expect(storage.removeItem(key)).rejects.toThrow();
    expect(storage.length).toBe(0);
    expect(storage.durableStorage!.length).toBe(1);
    expect(storage.durableStorage!.key(0)).toBe(key);
    memory.fail(null);
    await storage.setItem(key, "new save");
    expect(storage.durableStorage!.getItem(key)).toBe("new save");
    await storage.removeItem(key);
    expect(storage.durableStorage!.length).toBe(0);
  });
  it("only publishes a project replacement after a durable write, preserving current work on failure", async () => {
    const memory = memoryBackend({ [key]: "current" });
    const storage = await loadWorkspaceStorage({ backend: memory.backend, keys: [key] });
    memory.fail(new DOMException("full", "QuotaExceededError"));
    await expect(storage.replaceItem(key, "incoming")).rejects.toMatchObject({ name: "QuotaExceededError" });
    expect(storage.getItem(key)).toBe("current");
    expect(memory.values.get(key)).toBe("current");
    memory.fail(null);
    const release = memory.hold();
    const writing = storage.replaceItem(key, "incoming");
    expect(storage.getItem(key)).toBe("current");
    release();
    await writing;
    expect(storage.getItem(key)).toBe("incoming");
  });

  it("notifies an idle tab of another tab's write", async () => {
    const [a, b] = channelPair();
    const memory = memoryBackend({ [key]: "current" });
    const first = await loadWorkspaceStorage({ backend: memory.backend, keys: [key], channel: a });
    const second = await loadWorkspaceStorage({ backend: memory.backend, keys: [key], channel: b });
    let notices = 0;
    const unsubscribe = second.subscribe!(() => { notices++; });
    await first.replaceItem(key, "incoming");
    await heard();
    expect(second.getItem(key)).toBe("incoming");
    expect(notices).toBe(1);
    unsubscribe();
  });
  it("reads the saved workspace before the app renders", async () => {
    const { backend } = memoryBackend({ [key]: '{"version":1}' });
    const storage = await loadWorkspaceStorage({ backend, keys: [key] });
    expect(storage.getItem(key)).toBe('{"version":1}');
    expect(storage.length).toBe(1);
    expect(storage.key(0)).toBe(key);
    expect(storage.unavailable).toBeUndefined();
  });

  it("moves a workspace saved in localStorage into IndexedDB, then removes the old copy", async () => {
    const memory = memoryBackend();
    const legacy = legacyStorage({ [key]: '{"version":1,"old":true}', "posta:ruler-guides:v1": "[]" });
    const storage = await loadWorkspaceStorage({ backend: memory.backend, keys: [key], legacy });
    expect(storage.getItem(key)).toBe('{"version":1,"old":true}');
    expect(memory.values.get(key)).toBe('{"version":1,"old":true}');
    expect(legacy.values.has(key)).toBe(false);
    // Other settings stay in localStorage.
    expect(legacy.values.get("posta:ruler-guides:v1")).toBe("[]");
  });

  it("prefers IndexedDB over an older localStorage copy", async () => {
    const memory = memoryBackend({ [key]: "new" });
    const legacy = legacyStorage({ [key]: "old" });
    const storage = await loadWorkspaceStorage({ backend: memory.backend, keys: [key], legacy });
    expect(storage.getItem(key)).toBe("new");
    expect(legacy.values.get(key)).toBe("old");
  });

  it("keeps the localStorage copy when the move fails, and reports that it can't save", async () => {
    const memory = memoryBackend();
    memory.fail(new DOMException("full", "QuotaExceededError"));
    const legacy = legacyStorage({ [key]: "old" });
    const storage = await loadWorkspaceStorage({ backend: memory.backend, keys: [key], legacy });
    expect(storage.getItem(key)).toBe("old");
    expect(legacy.values.get(key)).toBe("old");
    expect(storage.unavailable?.name).toBe("QuotaExceededError");
    await expect(storage.setItem(key, "next")).rejects.toMatchObject({ name: "QuotaExceededError" });
  });

  it("when IndexedDB can't be opened, still shows the old save and every write fails as unavailable", async () => {
    const legacy = legacyStorage({ [key]: "old" });
    const storage = await loadWorkspaceStorage({ backend: new DOMException("blocked", "SecurityError"), keys: [key], legacy });
    expect(storage.getItem(key)).toBe("old");
    expect(storage.unavailable?.name).toBe("SecurityError");
    await expect(storage.setItem(key, "next")).rejects.toMatchObject({ name: "SecurityError" });
  });

  it("updates its copy at once, stores in the background and reports a failed write", async () => {
    const memory = memoryBackend();
    const storage = await loadWorkspaceStorage({ backend: memory.backend, keys: [key] });
    const written = storage.setItem(key, "a");
    expect(storage.getItem(key)).toBe("a");
    await written;
    expect(memory.values.get(key)).toBe("a");

    memory.fail(new DOMException("full", "QuotaExceededError"));
    await expect(storage.setItem(key, "b")).rejects.toMatchObject({ name: "QuotaExceededError" });
    // A later write tries again.
    memory.fail(null);
    await storage.setItem(key, "c");
    expect(memory.values.get(key)).toBe("c");
  });

  it("writes one value at a time and skips values replaced while waiting", async () => {
    const memory = memoryBackend();
    const storage = await loadWorkspaceStorage({ backend: memory.backend, keys: [key] });
    const release = memory.hold();
    const first = storage.setItem(key, "1");
    // "1" is being written (held); "2" and "3" wait, and only the newer goes.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = storage.setItem(key, "2");
    const third = storage.setItem(key, "3");
    release();
    await Promise.all([first, second, third]);
    expect(memory.writes).toEqual(["1", "3"]);
    expect(memory.values.get(key)).toBe("3");
  });

  it("hears about writes from other tabs, so a stale save can be noticed", async () => {
    const [one, two] = channelPair();
    const shared = memoryBackend({ [key]: "start" });
    const tabOne = await loadWorkspaceStorage({ backend: shared.backend, channel: one, keys: [key] });
    const tabTwo = await loadWorkspaceStorage({ backend: shared.backend, channel: two, keys: [key] });
    await tabOne.setItem(key, "from tab one");
    await heard();
    expect(tabTwo.getItem(key)).toBe("from tab one");
    await tabOne.removeItem(key);
    await heard();
    expect(tabTwo.getItem(key)).toBeNull();
    expect(shared.values.has(key)).toBe(false);
  });

  it("broadcasts only the key, and the other tab reads the stored value", async () => {
    const [one, two] = channelPair();
    const posted: unknown[] = [];
    const spy: WorkspaceChannel = { ...one, post: (message) => { posted.push(message); one.post(message); } };
    const shared = memoryBackend({ [key]: "start" });
    const tabOne = await loadWorkspaceStorage({ backend: shared.backend, channel: spy, keys: [key] });
    const tabTwo = await loadWorkspaceStorage({ backend: shared.backend, channel: two, keys: [key] });
    await tabOne.setItem(key, "x".repeat(1_000));
    expect(posted).toEqual([{ key }]);
    await heard();
    expect(tabTwo.getItem(key)).toBe("x".repeat(1_000));
  });
});
