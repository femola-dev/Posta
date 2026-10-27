// The Typography font picker: search across uploaded fonts and fonts installed
// on this computer. Only the rows in view are rendered, so a Mac with 1,500
// families opens instantly. Each row shows its font in its own typeface:
// uploaded fonts are loaded already, installed ones load as their rows come
// into view (from their file bytes, so Brave and Safari draw them too).
// The tray is the redesign's (Figma, Personal Brand 120:9453): Built in,
// Uploaded fonts and On your machine, each under a centered heading, with
// the previewed font at the foot.

import { HardDrive } from "lucide-react";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { Button, Input, PanelAssetIcon, Popover, PopoverContent, PopoverTrigger } from "@/toolcraft/ui";

import { cssFontFamily, type FontFamilyEntry } from "../posta/font-library";
import { ensureInstalledFace, loadInstalledFonts, useInstalledFonts } from "../posta/installed-fonts";
import { chooseFontFiles } from "./font-upload";
import type { FontSource } from "../posta/layout";
import styles from "./FontPicker.module.css";
import fontChevron from "./panel-icons/font-chevron.svg?raw";

export type FontChoice = Readonly<{ family: string | null; source: FontSource }>;

type Row =
  | Readonly<{ kind: "header"; label: string }>
  // `empty` is a section's centered placeholder; other notes read as steps.
  | Readonly<{ empty?: boolean; kind: "note"; label: string }>
  // `prompt` is the centered, two-line invitation to read installed fonts.
  | Readonly<{ action: "read" | "upload"; kind: "action"; label: string; prompt?: boolean }>
  | Readonly<{ choice: FontChoice; kind: "option"; label: string }>;

// Brave reads the font list far slower than Chrome (over a minute, AGENTS.md).
const isBrave = () => typeof navigator !== "undefined" && "brave" in navigator;

const rowHeight = 30;
// The two-line prompt under On your machine.
const promptHeight = 44;
const listHeight = 300;
const overscan = 6;

const heightOf = (row: Row) => (row.kind === "action" && row.prompt ? promptHeight : rowHeight);

function sameChoice(a: FontChoice | null, b: FontChoice): boolean {
  return a !== null && a.family === b.family && (a.family === null || a.source === b.source);
}

