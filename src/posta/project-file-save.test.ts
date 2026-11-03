import { describe, expect, it, vi } from "vitest";
import { createProjectFileSaver, type ProjectFileHandle, type ProjectSaveTargetStore } from "./project-file-save";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup() {
  let stored: ProjectFileHandle | null = null;
  let contents = "previous contents";
  const handle: ProjectFileHandle = {
    name: "my-project.posta",
    requestPermission: vi.fn(async () => "granted" as const),
    createWritable: vi.fn(async () => {
      let staged = "";
      return {
        write: vi.fn(async (blob: Blob) => { staged = await blob.text(); }),
        close: vi.fn(async () => { contents = staged; }),
        abort: vi.fn(async () => undefined),
      };
    }),
  };
  const store: ProjectSaveTargetStore = {
    read: vi.fn(async () => stored),
    write: vi.fn(async (value) => { stored = value; }),
    clear: vi.fn(async () => { stored = null; }),
  };
  const pickFile = vi.fn(async () => handle), download = vi.fn();
  const saver = createProjectFileSaver({ pickFile, store, download });
  return { saver, handle, pickFile, store, download, contents: () => contents };
}

describe("project file saving", () => {
  it("waits for the Save dialog before building or writing", async () => {
    const file = deferred<ProjectFileHandle>();
    const { handle, store, download } = setup();
    const build = vi.fn(async () => new Blob(["new work"]));
    const pickFile = vi.fn(() => file.promise);
    const saver = createProjectFileSaver({ pickFile, store, download });
    const saving = saver.save(build);
    expect(pickFile).toHaveBeenCalledOnce();
    expect(build).not.toHaveBeenCalled();
    expect(handle.createWritable).not.toHaveBeenCalled();
    expect(store.write).not.toHaveBeenCalled();
    file.resolve(handle);
    expect(await saving).toEqual({ status: "saved", fileName: handle.name });
  });
  it("overwrites the same file on subsequent saves and truncates old contents", async () => {
    const { saver, pickFile, handle, contents } = setup();
    await saver.save(async () => new Blob(["longer first save"]));
    await saver.save(async () => new Blob(["new"]));
    expect(contents()).toBe("new");
    expect(pickFile).toHaveBeenCalledOnce();
    expect(handle.requestPermission).toHaveBeenCalledOnce();
    expect(handle.createWritable).toHaveBeenLastCalledWith({ keepExistingData: false });
  });
  it("does not report success or remember a file until close finishes", async () => {
    const { handle, store, download } = setup();
    const written = deferred<void>(), closed = deferred<void>();
    handle.createWritable = async () => ({ write: async () => { written.resolve(); }, close: () => closed.promise, abort: async () => undefined });
    const saver = createProjectFileSaver({ pickFile: async () => handle, store, download });
    let completed = false;
    const saving = saver.save(async () => new Blob(["data"])).then((result) => { completed = true; return result; });
    await written.promise;
    expect(completed).toBe(false);
    expect(saver.getState()).toEqual({ saving: true, fileName: null });
    expect(store.write).not.toHaveBeenCalled();
    closed.resolve();
    expect((await saving).status).toBe("saved");
    expect(saver.getState()).toEqual({ saving: false, fileName: handle.name });
  });
  it("silently cancels a dismissed picker without building, writing or remembering", async () => {
    const { store, download } = setup();
    const build = vi.fn(async () => new Blob());
    const saver = createProjectFileSaver({ pickFile: async () => { throw new DOMException("Cancelled", "AbortError"); }, store, download });
    expect(await saver.save(build)).toEqual({ status: "cancelled" });
    expect(build).not.toHaveBeenCalled();
    expect(store.write).not.toHaveBeenCalled();
    expect(saver.getState().saving).toBe(false);
  });
  it.each(["write", "close"] as const)("aborts a failed %s and keeps the previously saved file association", async (failure) => {
    const { saver, handle, store, contents } = setup();
    await saver.save(async () => new Blob(["saved work"]));
    const abort = vi.fn(async () => undefined);
    handle.createWritable = async () => ({
      write: async () => { if (failure === "write") throw new Error("Disk full"); },
      close: async () => { if (failure === "close") throw new Error("Disk full"); },
      abort,
    });
    await expect(saver.save(async () => new Blob(["unsaved work"]))).rejects.toThrow("Disk full");
    expect(abort).toHaveBeenCalledOnce();
    expect(contents()).toBe("saved work");
    expect(store.write).toHaveBeenCalledOnce();
    expect(saver.getState()).toEqual({ saving: false, fileName: handle.name });
  });
  it("loads the handle after a restart and requests permission directly in the next Save call", async () => {
    const { handle, store, download, pickFile } = setup();
    await store.write(handle);
    const saver = createProjectFileSaver({ pickFile, store, download });
    await saver.load();
    expect(handle.requestPermission).not.toHaveBeenCalled();
    const saving = saver.save(async () => new Blob(["new"]));
    expect(handle.requestPermission).toHaveBeenCalledOnce();
    await saving;
    expect(pickFile).not.toHaveBeenCalled();
  });
  it("does not build or write when permission is refused", async () => {
    const { handle, store, download, pickFile } = setup();
    handle.requestPermission = async () => "denied";
    await store.write(handle);
    const saver = createProjectFileSaver({ pickFile, store, download });
    await saver.load();
    const build = vi.fn(async () => new Blob());
    expect(await saver.save(build)).toEqual({ status: "cancelled" });
    expect(build).not.toHaveBeenCalled();
    expect(handle.createWritable).not.toHaveBeenCalled();
    expect(saver.getState().fileName).toBe(handle.name);
  });
  it("keeps the original target when Save as is cancelled", async () => {
    const { saver, pickFile, handle } = setup();
    await saver.save(async () => new Blob(["saved"]));
    pickFile.mockRejectedValueOnce(new DOMException("Cancelled", "AbortError"));
    expect(await saver.save(async () => new Blob(["next"]), { saveAs: true })).toEqual({ status: "cancelled" });
    expect(saver.getState().fileName).toBe(handle.name);
    expect((await saver.save(async () => new Blob(["retry"])))).toMatchObject({ status: "saved", fileName: handle.name });
  });
  it("shares an in-flight Save so repeat shortcuts cannot open more dialogs", async () => {
    const pick = deferred<ProjectFileHandle>();
    const { handle, store, download } = setup();
    const pickFile = vi.fn(() => pick.promise), build = vi.fn(async () => new Blob());
    const saver = createProjectFileSaver({ pickFile, store, download });
    const first = saver.save(build), second = saver.save(build);
    expect(second).toBe(first);
    pick.resolve(handle);
    await first;
    expect(pickFile).toHaveBeenCalledOnce();
    expect(build).toHaveBeenCalledOnce();
  });
  it("ignores a stale startup read after choosing a new file", async () => {
    const old = deferred<ProjectFileHandle | null>();
    const { handle, store, download, pickFile } = setup();
    store.read = () => old.promise;
    const saver = createProjectFileSaver({ pickFile, store, download });
    const loading = saver.load();
    await saver.save(async () => new Blob());
    old.resolve({ ...handle, name: "old-project.posta" }); await loading;
    expect(saver.getState().fileName).toBe(handle.name);
  });
  it("forgets the destination when another project replaces the workspace", async () => {
    const { saver, pickFile, handle, store } = setup();
    await saver.save(async () => new Blob());
    await saver.forget();
    expect(store.clear).toHaveBeenCalledOnce();
    expect(saver.getState().fileName).toBeNull();
    await saver.save(async () => new Blob());
    expect(pickFile).toHaveBeenCalledTimes(2);
    expect(saver.getState().fileName).toBe(handle.name);
  });
  it("treats an ordinary download as unconfirmed rather than saved", async () => {
    const { store, download } = setup();
    const saver = createProjectFileSaver({ store, download });
    expect(await saver.save(async () => new Blob(["data"]))).toMatchObject({ status: "downloaded" });
    expect(store.write).not.toHaveBeenCalled();
    expect(saver.getState().fileName).toBeNull();
  });
  it("can explicitly download a copy without changing the file used by Save", async () => {
    const { saver, pickFile, download, handle, contents } = setup();
    await saver.save(async () => new Blob(["saved"]));
    expect((await saver.save(async () => new Blob(["copy"]), { downloadOnly: true })).status).toBe("downloaded");
    expect(download).toHaveBeenCalledOnce();
    expect(contents()).toBe("saved");
    expect(saver.getState().fileName).toBe(handle.name);
    await saver.save(async () => new Blob(["next"]));
    expect(pickFile).toHaveBeenCalledOnce();
    expect(contents()).toBe("next");
  });
});
