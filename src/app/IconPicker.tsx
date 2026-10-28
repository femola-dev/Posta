// Insert > Icons: Phosphor icons only (MIT), in the style chosen (Regular,
// Thin, Light, Bold, Fill or Duotone). Before a search, 50 icons in
// categories (or one whole category); a search finds Phosphor icons by name
// and shows each once, in the chosen style. Previews load straight from the
// Iconify API; inserting fetches the icon's SVG once and saves it in the
// slide (see posta/iconify.ts).

import { Loader2, Search } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";

import { Button, InputGroup, InputGroupAddon, InputGroupInput, StaticSelect } from "@/toolcraft/ui";

import { catalogIcon, iconCategories, overviewPerCategory } from "../posta/icon-catalog";
import {
  cachedIconSvg,
  iconStyles,
  parseIconName,
  phosphorIcon,
  phosphorNames,
  phosphorPrefix,
  searchIcons,
  type IconSearch,
  type IconSet,
  type IconStyle,
} from "../posta/iconify";
import styles from "./PanelControls.module.css";

const styleOptions = iconStyles.map((value) => ({ label: value.charAt(0).toUpperCase() + value.slice(1), value }));

const categoryOptions = [{ label: "All categories", value: "" }, ...iconCategories.map((category) => ({ label: category.label, value: category.id }))];

const pageSize = 64;
// A search returns each icon in all six styles.
const resultsPerIcon = iconStyles.length;

// The picker's choices outlive the popover closing.
let remembered: Readonly<{ category: string; style: IconStyle }> = { category: "", style: "regular" };

type Status =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "done"; result: IconSearch }>
  | Readonly<{ kind: "error"; message: string }>;

type Cluster = Readonly<{ icons: readonly string[]; id: string; title: string }>;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function IconTile({ full, onPick, pending, set }: Readonly<{
  full: string;
  onPick: (full: string) => void;
  pending: boolean;
  set: IconSet | undefined;
}>) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false); setUrl(null);
    cachedIconSvg(full).then(svg => { if (active) setUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [full]);
  // Just the name ("Arrow up right"): every icon here is Phosphor.
  const name = parseIconName(full)?.name.replace(/[-_]+/gu, " ") ?? full;
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  return (
    <Button aria-label={`Insert ${full}`} className={styles.iconTile} disabled={pending} onClick={() => onPick(full)} size="icon-lg" title={title} type="button" variant="ghost">
      {pending ? <Loader2 className={styles.spin} /> : set?.palette && url ? (
        // Multicolor sets (emoji, flags) show their own colors.
        <img alt="" className={styles.iconPreview} loading="lazy" src={url} />
      ) : url ? (
        // Monotone icons follow the theme's text color, like they will follow the color picker.
        <span aria-hidden className={styles.iconPreview} style={{ "--icon": `url("${url}")` } as CSSProperties} data-mask="" />
      ) : <span aria-label={failed ? "Preview unavailable; click to retry" : "Loading preview"}>{failed ? "!" : "…"}</span>}
    </Button>
  );
}

export function IconPicker({ onPick }: Readonly<{ onPick: (full: string, svg: string) => void }>) {
  const [query, setQuery] = useState("");
  const [style, setStyleState] = useState<IconStyle>(remembered.style);
  const [category, setCategoryState] = useState(remembered.category);
  const [limit, setLimit] = useState(pageSize);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, setPending] = useState<string | null>(null);
  const [insertError, setInsertError] = useState<string | null>(null);
  const term = useDebounced(query.trim(), 300);
  const searching = term.length >= 2;
  const setStyle = (next: IconStyle) => { remembered = { ...remembered, style: next }; setStyleState(next); };
  const setCategory = (next: string) => { remembered = { ...remembered, category: next }; setCategoryState(next); };

  // A new search starts from the first page.
  useEffect(() => setLimit(pageSize), [term]);

  useEffect(() => {
    if (!searching) {
      setStatus({ kind: "idle" });
      return;
    }
    const controller = new AbortController();
    setStatus({ kind: "loading" });
    searchIcons(term, { limit: Math.min(999, limit * resultsPerIcon), prefix: phosphorPrefix, signal: controller.signal }).then(
      (result) => { if (!controller.signal.aborted) setStatus({ kind: "done", result }); },
      (error: unknown) => {
        if (!controller.signal.aborted) setStatus({ kind: "error", message: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => controller.abort();
  }, [term, limit, searching]);

  const pick = (full: string) => {
    setPending(full);
    setInsertError(null);
    cachedIconSvg(full).then(
      (svg) => {
        setPending(null);
        onPick(full, svg);
      },
      (error: unknown) => {
        setPending(null);
        setInsertError(error instanceof Error ? error.message : "Couldn't load that icon.");
      },
    );
  };

  const result = status.kind === "done" ? status.result : null;
  const found = result ? phosphorNames(result.icons) : [];
  const more = Boolean(result?.more) || found.length > limit;
  // Categories before a search (five each, or one whole category); one
  // cluster of results after.
  const clusters: Cluster[] = searching
    ? (found.length > 0 ? [{ icons: found.slice(0, limit).map((name) => phosphorIcon(name, style)), id: "results", title: "Results" }] : [])
    : iconCategories
      .filter((item) => category === "" || item.id === category)
      .map((item) => ({
        icons: (category === "" ? item.names.slice(0, overviewPerCategory) : item.names).map((name) => catalogIcon(name, style)),
        id: item.id,
        title: item.label,
      }));

  return (
    <div className={styles.stack} data-posta-icons="">
      <InputGroup>
        <InputGroupAddon><Search /></InputGroupAddon>
        <InputGroupInput aria-label="Search icons" autoFocus onChange={(event) => setQuery(event.target.value)} placeholder="Search Phosphor icons" value={query} />
        {status.kind === "loading" ? <InputGroupAddon align="inline-end"><Loader2 className={styles.spin} /></InputGroupAddon> : null}
      </InputGroup>
      <div className={styles.iconFilters}>
        <StaticSelect ariaLabel="Icon style" onValueChange={(value) => setStyle(value as IconStyle)} options={styleOptions} size="sm" value={style} />
        {!searching ? <StaticSelect ariaLabel="Icon category" onValueChange={setCategory} options={categoryOptions} size="sm" value={category} /> : null}
      </div>
      {status.kind === "error" ? (
        <p className={styles.error} role="alert">Couldn't load icons. Check your connection.</p>
      ) : searching && status.kind === "done" && found.length === 0 ? (
        <p className={styles.hint}>No icons match "{term}".</p>
      ) : (
        <div aria-label="Icons" className={styles.iconResults} role="group">
          {clusters.map((cluster) => (
            <section aria-label={cluster.title} className={styles.iconCluster} data-posta-icon-cluster={cluster.id} key={cluster.id}>
              <span className={styles.groupTitle}>{cluster.title}</span>
              <div className={styles.iconGrid}>
                {cluster.icons.map((full) => (
                  <IconTile full={full} key={full} onPick={pick} pending={pending === full} set={result?.sets[phosphorPrefix]} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {searching && more ? (
        <Button onClick={() => setLimit((value) => Math.min(999, value * 3))} size="sm" type="button" variant="ghost">
          Show more
        </Button>
      ) : null}
      {insertError ? <p className={styles.error} role="alert">{insertError}</p> : null}
      <p className={styles.iconCredit}>Phosphor icons, MIT license.</p>
    </div>
  );
}