export function FontPicker({
  onPick,
  placeholder,
  uploaded,
  value,
}: Readonly<{
  onPick: (choice: FontChoice) => void;
  placeholder: string;
  uploaded: readonly FontFamilyEntry[];
  value: FontChoice | null;
}>) {
  const installed = useInstalledFonts();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [scrollTop, setScrollTop] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  // Seconds spent reading installed fonts, shown while it runs.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (installed.status !== "loading") return;
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [installed.status]);

  const rows = useMemo<Row[]>(() => {
    const needle = query.trim().toLowerCase();
    const matches = (family: string) => needle === "" || family.toLowerCase().includes(needle);
    const result: Row[] = [];
    // Built-in fonts come with Posta and work in every browser.
    const builtInRows = uploaded.filter((entry) => entry.bundled && matches(entry.family));
    const systemFont = matches("system font");
    if (builtInRows.length || systemFont) {
      result.push({ kind: "header", label: "Built in" });
      for (const entry of builtInRows) result.push({ choice: { family: entry.family, source: "uploaded" }, kind: "option", label: entry.family });
      // The browser's own font, which every browser has.
      if (systemFont) result.push({ choice: { family: null, source: "uploaded" }, kind: "option", label: "System font" });
    }
    result.push({ kind: "header", label: "Uploaded fonts" });
    const uploadedRows = uploaded.filter((entry) => !entry.bundled && matches(entry.family));
    for (const entry of uploadedRows) {
      result.push({ choice: { family: entry.family, source: "uploaded" }, kind: "option", label: entry.family });
    }
    if (uploadedRows.length === 0) {
      result.push({ empty: true, kind: "note", label: needle === "" || !uploaded.some((entry) => !entry.bundled) ? "Your uploaded fonts show here" : "No uploaded fonts match." });
    }
    result.push({ kind: "header", label: "On your machine" });
    if (installed.status === "ready") {
      const installedRows = installed.families.filter((entry) => matches(entry.family));
      for (const entry of installedRows) {
        result.push({ choice: { family: entry.family, source: "installed" }, kind: "option", label: entry.family });
      }
      if (installedRows.length === 0) result.push({ kind: "note", label: "No installed fonts match." });
    } else if (installed.status === "unsupported") {
      // Safari and Firefox can't list installed fonts: their files can be
      // uploaded instead (they live in ~/Library/Fonts or /Library/Fonts).
      result.push({ action: "upload", kind: "action", label: "Upload font files…", prompt: true });
    } else if (installed.status === "asking") {
      // Chrome's prompt can be just an icon in the address bar.
      result.push({ kind: "note", label: "Your browser is asking to share your fonts:" });
      result.push({ kind: "note", label: "click Allow by the address bar." });
    } else if (installed.status === "loading") {
      result.push({ kind: "note", label: `Reading installed fonts… ${elapsed} s` });
      result.push({ kind: "note", label: isBrave() ? "Brave takes 1–2 minutes the first time;" : "This takes up to 20 seconds the first time;" });
      result.push({ kind: "note", label: "after that the list opens at once." });
    } else if (installed.status === "denied") {
      result.push({ kind: "note", label: "Fonts are blocked for this site." });
      result.push({ kind: "note", label: "Click the icon left of the address" });
      result.push({ kind: "note", label: "bar › Site settings › Fonts › Allow." });
      result.push({ action: "read", kind: "action", label: "Try again" });
      result.push({ action: "upload", kind: "action", label: "Upload font files…" });
    } else {
      if (installed.status === "error") result.push({ kind: "note", label: `Couldn't read fonts: ${installed.error}` });
      result.push({ action: "read", kind: "action", label: "Click here to use fonts installed on your machine", prompt: true });
    }
    return result;
  }, [installed, query, uploaded, elapsed]);

  // Each row's offset in the list; the last entry is the list's height.
  const tops = useMemo(() => {
    const offsets = [0];
    for (const row of rows) offsets.push(offsets.at(-1)! + heightOf(row));
    return offsets;
  }, [rows]);

  const optionIndexes = useMemo(
    () => rows.flatMap((row, index) => (row.kind === "option" || row.kind === "action" ? [index] : [])),
    [rows],
  );

  // Highlight the current font (or the first match) whenever the list changes.
  useEffect(() => {
    if (!open) return;
    const current = rows.findIndex((row) => row.kind === "option" && sameChoice(value, row.choice));
    setActive(query === "" && current >= 0 ? current : (optionIndexes[0] ?? -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the list changes, not on every new rows array or value.
  }, [open, query, rows.length]);

  // Keep the highlighted row in view.
  useEffect(() => {
    const list = listRef.current;
    if (!list || active < 0) return;
    const top = tops[active] ?? 0;
    const height = rows[active] ? heightOf(rows[active]) : rowHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + height > list.scrollTop + listHeight) list.scrollTop = top + height - listHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the highlight moves.
  }, [active]);

  const activeRow = rows[active];
  const preview = activeRow?.kind === "option" ? activeRow.choice : value;
  // Load only the previewed installed face.
  const [, setPreviewReady] = useState(0);
  const previewFace =
    preview?.source === "installed" && preview.family
      ? (installed.families.find((entry) => entry.family === preview.family)?.faces.find((face) => face.style === "normal") ?? null)
      : null;
  useEffect(() => {
    if (preview?.source !== "installed" || !preview.family) return;
    let live = true;
    void ensureInstalledFace({ face: previewFace?.postscriptName ?? null, family: preview.family, style: "normal", weight: 400 }).then(
      () => live && setPreviewReady((n) => n + 1),
    );
    return () => {
      live = false;
    };
  }, [preview?.family, preview?.source, previewFace?.postscriptName]);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.kind === "action") {
      if (row.action === "upload") {
        setOpen(false);
        chooseFontFiles();
      } else void loadInstalledFonts();
      return;
    }
    if (row.kind !== "option") return;
    onPick(row.choice);
    setOpen(false);
    setQuery("");
  };

  const move = (step: number) => {
    if (optionIndexes.length === 0) return;
    const at = optionIndexes.indexOf(active);
    const next = at < 0 ? 0 : Math.min(optionIndexes.length - 1, Math.max(0, at + step));
    setActive(optionIndexes[next]!);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "PageDown") {
      event.preventDefault();
      move(Math.floor(listHeight / rowHeight));
    } else if (event.key === "PageUp") {
      event.preventDefault();
      move(-Math.floor(listHeight / rowHeight));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(rows[active]);
    }
  };

  // The first row reaching into view, and the first one past it.
  const firstInView = Math.max(0, tops.findIndex((top, index) => top + (rows[index] ? heightOf(rows[index]) : 0) > scrollTop));
  const pastView = tops.findIndex((top) => top >= scrollTop + listHeight);
  const first = Math.max(0, firstInView - overscan);
  const last = Math.min(rows.length, (pastView < 0 ? rows.length : pastView) + overscan);
  // Installed families in view, loaded a moment after scrolling stops.
  const visibleInstalled = open
    ? rows.slice(first, last).flatMap((row) => (row.kind === "option" && row.choice.source === "installed" && row.choice.family ? [row.choice.family] : [])).join("\n")
    : "";
  const [, setRowsReady] = useState(0);
  useEffect(() => {
    if (!visibleInstalled) return;
    let live = true;
    const timer = setTimeout(() => {
      for (const family of visibleInstalled.split("\n")) {
        const face = installed.families.find((entry) => entry.family === family)?.faces.find((item) => item.style === "normal") ?? null;
        void ensureInstalledFace({ face: face?.postscriptName ?? null, family, style: "normal", weight: face?.weight ?? 400 })
          .then((ok) => { if (ok && live) setRowsReady((n) => n + 1); });
      }
    }, 150);
    return () => { live = false; clearTimeout(timer); };
  }, [visibleInstalled, installed.families]);
  const rowFont = (choice: FontChoice) => {
    if (choice.source !== "installed" || !choice.family) return cssFontFamily(choice.family, choice.source);
    const face = installed.families.find((entry) => entry.family === choice.family)?.faces.find((item) => item.style === "normal");
    return cssFontFamily(choice.family, "installed", face?.postscriptName ?? null);
  };
  const label = value ? (value.family ?? "System font") : placeholder;

  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      open={open}
    >
      <PopoverTrigger
        render={
          <Button
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-label="Font"
            className={styles.trigger}
            role="combobox"
            type="button"
            variant="outline"
          />
        }
      >
        <span className={value ? styles.value : styles.placeholder}>{label}</span>
        {value?.source === "installed" && value.family ? (
          <span className={styles.badge} title="Installed on this computer">
            <HardDrive />
          </span>
        ) : null}
        <PanelAssetIcon size={14} src={fontChevron} />
      </PopoverTrigger>
      <PopoverContent align="start" className={styles.popup} sideOffset={8}>
        <Input
          aria-label="Search fonts"
          autoFocus
          className={styles.search}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search fonts"
          value={query}
        />
        <div
          aria-label="Fonts"
          className={styles.list}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          ref={listRef}
          role="listbox"
          style={{ height: listHeight }}
        >
          <div style={{ height: tops.at(-1), position: "relative" }}>
            {rows.slice(first, last).map((row, offset) => {
              const index = first + offset;
              const top = tops[index];
              if (row.kind === "header") {
                return (
                  <div className={`posta-tray-heading ${styles.header}`} key={`header-${index}`} style={{ top }}>
                    {row.label}
                  </div>
                );
              }
              if (row.kind === "note") {
                return (
                  <div className={styles.note} data-empty={row.empty ? "" : undefined} key={`note-${index}`} style={{ top }}>
                    {row.label}
                  </div>
                );
              }
              const selected = row.kind === "option" && sameChoice(value, row.choice);
              return (
                <div
                  aria-selected={row.kind === "option" ? selected : undefined}
                  className={row.kind === "action" ? styles.action : styles.option}
                  data-active={index === active ? "" : undefined}
                  data-prompt={row.kind === "action" && row.prompt ? "" : undefined}
                  key={`${row.kind}-${row.label}-${index}`}
                  onClick={() => choose(row)}
                  onPointerMove={() => setActive(index)}
                  role={row.kind === "option" ? "option" : "button"}
                  style={{ height: heightOf(row), top, ...(row.kind === "option" ? { fontFamily: rowFont(row.choice) } : {}) }}
                >
                  {row.label}
                </div>
              );
            })}
          </div>
        </div>
        {preview ? (
          <div className={styles.preview} style={{ fontFamily: cssFontFamily(preview.family, preview.source, previewFace?.postscriptName ?? null) }}>
            {preview.family ?? "System font"} — Aa Bb 123
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
