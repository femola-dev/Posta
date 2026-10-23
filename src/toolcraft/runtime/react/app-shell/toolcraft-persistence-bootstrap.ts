import type { ResolvedToolcraftAppSchema } from "../../schema/resolved-app-schema";
import {
  getToolcraftPersistenceKey,
  parseToolcraftPersistenceSnapshotResult,
  type ToolcraftPersistenceCheckpoint,
} from "../../composition/public-persistence";
import { getToolcraftWorkspaceStorage } from "../../state/persistence-storage";
import type { ToolcraftInitialState } from "../../state/types";

export type ToolcraftPersistenceBootstrap = {
  blockedReason?: "incompatible-version";
  initialState?: ToolcraftInitialState;
  checkpoint?: ToolcraftPersistenceCheckpoint;
};

const emptyBootstrap: ToolcraftPersistenceBootstrap = {};

export function readToolcraftPersistenceBootstrap(
  schema: ResolvedToolcraftAppSchema,
  storageKind: "localStorage" | "sessionStorage" = "localStorage",
): ToolcraftPersistenceBootstrap {
  const storageKey = getToolcraftPersistenceKey(schema.persistence);

  if (!storageKey || typeof window === "undefined") {
    return emptyBootstrap;
  }

  try {
    const storage = getToolcraftWorkspaceStorage(storageKind);
    const snapshot = storage.getItem(storageKey);
    // Posta: storage that couldn't be opened still shows what it read, and
    // reports that it can't save from the start instead of after an edit.
    const checkpoint: ToolcraftPersistenceCheckpoint = {
      current: storage.unavailable
        ? { reason: storage.unavailable.name === "QuotaExceededError" ? "quota" : "unavailable", status: "failed" }
        : { snapshot },
    };
    const parsed = parseToolcraftPersistenceSnapshotResult(schema, snapshot);

    if (parsed.kind === "incompatible-version") {
      return {
        blockedReason: "incompatible-version",
        checkpoint,
      };
    }
    return parsed.kind === "current" ? { checkpoint, initialState: parsed.state } : { checkpoint };
  } catch {
    return { checkpoint: { current: { status: "failed", reason: "unavailable" } } };
  }
}
