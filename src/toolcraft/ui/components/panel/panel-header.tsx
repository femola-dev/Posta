"use client";

import * as React from "react";

import { PanelAssetIcon, panelIcons } from "../../icons";
import {
  PanelIconButton,
  stopPanelHeaderButtonPointerDown,
} from "./panel-icon-button";

type PanelHeaderProps = {
  collapsed: boolean;
  collapseLabel?: string;
  expandLabel?: string;
  // Posta: kept for the panel's API, but the header no longer shows Reset
  // controls. The Figma panel design has only the collapse chevron; Settings
  // keeps its own reset, and Posta's other sections opt out of resets.
  onResetControls?: () => void;
  onToggleCollapsed: () => void;
  title: string;
};

export function PanelHeader({
  collapsed,
  collapseLabel = "Collapse controls",
  expandLabel = "Expand controls",
  onToggleCollapsed,
  title,
}: PanelHeaderProps): React.JSX.Element {
  return (
    <div className="shrink-0" data-slot="properties-panel-header-shell">
      <div
        className="flex h-9 touch-none items-center justify-between gap-3 pr-1 pl-3 hover:cursor-grab active:cursor-grabbing"
        data-panel-drag-handle=""
        data-slot="properties-panel-header"
      >
        <p className="m-0 min-w-0 truncate text-xs-plus font-bold text-[color:var(--foreground)]">
          {title}
        </p>
        <div className="inline-flex shrink-0 items-center gap-1">
          <PanelIconButton
            label={collapsed ? expandLabel : collapseLabel}
            onClick={onToggleCollapsed}
            onPointerDown={stopPanelHeaderButtonPointerDown}
          >
            <PanelAssetIcon className={collapsed ? "rotate-180" : undefined} size={16} src={panelIcons.chevronTop} />
          </PanelIconButton>
        </div>
      </div>
    </div>
  );
}
