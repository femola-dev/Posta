"use client";
// Posta: under the footer's Export as button, while an export runs, what it
// is doing and a Cancel button. The runtime's exports could already be
// cancelled (the export owner); nothing in the panel offered it.

import * as React from "react";
import { Button } from "@/toolcraft/ui";

import type { ToolcraftState } from "../../../state/types";
import type { ToolcraftStoreDependency } from "../../../state/toolcraft-external-store-dependencies";
import { useToolcraftExportOwner } from "../../app-shell/toolcraft-export-context";
import { useToolcraftDependencySelector } from "../../app-shell/toolcraft-selectors";

function ExportStatus(): React.JSX.Element | null {
  const owner = useToolcraftExportOwner();
  const status = React.useSyncExternalStore(owner.subscribe, owner.getStatus, owner.getStatus);
  // Posta: a quick export finishes without any visible sign; confirm it briefly.
  const [confirmed, setConfirmed] = React.useState<object | null>(null);
  React.useEffect(() => {
    if (status.phase !== "idle" || !status.completed) return;
    setConfirmed(status);
    const timer = window.setTimeout(() => setConfirmed(null), 4_000);
    return () => window.clearTimeout(timer);
  }, [status]);
  if (status.phase === "idle" && confirmed === status) {
    return <p aria-live="polite" className="m-0 truncate text-xs text-[color:var(--muted-foreground)]" data-slot="panel-export-done" role="status">Export finished.</p>;
  }
  if (status.phase !== "running" && status.phase !== "cancelling") return null;
  const cancelling = status.phase === "cancelling";
  const percent = Math.round(status.progress * 100);
  return (
    <div className="flex min-w-0 items-center gap-2" data-slot="panel-export-status">
      <p aria-live="polite" className="m-0 min-w-0 flex-1 truncate text-xs text-[color:var(--muted-foreground)]">
        {cancelling ? "Cancelling…" : `${status.detail ?? "Exporting"}… ${percent}%`}
      </p>
      <Button disabled={cancelling} onClick={owner.cancel} size="sm" type="button" variant="outline">
        Cancel export
      </Button>
    </div>
  );
}

export function PanelActionsStatus(): React.JSX.Element {
  return <ExportStatus />;
}
