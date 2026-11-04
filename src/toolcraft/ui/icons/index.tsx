// Posta: the controls panel's icons are the Figma panel design's own SVGs
// (Personal Brand file, node 59:144), used as drawn. They are imported as
// markup (`?raw`) and drawn inline, never as <img>: the design's #FAFAFA
// becomes currentColor, so each icon takes the panel's text color (and the
// light theme's) while keeping the design's own opacities.

import arrowLoopDownLeft from "./arrow-loop-down-left.svg?raw";
import chevronBottom from "./chevron-bottom.svg?raw";
import chevronTop from "./chevron-top.svg?raw";
import cloudUpload from "./cloud-upload.svg?raw";
import crossMedium from "./cross-medium.svg?raw";
import pause from "./pause.svg?raw";
import play from "./play.svg?raw";
import questionmarkCircle from "./questionmark-circle.svg?raw";
import sectionHelp from "./section-help.svg?raw";
import selectChevron from "./select-chevron.svg?raw";

import { cn } from "../lib/utils";

export const panelIcons = {
  /** 12 px: a section's reset button. */
  arrowLoopDownLeft,
  /** 16 px: the footer's Export as menu. */
  chevronBottom,
  /** 16 px: the panel header's collapse button. */
  chevronTop,
  /** 14 px: an upload button (Upload SVG, Upload Logo, Upload Font File). */
  cloudUpload,
  /** 12 px: closes the color picker. */
  crossMedium,
  /** 20 px: the playback chip while playing. */
  pause,
  /** 20 px: the playback chip while paused (drawn to match pause). */
  play,
  /** 14 px: a field's help button, and Insert's and Selection's section help. */
  questionmarkCircle,
  /** 14 px: the section help on Slides. */
  sectionHelp,
  /** 14 px: a select's chevron, drawn pointing up and flipped. */
  selectChevron,
} as const;

type ParsedIcon = { body: string; viewBox: string };
const parsed = new Map<string, ParsedIcon>();

/** The SVG's viewBox and inner markup, recolored and with its clip paths
    (each the icon's own square, so they clip nothing) and ids dropped, so
    many copies on one page don't share ids. */
function parseIcon(svg: string): ParsedIcon {
  let icon = parsed.get(svg);
  if (!icon) {
    const viewBox = /viewBox="([^"]+)"/u.exec(svg)?.[1] ?? "0 0 16 16";
    const body = (/<svg[^>]*>([\s\S]*)<\/svg>/u.exec(svg)?.[1] ?? "")
      .replace(/<defs>[\s\S]*?<\/defs>/gu, "")
      .replace(/\s(?:id|clip-path)="[^"]*"/gu, "")
      .replace(/#FAFAFA/giu, "currentColor")
      // No whitespace text between tags: it would join a button's text.
      .replace(/>\s+</gu, "><")
      .trim();
    icon = { body, viewBox };
    parsed.set(svg, icon);
  }
  return icon;
}

/** One of the design's SVG icons at its own size, drawn inline. `src` is the
    icon's SVG markup (an `.svg?raw` import). */
export function PanelAssetIcon({ className, size, src }: { className?: string; size: number; src: string }) {
  const { body, viewBox } = parseIcon(src);
  return (
    <svg
      aria-hidden="true"
      className={cn("posta-panel-icon pointer-events-none block shrink-0 select-none", className)}
      dangerouslySetInnerHTML={{ __html: body }}
      data-slot="panel-asset-icon"
      fill="none"
      focusable="false"
      height={size}
      viewBox={viewBox}
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    />
  );
}
