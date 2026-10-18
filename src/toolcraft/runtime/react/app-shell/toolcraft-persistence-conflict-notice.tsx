import * as React from "react";

import { Alert, AlertDescription, AlertTitle } from "@/toolcraft/ui/components/composites";
import { Button } from "@/toolcraft/ui/components/primitives";

import type { ToolcraftPersistenceWriteResult } from "../../state/persistence-controller";
import { useToolcraftPersistenceStatus } from "./use-toolcraft-persistence";

type FailureReason = Extract<ToolcraftPersistenceWriteResult, { status: "failed" }>["reason"];

/**
 * Posta fork: an app-provided way to keep the unsaved work (Posta: Download
 * project), offered when saving fails because storage is full or blocked.
 */
export type ToolcraftPersistenceBackupAction = Readonly<{ label: string; run: () => void }>;
export const ToolcraftPersistenceBackupContext = React.createContext<ToolcraftPersistenceBackupAction | null>(null);

const failureCopy: Partial<Record<FailureReason, { description: string; title: string }>> = {
  quota: {
    description:
      "This browser's storage for this site is full, so your latest changes are only in this tab and are lost if you close it. Download them now, then remove media you no longer use to free space.",
    title: "Can't save: storage is full",
  },
  unavailable: {
    description:
      "This browser isn't letting the site store anything (a private window, or site data is blocked), so your work is only in this tab and is lost if you close it. Download it to keep it.",
    title: "Can't save in this browser",
  },
  unknown: {
    description: "Your latest changes are only in this tab and are lost if you close it. Download them to keep them.",
    title: "Can't save your changes",
  },
};

// Posta fork: besides another tab's save (stale-snapshot), also report saves
// that fail because storage is full or blocked; Toolcraft only reported the
// first, so a full disk lost work silently.
export function ToolcraftPersistenceConflictNotice() {
  const status = useToolcraftPersistenceStatus();
  const backup = React.useContext(ToolcraftPersistenceBackupContext);
  // Every edit retries the save (status "pending"): keep the notice up until
  // a save succeeds instead of flashing it on and off.
  const [failure, setFailure] = React.useState<FailureReason | null>(null);
  React.useEffect(() => {
    if (status.status === "failed") setFailure(status.reason);
    else if (status.status !== "pending") setFailure(null);
  }, [status]);

  if (failure === "stale-snapshot") {
    return (
      <Alert aria-label="Workspace saving paused" className="absolute bottom-16 left-3 z-50 max-w-96">
        <AlertTitle>Saving paused</AlertTitle>
        <AlertDescription>
          Another tab changed this workspace. Your changes remain in this tab. Reloading opens the
          saved workspace and discards this tab's unsaved changes.
        </AlertDescription>
        <Button onClick={() => window.location.reload()}>Reload saved workspace</Button>
      </Alert>
    );
  }

  const copy = failure ? failureCopy[failure] : undefined;
  if (!copy) return null;
  return (
    <Alert
      aria-label="Workspace not saved"
      className="absolute bottom-16 left-3 z-50 max-w-96"
      data-toolcraft-persistence-notice={failure ?? undefined}
      variant="destructive"
    >
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{copy.description}</AlertDescription>
      {backup ? <Button onClick={backup.run}>{backup.label}</Button> : null}
    </Alert>
  );
}
