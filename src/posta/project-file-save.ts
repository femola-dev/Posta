// Saving to a user-owned file. Acquire the destination during the click,
// build the archive afterwards, and publish success only after close commits.
export type ProjectWritable = {
  write(blob: Blob): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
};
export type ProjectFileHandle = {
  name: string;
  requestPermission?: (options: { mode: "readwrite" }) => Promise<"granted" | "denied" | "prompt">;
  createWritable(options?: { keepExistingData: boolean }): Promise<ProjectWritable>;
};
export type ProjectSaveTargetStore = {
  read(): Promise<ProjectFileHandle | null>;
  write(handle: ProjectFileHandle): Promise<void>;
  clear(): Promise<void>;
};
export type ProjectSaveResult =
  | { status: "saved" | "downloaded"; fileName: string }
  | { status: "cancelled" };
export type ProjectSaveState = Readonly<{ saving: boolean; fileName: string | null }>;

export function createProjectFileSaver({ pickFile, store, download }: {
  pickFile?: () => Promise<ProjectFileHandle>;
  store: ProjectSaveTargetStore;
  download: (blob: Blob, name: string) => void;
}) {
  let handle: ProjectFileHandle | null = null;
  let pending: Promise<ProjectSaveResult> | null = null;
  let generation = 0;
  let state: ProjectSaveState = { saving: false, fileName: null };
  const listeners = new Set<() => void>();
  const publish = (saving: boolean) => {
    state = { saving, fileName: handle?.name ?? null };
    for (const listener of listeners) listener();
  };
  return {
    supported: !!pickFile,
    getState: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async load() {
      if (!pickFile) return;
      const version = generation;
      try {
        const stored = await store.read();
        if (generation === version && !pending) { handle = stored; publish(false); }
      } catch { /* Saving still works without remembering the file. */ }
    },
    async forget() {
      generation++;
      handle = null;
      publish(!!pending);
      await store.clear();
    },
    save(build: () => Promise<Blob>, { saveAs = false, downloadOnly = false }: { saveAs?: boolean; downloadOnly?: boolean } = {}): Promise<ProjectSaveResult> {
      if (pending) return pending;
      const version = ++generation;
      const known = saveAs ? null : handle;
      // No await before these calls: pickers and permission requests require
      // the user activation from the Save button or keyboard shortcut.
      let destination: Promise<ProjectFileHandle | null>;
      try {
        destination = !pickFile || downloadOnly ? Promise.resolve(null)
          : known ? (known.requestPermission ? known.requestPermission({ mode: "readwrite" }).then((permission) => permission === "granted" ? known : null) : Promise.resolve(known))
          : pickFile();
      } catch (error) { destination = Promise.reject(error); }
      pending = (async (): Promise<ProjectSaveResult> => {
        let writable: ProjectWritable | null = null;
        try {
          const target = await destination;
          if (version !== generation || (pickFile && !target && !downloadOnly)) return { status: "cancelled" };
          const blob = await build();
          if (version !== generation) return { status: "cancelled" };
          if (!target) {
            download(blob, "posta-project.posta");
            // A normal download has no completion / cancellation callback.
            return { status: "downloaded", fileName: "posta-project.posta" };
          }
          writable = await target.createWritable({ keepExistingData: false });
          await writable.write(blob);
          if (version !== generation) { await writable.abort(); writable = null; return { status: "cancelled" }; }
          await writable.close();
          writable = null;
          if (version !== generation) return { status: "cancelled" };
          handle = target;
          await store.write(target).catch(() => undefined);
          return { status: "saved", fileName: target.name };
        } catch (error) {
          await writable?.abort().catch(() => undefined);
          if (error instanceof Error && error.name === "AbortError") return { status: "cancelled" };
          throw error;
        }
      })().finally(() => { pending = null; publish(false); });
      publish(true);
      return pending;
    },
  };
}
