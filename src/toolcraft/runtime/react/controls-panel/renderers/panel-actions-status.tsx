"use client";
// Posta: under the footer's export buttons, a note saying what each button
// exports (set by the app with setToolcraftPanelActionsNote, like
// setToolcraftControlsSectionGroups) and, while an export runs, what it is
// doing and a Cancel button. The runtime's exports could already be
// cancelled (the export owner); nothing in the panel offered it.

import * as React from "react";
import { Button } from "@/toolcraft/ui";

import type { ToolcraftState } from "../../../state/types";
import type { ToolcraftStoreDependency } from "../../../state/toolcraft-external-store-dependencies";
import { useToolcraftExportOwner } from "../../app-shell/toolcraft-export-context";
import { useToolcraftDependencySelector } from "../../app-shell/toolcraft-selectors";

export type ToolcraftPanelActionsNote = Readonly<{
  dependencies: readonly ToolcraftStoreDependency[];
  read: (state: ToolcraftState) => string;
}>;

let panelActionsNote: ToolcraftPanelActionsNote | null = null;

export function setToolcraftPanelActionsNote(note: ToolcraftPanelActionsNote | null): void {
  panelActionsNote = note;
}

const sameText = (left: string, right: string) => left === right;

function PanelActionsNote({ note }: { note: ToolcraftPanelActionsNote }): React.JSX.Element {
  const text = useToolcraftDependencySelector(note.read, sameText, note.dependencies);
  return (
    <p className="m-0 text-xs leading-snug text-[color:var(--muted-foreground)]" data-slot="panel-actions-note">
      {text}
    </p>
  );
}

function ExportStatus(): React.JSX.Element | null {
  const owner = useToolcraftExportOwner();
  const status = React.useSyncExternalStore(owner.subscribe, owner.getStatus, owner.getStatus);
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
  const note = panelActionsNote;
  return (
    <>
      <ExportStatus />
      {note ? <PanelActionsNote note={note} /> : null}
    </>
  );
}
