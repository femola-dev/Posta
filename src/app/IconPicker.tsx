// Insert > Icons: pick a style (fill, line or duotone), then browse 50 icons
// in categories, open one category, or search Iconify's 200,000+ open-source
// icons (optionally within one icon set). Results come in clusters: by
// category before a search, by icon set after. Previews load straight from
// the Iconify API; inserting fetches the icon's SVG once and saves it in the
// slide (see posta/iconify.ts).

import { Loader2, Search } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";

import { Button, InputGroup, InputGroupAddon, InputGroupInput, Segmented, StaticSelect } from "@/toolcraft/ui";

import { catalogIcon, iconCategories, overviewPerCategory } from "../posta/icon-catalog";
import {
  cachedIconSvg,
  browseIconSet,
  matchesIconStyle,
  parseIconName,
  searchIcons,
  styleQuery,
  type IconSearch,
  type IconSet,
  type IconStyle,
} from "../posta/iconify";
import styles from "./PanelControls.module.css";

// A few popular sets to narrow a search; "" searches all of them.
const iconSets = [
  { label: "All icon sets", value: "" },
  { label: "Phosphor", value: "ph" },
  { label: "Material Design Icons", value: "mdi" },
  { label: "Material Symbols", value: "material-symbols" },
  { label: "Lucide", value: "lucide" },
  { label: "Tabler", value: "tabler" },
  { label: "Solar", value: "solar" },
  { label: "Font Awesome 6", value: "fa6-solid" },
  { label: "Simple Icons (brands)", value: "simple-icons" },
  { label: "Twemoji", value: "twemoji" },
] as const;

const styleOptions: readonly Readonly<{ label: string; value: IconStyle }>[] = [
  { label: "Fill", value: "fill" },
  { label: "Line", value: "line" },
  { label: "Duotone", value: "duotone" },
];

const categoryOptions = [{ label: "All categories", value: "" }, ...iconCategories.map((category) => ({ label: category.label, value: category.id }))];

const pageSize = 64;

// The picker's choices outlive the popover closing.
let remembered: Readonly<{ category: string; style: IconStyle; prefix: string }> = { category: "", style: "line", prefix: "lucide" };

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
  const name = parseIconName(full)?.name.replace(/[-_]+/gu, " ") ?? full;
  const title = `${name} · ${set ? `${set.name}${set.license ? ` (${set.license})` : ""}` : full.split(":")[0]}`;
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
  const [prefix, setPrefixState] = useState(remembered.prefix);
  const setPrefix = (prefix: string) => { remembered = { ...remembered, prefix }; setPrefixState(prefix); };
  const [limit, setLimit] = useState(pageSize);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, setPending] = useState<string | null>(null);
  const [insertError, setInsertError] = useState<string | null>(null);
  const term = useDebounced(query.trim(), 300);
  const searching = term.length >= 2 || prefix !== "";
  const setStyle = (next: IconStyle) => { remembered = { ...remembered, style: next }; setStyleState(next); };
  const setCategory = (next: string) => { remembered = { ...remembered, category: next }; setCategoryState(next); };

  // A new search starts from the first page.
  useEffect(() => setLimit(pageSize), [term, prefix, style]);

  useEffect(() => {
    if (!searching) {
      setStatus({ kind: "idle" });
      return;
    }
    const controller = new AbortController();
    setStatus({ kind: "loading" });
    (prefix && term.length < 2 ? browseIconSet(prefix, limit, controller.signal) : searchIcons(prefix ? term : styleQuery(term, style), { limit, prefix: prefix || undefined, signal: controller.signal })).then(
      (result) => { if (!controller.signal.aborted) setStatus({ kind: "done", result }); },
      (error: unknown) => {
        if (!controller.signal.aborted) setStatus({ kind: "error", message: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => controller.abort();
  }, [term, prefix, limit, style, searching]);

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
  // Clusters: categories before a search (five each, or one whole category),
  // icon sets after one.
  const clusters: Cluster[] = searching
    ? (() => {
        const bySet = new Map<string, string[]>();
        for (const icon of result?.icons ?? []) {
          if ((!prefix || prefix === "ph" || prefix === "solar") && !matchesIconStyle(icon, style)) continue;
          const set = icon.split(":")[0]!;
          bySet.set(set, [...(bySet.get(set) ?? []), icon]);
        }
        return [...bySet].map(([set, icons]) => {
          const info = result?.sets[set];
          return { icons, id: set, title: info ? `${info.name}${info.license ? ` · ${info.license}` : ""}` : set };
        });
      })()
    : iconCategories
      .filter((item) => category === "" || item.id === category)
      .map((item) => ({
        icons: (category === "" ? item.names.slice(0, overviewPerCategory) : item.names).map((name) => catalogIcon(name, style)),
        id: item.id,
        title: item.label,
      }));
  const shown = clusters.reduce((sum, cluster) => sum + cluster.icons.length, 0);

  return (
    <div className={styles.stack} data-posta-icons="">
      <InputGroup>
        <InputGroupAddon><Search /></InputGroupAddon>
        <InputGroupInput aria-label="Search icons" autoFocus onChange={(event) => setQuery(event.target.value)} placeholder="Search 200,000+ icons" value={query} />
        {status.kind === "loading" ? <InputGroupAddon align="inline-end"><Loader2 className={styles.spin} /></InputGroupAddon> : null}
      </InputGroup>
      {(!prefix || prefix === "ph" || prefix === "solar") ? <Segmented name="Icon style" onValueChange={(value) => setStyle(value as IconStyle)} options={styleOptions} value={style} /> : null}
      <StaticSelect ariaLabel="Icon family" onValueChange={setPrefix} options={iconSets} size="sm" value={prefix} />
      {!searching ? <StaticSelect ariaLabel="Icon category" onValueChange={setCategory} options={categoryOptions} size="sm" value={category} /> : null}
      {status.kind === "error" ? (
        <p className={styles.error} role="alert">Couldn't reach Iconify. Check your connection and try again.</p>
      ) : searching && status.kind === "done" && shown === 0 ? (
        <p className={styles.hint}>No {style} icons match "{term}". Try another style or word.</p>
      ) : (
        <div aria-label="Icons" className={styles.iconResults} role="group">
          {clusters.map((cluster) => (
            <section aria-label={cluster.title} className={styles.iconCluster} data-posta-icon-cluster={cluster.id} key={cluster.id}>
              <span className={styles.groupTitle}>{cluster.title}</span>
              <div className={styles.iconGrid}>
                {cluster.icons.map((full) => (
                  <IconTile full={full} key={full} onPick={pick} pending={pending === full} set={result?.sets[full.split(":")[0]!]} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {searching && result?.more ? (
        <Button onClick={() => setLimit((value) => Math.min(999, value * 3))} size="sm" type="button" variant="ghost">
          Show more icons
        </Button>
      ) : null}
      {insertError ? <p className={styles.error} role="alert">{insertError}</p> : null}
      <p className={styles.hint}>
        {searching ? "Icons from Iconify, grouped by icon set; each set has its own open-source license." : "Popular icons from Iconify. Choose a family or search to find more."}
      </p>
    </div>
  );
}
