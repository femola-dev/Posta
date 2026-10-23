import * as React from "react";

import { Alert, AlertDescription, AlertTitle } from "@/toolcraft/ui/components/composites";
import { Button } from "@/toolcraft/ui/components/primitives";

import type { ToolcraftPersistenceWriteResult } from "../../state/persistence-controller";
import { useToolcraftPersistenceStatus } from "./use-toolcraft-persistence";

type FailureReason = Extract<ToolcraftPersistenceWriteResult, { status: "failed" }>["reason"];

const failureCopy: Partial<Record<FailureReason, { description: string; title: string }>> = {
  quota: {
    description:
      "Your latest changes are only in this tab. Free up disk space or remove unused media.",
    title: "Can't save: storage is full",
  },
  unavailable: {
    description:
      "Site data is blocked, so nothing is kept after you close this tab. Allow site data, then reload.",
    title: "Can't save in this browser",
  },
  unknown: {
    description: "Your latest changes are only in this tab.",
    title: "Can't save your changes",
  },
};

// Posta fork: besides another tab's save (stale-snapshot), also report saves
// that fail because storage is full or blocked; Toolcraft only reported the
// first, so a full disk lost work silently.
export function ToolcraftPersistenceConflictNotice() {
  const status = useToolcraftPersistenceStatus();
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
          Another tab changed this workspace. Reload to open it; this tab's changes are lost.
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
      // Posta: an opaque background; the alert's own tint let slides show through.
      className="absolute bottom-16 left-3 z-50 max-w-96 bg-[color:color-mix(in_oklab,var(--destructive)_10%,var(--background))]"
      data-toolcraft-persistence-notice={failure ?? undefined}
      variant="destructive"
    >
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{copy.description}</AlertDescription>
    </Alert>
  );
}
