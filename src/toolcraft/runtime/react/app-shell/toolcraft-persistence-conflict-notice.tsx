import * as React from "react";

import { Alert, AlertDescription, AlertTitle } from "@/toolcraft/ui/components/composites";
import { Button } from "@/toolcraft/ui/components/primitives";

import type { ToolcraftPersistenceWriteResult } from "../../state/persistence-controller";
import { useToolcraftPersistenceStatus } from "./use-toolcraft-persistence";

type FailureReason = Extract<ToolcraftPersistenceWriteResult, { status: "failed" }>["reason"];

// Posta fork: recovery UI can rescue the live workspace without the runtime
// depending on Posta's project format. Suppress this tab's notice while opening.
export const ToolcraftPersistenceBackupContext = React.createContext<{
  save: () => Promise<string>;
  isOpening: () => boolean;
  subscribeOpening: (listener: () => void) => () => void;
  saveLabel?: string;
  /** Posta: replaces the "Site data is blocked" text when storage didn't answer in time. */
  unavailableDescription?: () => string | undefined;
} | null>(null);
const noOpeningSubscription = () => () => undefined;
const notOpening = () => false;

const failureCopy: Partial<Record<FailureReason, { description: string; title: string }>> = {
  quota: {
    description:
      "Your latest changes are only in this tab. Save a copy to keep them, then free up space.",
    title: "Can't save: storage is full",
  },
  unavailable: {
    description:
      "Site data is blocked, so nothing is kept after you close this tab. Save a copy to keep your work, or allow site data and reload.",
    title: "Can't save in this browser",
  },
  unknown: {
    description: "Your latest changes are only in this tab. Save a copy to keep them.",
    title: "Can't save your changes",
  },
};

// Posta fork: besides another tab's save (stale-snapshot), also report saves
// that fail because storage is full or blocked; Toolcraft only reported the
// first, so a full disk lost work silently.
export function ToolcraftPersistenceConflictNotice() {
  const status = useToolcraftPersistenceStatus();
  const backup = React.useContext(ToolcraftPersistenceBackupContext);
  const opening = React.useSyncExternalStore(backup?.subscribeOpening ?? noOpeningSubscription, backup?.isOpening ?? notOpening, notOpening);
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState("");
  // Every edit retries the save (status "pending"): keep the notice up until
  // a save succeeds instead of flashing it on and off.
  const [failure, setFailure] = React.useState<FailureReason | null>(null);
  React.useEffect(() => {
    if (status.status === "failed") setFailure(status.reason);
    else if (status.status !== "pending") setFailure(null);
  }, [status]);

  const saveCopy = () => {
    if (!backup) return;
    setSaving(true); setMessage("");
    void backup.save().then(setMessage, (error: unknown) => setMessage(error instanceof Error ? error.message : "Couldn't save a copy. Please try again.")).finally(() => setSaving(false));
  };

  if (opening) return null;
  if (failure === "stale-snapshot") {
    return (
      // Posta: a compact card in the middle of the canvas, since this tab
      // can't save until it reloads (chrome-skin.css styles it).
      <Alert
        aria-label="Workspace saving paused"
        className="absolute top-1/2 left-1/2 z-50 w-72 -translate-x-1/2 -translate-y-1/2"
        data-toolcraft-persistence-notice="stale-snapshot"
      >
        <AlertTitle>Saving paused</AlertTitle>
        <AlertDescription>
          {backup
            ? "Another tab changed this workspace. Save this tab's work to a file to keep it, then reload to open the newer work."
            : "Another tab changed this workspace. Reload to open it; this tab's changes are lost."}
        </AlertDescription>
        {/* Posta fork: Reload alone threw this tab's edits away; the other
            failure notices already offered a copy. */}
        <div className="flex gap-2">
          {backup && <Button disabled={saving} onClick={saveCopy} size="sm">{saving ? "Saving…" : backup.saveLabel ?? "Save a copy"}</Button>}
          <Button onClick={() => window.location.reload()} size="sm" variant={backup ? "outline" : "default"}>Reload</Button>
        </div>
        {message && <p role="status">{message}</p>}
      </Alert>
    );
  }

  const copy = failure ? failureCopy[failure] : undefined;
  if (!copy) return null;
  return (
    <Alert
      aria-label="Workspace not saved"
      // Posta: an opaque background; the alert's own tint let slides show through.
      className="absolute bottom-16 left-3 z-50 max-w-96 bg-[color:color-mix(in_oklab,var(--destructive)_10%,var(--background))]"
      data-toolcraft-persistence-notice={failure ?? undefined}
      variant="destructive"
    >
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{(failure === "unavailable" && backup?.unavailableDescription?.()) || copy.description}</AlertDescription>
      {backup && <Button disabled={saving} onClick={saveCopy} size="sm">{saving ? "Saving…" : backup.saveLabel ?? "Save a copy"}</Button>}
      {message && <p role="status">{message}</p>}
    </Alert>
  );
}
