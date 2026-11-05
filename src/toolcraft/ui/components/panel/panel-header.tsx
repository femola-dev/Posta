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
  // Posta fork: a click anywhere on the header row (the title included)
  // collapses or expands the panel, not just the chevron. The row is also the
  // panel's drag handle, so a press that moves is a drag and doesn't toggle:
  // the movement is watched on window, since the drag captures the pointer and
  // WebKit reports the click that ends a drag where the press began.
  // The chevron stays the keyboard's way to do it.
  const press = React.useRef<{ moved: boolean } | null>(null);
  const startPress = (event: React.PointerEvent<HTMLDivElement>): void => {
    const state = { moved: false };
    press.current = state;
    const { clientX: x, clientY: y } = event;
    const move = (next: PointerEvent): void => {
      if (Math.hypot(next.clientX - x, next.clientY - y) > 4) state.moved = true;
    };
    const end = (): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
  };
  return (
    <div className="shrink-0" data-slot="properties-panel-header-shell">
      <div
        className="flex h-9 touch-none items-center justify-between gap-3 pr-1 pl-3 hover:cursor-grab active:cursor-grabbing"
        data-panel-drag-handle=""
        data-slot="properties-panel-header"
        onClick={(event) => {
          const current = press.current;
          press.current = null;
          if (!current || current.moved || (event.target as Element).closest("button")) return;
          onToggleCollapsed();
        }}
        onPointerDown={startPress}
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
