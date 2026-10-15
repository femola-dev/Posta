"use client";
// Posta: several sections shown as one collapsible section, each under its own
// subheading, or several behind one dropdown that shows only the chosen one.
// Posta folds the runtime's Settings, Image Export and Video Export sections
// and its own GIF section into one "Settings" section: Canvas settings, then
// Export settings with an Image / Video / GIF dropdown. Each member stays its own schema
// section (ids, controls, footer actions and validation are unchanged); only
// the panel renders them together. Groups are registered by the app with
// setToolcraftControlsSectionGroups, like setToolcraftCanvasCenterResolver.

import * as React from "react";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { Button, PanelSection, StaticSelect, Tooltip, TooltipContent, TooltipTrigger } from "@/toolcraft/ui";

import type { ResolvedToolcraftControlSectionSchema } from "../../../schema/types";
import type { ToolcraftCommand } from "../../../state/types";
import type { ToolcraftControlRendererMap } from "../control-renderers";
import type { ActionControlRunAction } from "../renderers/controls-panel-action-renderer";
import type { ControlsPanelSetControlValue } from "./controls-panel-control-group";
import type { ControlEntry } from "./controls-panel-layout";
import { getControlsPanelSectionGroups } from "./controls-panel-section";

// One section under its subheading.
export type ToolcraftControlsSectionGroupSection = Readonly<{ sectionId: string; subtitle: string }>;
// Several sections behind a dropdown: only the chosen one's controls show.
export type ToolcraftControlsSectionGroupChoice = Readonly<{
  label: string;
  options: readonly Readonly<{ label: string; sectionId: string }>[];
  subtitle: string;
}>;

export type ToolcraftControlsSectionGroup = Readonly<{
  id: string;
  // In display order.
  members: readonly (ToolcraftControlsSectionGroupSection | ToolcraftControlsSectionGroupChoice)[];
  title: string;
}>;

let sectionGroups: readonly ToolcraftControlsSectionGroup[] = [];

export function setToolcraftControlsSectionGroups(groups: readonly ToolcraftControlsSectionGroup[]): void {
  sectionGroups = groups;
}

/** Every section id the group shows, in display order. */
export function getToolcraftControlsSectionGroupIds(group: ToolcraftControlsSectionGroup): string[] {
  return group.members.flatMap((member) => ("options" in member ? member.options.map((option) => option.sectionId) : [member.sectionId]));
}

export function getToolcraftControlsSectionGroup(sectionId: string): ToolcraftControlsSectionGroup | null {
  return sectionGroups.find((group) => getToolcraftControlsSectionGroupIds(group).includes(sectionId)) ?? null;
}

export type GroupedSection = Readonly<{
  entries: readonly ControlEntry[];
  section: ResolvedToolcraftControlSectionSchema;
}>;

// The dropdown choice survives the section collapsing (which unmounts it).
const chosenOptions = new Map<string, string>();

export function ControlsPanelSectionGroup({
  collapsed,
  collapseKey,
  controlRenderers,
  dispatch,
  dispatchCommand,
  group,
  keyframesSupported,
  navigationId,
  onCollapsedChange,
  runAction,
  sections,
  setControlValue,
  vectorPadShape,
}: Readonly<{
  collapsed: boolean;
  // A member section's id: the runtime keeps collapse state per section.
  collapseKey: string;
  controlRenderers?: ToolcraftControlRendererMap;
  dispatch: React.Dispatch<ToolcraftCommand>;
  dispatchCommand: (command: ToolcraftCommand) => void;
  group: ToolcraftControlsSectionGroup;
  keyframesSupported: boolean;
  navigationId: string;
  onCollapsedChange: (sectionCollapseKey: string, collapsed: boolean) => void;
  runAction: ActionControlRunAction;
  // The group's sections that are visible, by id.
  sections: ReadonlyMap<string, GroupedSection>;
  setControlValue: ControlsPanelSetControlValue;
  vectorPadShape: "compact" | "square";
}>): React.JSX.Element {
  const [, rerender] = React.useReducer((n: number) => n + 1, 0);
  const resetLabel = `Reset ${group.title} section`;
  const targets = [...new Set([...sections.values()].flatMap(({ section }) =>
    Object.values(section.controls).filter((control) => control.type !== "panelActions").map((control) => control.target)))];
  const controlsOf = ({ entries, section }: GroupedSection) => getControlsPanelSectionGroups({
    controlRenderers,
    dispatch,
    dispatchCommand,
    entries,
    headerKeyframeTarget: null,
    keyframesSupported,
    runAction,
    section,
    setControlValue,
    vectorPadShape,
  });
  const subtitleClass = (index: number) => index > 0
    ? "block border-t border-[color:color-mix(in_oklab,var(--border)_8%,transparent)] pt-4 text-[11px] leading-4 font-medium tracking-[0.04em] text-[color:var(--muted-foreground)] uppercase"
    : "block text-[11px] leading-4 font-medium tracking-[0.04em] text-[color:var(--muted-foreground)] uppercase";
  // One flat list, so every control keeps the panel's usual spacing.
  const children = group.members.flatMap((member, index): React.ReactNode[] => {
    if (!("options" in member)) {
      const grouped = sections.get(member.sectionId);
      return grouped ? [
        <span className={subtitleClass(index)} data-toolcraft-controls-subsection={member.sectionId} key={`subtitle-${member.sectionId}`}>{member.subtitle}</span>,
        ...controlsOf(grouped),
      ] : [];
    }
    const options = member.options.filter((option) => sections.has(option.sectionId));
    if (options.length === 0) return [];
    const key = `${group.id}:${member.subtitle}`;
    const chosen = options.find((option) => option.sectionId === chosenOptions.get(key)) ?? options[0]!;
    return [
      <span className={subtitleClass(index)} data-toolcraft-controls-subsection={key} key={`subtitle-${key}`}>{member.subtitle}</span>,
      <StaticSelect
        ariaLabel={member.label}
        key={`choice-${key}`}
        onValueChange={(value) => {
          chosenOptions.set(key, value);
          rerender();
        }}
        options={options.map((option) => ({ label: option.label, value: option.sectionId }))}
        value={chosen.sectionId}
      />,
      ...controlsOf(sections.get(chosen.sectionId)!),
    ];
  });
  return (
    <PanelSection
      action={
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={resetLabel}
                data-control-section-reset-button=""
                onClick={() => dispatchCommand({ label: resetLabel, targets, type: "controls.resetTargets" })}
                size="icon-sm"
                type="button"
                variant="ghost"
              />
            }
          >
            <ArrowCounterClockwiseIcon />
          </TooltipTrigger>
          <TooltipContent side="top">{resetLabel}</TooltipContent>
        </Tooltip>
      }
      allowCompoundDividers={false}
      collapsed={collapsed}
      collapsible
      data-toolcraft-controls-section-anchor={navigationId}
      data-toolcraft-controls-section-group={group.id}
      data-toolcraft-panel-section=""
      onCollapsedChange={(nextCollapsed) => onCollapsedChange(collapseKey, nextCollapsed)}
      title={group.title}
    >
      {children}
    </PanelSection>
  );
}
