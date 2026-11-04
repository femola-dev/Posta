"use client";

import * as React from "react";
import {
  Actions,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PanelAssetIcon,
  panelIcons,
} from "@/toolcraft/ui";

import type {
  ToolcraftActionSchema,
  ToolcraftControlSchema,
} from "../../../schema/types";
import {
  readToolcraftStillExportFormat,
  readToolcraftVideoExportFormat,
  toolcraftImageExportFormatTarget,
  toolcraftVideoExportFormatTarget,
} from "../../../export/artifact-export-settings";
import {
  getToolcraftVisibleExportActions,
  resolveToolcraftStillExportAction,
} from "../../../export/still-export-actions";
import { useToolcraftStore } from "../../app-shell/toolcraft-store-context";
import type { ReadonlyToolcraftState } from "../../../state/readonly-state";
import type { ToolcraftStoreDependency } from "../../../state/toolcraft-external-store-dependencies";
import { useToolcraftDependencySelector } from "../../app-shell/toolcraft-selectors";
import { PanelActionsStatus } from "./panel-actions-status";

export type ActionControlRunAction = (
  action: ToolcraftActionSchema,
  options?: { trackFooterPending?: boolean },
) => void;

export type ActionControlRenderArgs = {
  control: ToolcraftControlSchema;
  id: string;
  name: string;
  runAction: ActionControlRunAction;
};

function asActionSchemas(
  actions: readonly (ToolcraftActionSchema | string)[] | undefined,
): readonly ToolcraftActionSchema[] {
  return (actions ?? []).map((action) =>
    typeof action === "string"
      ? {
          label: action,
          value: action,
        }
      : action,
  );
}

function getActionLabel(action: ToolcraftActionSchema): string {
  return action.label ?? action.value;
}

function getDisplayActionLabel(
  action: ToolcraftActionSchema,
  state: ReadonlyToolcraftState,
): string {
  switch (action.role) {
    case "export-image": {
      const format = readToolcraftStillExportFormat(state);
      return format ? `Export ${format.toUpperCase()}` : "Export Image";
    }
    case "export-video": {
      const format = readToolcraftVideoExportFormat(state);
      return format
        ? `Export ${format === "webm" ? "WebM" : "MP4"}`
        : "Export Video";
    }
    default:
      return getActionLabel(action);
  }
}

function actionLabelsEqual(
  previous: readonly string[],
  next: readonly string[],
): boolean {
  return previous.length === next.length &&
    previous.every((label, index) => label === next[index]);
}

function RuntimePanelActions({
  actions,
  runAction,
}: {
  actions: readonly ToolcraftActionSchema[];
  runAction: ActionControlRunAction;
}): React.JSX.Element {
  const store = useToolcraftStore();
  const visibleActions = React.useMemo(
    () => getToolcraftVisibleExportActions(actions),
    [actions],
  );
  const dependencies = React.useMemo<ToolcraftStoreDependency[]>(() => {
    const targets = new Set<string>();
    for (const action of actions) {
      if (action.role === "export-image") {
        targets.add(toolcraftImageExportFormatTarget);
      }
      if (action.role === "export-video") {
        targets.add(toolcraftVideoExportFormatTarget);
      }
    }
    return [...targets].map((target) => ({ kind: "value", target }));
  }, [actions]);
  const labels = useToolcraftDependencySelector(
    React.useCallback(
      (state: ReadonlyToolcraftState) =>
        visibleActions.map((action) => getDisplayActionLabel(action, state)),
      [visibleActions],
    ),
    actionLabelsEqual,
    dependencies,
  );

  const run = (actionValue: string) => {
    const action = actions.find((item) => item.value === actionValue);
    if (action) {
      const selectedAction = resolveToolcraftStillExportAction(
        action,
        actions,
        readToolcraftStillExportFormat(store.getState()),
      );
      runAction(selectedAction, { trackFooterPending: true });
    }
  };

  const extra = exportMenuExtra?.() ?? null;

  // Posta: the Figma panel design's footer is one "Export as ..." button
  // whose menu lists the export actions, instead of a grid of buttons.
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<button className="posta-export-as" data-slot="panel-export-as" type="button" />}
        >
          <span>Export as…</span>
          <span className="posta-raised-key" aria-hidden="true">
            <PanelAssetIcon size={16} src={panelIcons.chevronBottom} />
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" sideOffset={6}>
          {visibleActions.map((action, index) => {
            const detail = exportMenuDetail?.(action, store.getState()) ?? null;
            return (
              <DropdownMenuItem aria-label={detail ? `${menuLabel(labels[index]!)}: ${detail}` : undefined} key={action.value} onClick={() => run(action.value)}>
                {menuLabel(labels[index]!)}
                {detail ? <span className="posta-export-detail">{detail}</span> : null}
              </DropdownMenuItem>
            );
          })}
          {extra ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={extra.run}>{extra.label}</DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <PanelActionsStatus />
    </div>
  );
}

// Posta: an app's own item below the exports (Choose export folder…). Its
// click is a user gesture, which a folder picker needs.
export type ToolcraftExportMenuExtra = Readonly<{ label: string; run: () => void }>;
let exportMenuExtra: (() => ToolcraftExportMenuExtra | null) | undefined;
export function installToolcraftExportMenuExtra(extra: (() => ToolcraftExportMenuExtra | null) | undefined): void {
  exportMenuExtra = extra;
}

// Posta: a note beside an export item saying what it covers ("Slide 2",
// "Every slide, in one .zip"); read when the menu opens.
let exportMenuDetail: ((action: ToolcraftActionSchema, state: ReadonlyToolcraftState) => string | null) | undefined;
export function installToolcraftExportMenuDetail(detail: typeof exportMenuDetail): void {
  exportMenuDetail = detail;
}

// Posta: under "Export as…", each item names only its output ("PNG",
// "MP4", "All slides"), not "Export PNG".
function menuLabel(label: string): string {
  const short = label.replace(/^Export\s+/iu, "");
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function renderActionControl({
  control,
  id,
  name,
  runAction,
}: ActionControlRenderArgs): React.ReactNode | null {
  switch (control.type) {
    case "actions": {
      const actions = asActionSchemas(control.actions);

      return (
        <Actions
          actions={actions.map((action) => ({
            icon: action.icon,
            label: action.label,
            value: action.value,
          }))}
          key={id}
          name={name}
          onAction={(actionValue) => {
            const action = actions.find((item) => item.value === actionValue);

            if (action) {
              runAction(action);
            }
          }}
          showLabel={control.label !== false}
        />
      );
    }

    case "panelActions": {
      const actions = asActionSchemas(control.actions);

      return (
        <RuntimePanelActions
          actions={actions}
          key={id}
          runAction={runAction}
        />
      );
    }

    default:
      return null;
  }
}
