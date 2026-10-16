// Reads family, weight and style from an uploaded font file so the Typography
// panel can offer "Inter / Bold" instead of file names. TTF, OTF and WOFF are
// parsed from their name and OS/2 tables; WOFF2 (Brotli-compressed) and
// unreadable files fall back to the file name ("Inter-SemiBoldItalic.woff2").

import { unzlibSync } from "fflate";

export type FontInfo = Readonly<{
  family: string;
  style: "normal" | "italic";
  // A variable font covers every weight from 100 to 900 in one file.
  variable: boolean;
  weight: number;
}>;

const weightWords: readonly (readonly [RegExp, number])[] = [
  [/(extra|ultra)[\s_-]?light/iu, 200],
  [/(semi|demi)[\s_-]?bold/iu, 600],
  [/(extra|ultra)[\s_-]?bold/iu, 800],
  [/hairline|thin/iu, 100],
  [/light/iu, 300],
  [/medium/iu, 500],
  [/black|heavy/iu, 900],
  [/bold/iu, 700],
  [/regular|normal|book|roman/iu, 400],
];

const styleTokens =
  /[\s_-]?((extra|ultra|semi|demi)[\s_-]?)?(hairline|thin|light|regular|normal|book|roman|medium|bold|black|heavy|italic|oblique)$/iu;

export function weightFromName(name: string): number {
  for (const [pattern, weight] of weightWords) if (pattern.test(name)) return weight;
  return 400;
}

const variableSuffix = /[\s_-]((latin|cyrillic|greek|vietnamese)(-ext)?[\s_-])?(wght|variable|vf)([\s_-](normal|italic))?$/iu;

/** "Inter-SemiBoldItalic.woff2" → Inter, 600, italic. */
export function fontInfoFromFileName(fileName: string): FontInfo {
  const base = fileName.replace(/\.(woff2?|ttf|otf)$/iu, "");
  const style = /italic|oblique/iu.test(base) ? "italic" : "normal";
  const variable = variableSuffix.test(base) || /variable|\[wght/iu.test(base);
  // Strip trailing style words ("-SemiBold", "Italic") and variable-font suffixes.
  let stem = base.replace(/\[[^\]]*\]$/u, "").replace(variableSuffix, "");
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    const match = styleTokens.exec(stem);
    if (!match || match[0].length === stem.length) break;
    suffix = match[0] + suffix;
    stem = stem.slice(0, -match[0].length);
  }
  const family = stem.replace(/[_-]+/gu, " ").replace(/([a-z])([A-Z])/gu, "$1 $2").trim();
  return { family: family || base, style, variable, weight: suffix ? weightFromName(suffix) : 400 };
}

type TableReader = (tag: string) => DataView | null;

function sfntTables(view: DataView): TableReader {
  const count = view.getUint16(4);
  const tables = new Map<string, { length: number; offset: number }>();
  for (let i = 0; i < count; i += 1) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    tables.set(tag, { length: view.getUint32(at + 12), offset: view.getUint32(at + 8) });
  }
  return (tag) => {
    const entry = tables.get(tag);
    return entry ? new DataView(view.buffer, view.byteOffset + entry.offset, entry.length) : null;
  };
}

function woffTables(view: DataView): TableReader {
  const count = view.getUint16(12);
  const tables = new Map<string, { compLength: number; length: number; offset: number }>();
  for (let i = 0; i < count; i += 1) {
    const at = 44 + i * 20;
    const tag = String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    tables.set(tag, { compLength: view.getUint32(at + 8), length: view.getUint32(at + 12), offset: view.getUint32(at + 4) });
  }
  return (tag) => {
    const entry = tables.get(tag);
    if (!entry) return null;
    const bytes = new Uint8Array(view.buffer, view.byteOffset + entry.offset, entry.compLength);
    const data = entry.compLength < entry.length ? unzlibSync(bytes) : bytes;
    return new DataView(data.buffer, data.byteOffset, data.byteLength);
  };
}

function readName(name: DataView, wanted: readonly number[]): string | null {
  const count = name.getUint16(2);
  const storage = name.getUint16(4);
  const found = new Map<number, string>();
  for (let i = 0; i < count; i += 1) {
    const at = 6 + i * 12;
    const platform = name.getUint16(at);
    const encoding = name.getUint16(at + 2);
    const nameId = name.getUint16(at + 6);
    const length = name.getUint16(at + 8);
    const offset = storage + name.getUint16(at + 10);
    if (!wanted.includes(nameId) || found.has(nameId)) continue;
    let text = "";
    if (platform === 3 || platform === 0) {
      for (let j = 0; j + 1 < length; j += 2) text += String.fromCharCode(name.getUint16(offset + j));
    } else if (platform === 1 && encoding === 0) {
      for (let j = 0; j < length; j += 1) text += String.fromCharCode(name.getUint8(offset + j));
    } else {
      continue;
    }
    if (text.trim()) found.set(nameId, text.trim());
  }
  for (const id of wanted) if (found.has(id)) return found.get(id)!;
  return null;
}

/** Family, weight and style from the font's own tables, else from its file name. */
export function readFontInfo(bytes: ArrayBuffer, fileName: string): FontInfo {
  const fallback = fontInfoFromFileName(fileName);
  try {
    const view = new DataView(bytes);
    const signature = view.getUint32(0);
    let tables: TableReader;
    if (signature === 0x774f4646) tables = woffTables(view); // "wOFF"
    else if (signature === 0x00010000 || signature === 0x4f54544f || signature === 0x74727565) tables = sfntTables(view);
    else return fallback; // WOFF2 ("wOF2") and anything else
    const name = tables("name");
    // 16/17 are the typographic family/subfamily; 1/2 the legacy ones.
    const family = name ? readName(name, [16, 1]) : null;
    const subfamily = name ? readName(name, [17, 2]) : null;
    const os2 = tables("OS/2");
    const weight = os2 && os2.byteLength >= 6 ? os2.getUint16(4) : weightFromName(subfamily ?? "");
    const italicBit = os2 && os2.byteLength >= 64 ? (os2.getUint16(62) & 0x1) === 1 : false;
    return {
      family: family ?? fallback.family,
      style: italicBit || /italic|oblique/iu.test(subfamily ?? "") ? "italic" : "normal",
      variable: tables("fvar") !== null,
      weight: weight >= 1 && weight <= 1000 ? Math.round(weight / 100) * 100 || 100 : fallback.weight,
    };
  } catch {
    return fallback;
  }
}

export const weightNames: Readonly<Record<number, string>> = {
  100: "Thin",
  200: "Extra Light",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "Semi Bold",
  700: "Bold",
  800: "Extra Bold",
  900: "Black",
};

export function describeFontWeight(weight: number, style: "normal" | "italic"): string {
  const name = weightNames[weight] ?? String(weight);
  if (style === "normal") return name;
  return weight === 400 ? "Italic" : `${name} Italic`;
}

// --- Installed faces ---------------------------------------------------------

export type FaceProperties = Readonly<{
  italic: boolean;
  postscriptName: string | null;
  subfamily: string | null;
  // OS/2 usWeightClass (1-1000) and usWidthClass (1 ultra-condensed .. 9 ultra-expanded).
  weight: number;
  width: number;
}>;

function sfntTablesAt(view: DataView, headerOffset: number): TableReader {
  const count = view.getUint16(headerOffset + 4);
  const tables = new Map<string, { length: number; offset: number }>();
  for (let i = 0; i < count; i += 1) {
    const at = headerOffset + 12 + i * 16;
    const tag = String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    // Table offsets are from the start of the file, also inside collections.
    tables.set(tag, { length: view.getUint32(at + 12), offset: view.getUint32(at + 8) });
  }
  return (tag) => {
    const entry = tables.get(tag);
    return entry ? new DataView(view.buffer, view.byteOffset + entry.offset, entry.length) : null;
  };
}

function facePropertiesFrom(tables: TableReader): FaceProperties {
  const name = tables("name");
  const os2 = tables("OS/2");
  const subfamily = name ? readName(name, [17, 2]) : null;
  const weightClass = os2 && os2.byteLength >= 6 ? os2.getUint16(4) : 0;
  const widthClass = os2 && os2.byteLength >= 8 ? os2.getUint16(6) : 0;
  const italicBit = os2 && os2.byteLength >= 64 ? (os2.getUint16(62) & 0x1) === 1 : false;
  return {
    italic: italicBit || /italic|oblique/iu.test(subfamily ?? ""),
    postscriptName: name ? readName(name, [6]) : null,
    subfamily,
    weight: weightClass >= 1 && weightClass <= 1000 ? weightClass : weightFromName(subfamily ?? ""),
    width: widthClass >= 1 && widthClass <= 9 ? widthClass : 5,
  };
}

/**
 * Weight, width and italic as the font file itself declares them. For a font
 * collection (.ttc, e.g. Helvetica Neue) it picks the face whose PostScript
 * name matches. Returns null for data it cannot read.
 */
export function readFaceProperties(bytes: ArrayBuffer, postscriptName?: string): FaceProperties | null {
  try {
    const view = new DataView(bytes);
    const signature = view.getUint32(0);
    if (signature === 0x74746366) {
      // "ttcf": a collection of faces sharing tables.
      const count = view.getUint32(8);
      let first: FaceProperties | null = null;
      for (let i = 0; i < count; i += 1) {
        const face = facePropertiesFrom(sfntTablesAt(view, view.getUint32(12 + i * 4)));
        first ??= face;
        if (!postscriptName || face.postscriptName === postscriptName) return face;
      }
      return first;
    }
    if (signature === 0x774f4646) return facePropertiesFrom(woffTables(view));
    if (signature === 0x00010000 || signature === 0x4f54544f || signature === 0x74727565) {
      return facePropertiesFrom(sfntTablesAt(view, 0));
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * One face as a standalone font file. A collection (.ttc) holds several faces
 * sharing tables, and a browser given one draws only its first face: this
 * copies the named face's tables into a font of its own. Any other font comes
 * back unchanged; null when the collection has no such face.
 */
export function singleFace(bytes: ArrayBuffer, postscriptName: string): ArrayBuffer | null {
  try {
    const view = new DataView(bytes);
    if (view.getUint32(0) !== 0x74746366) return bytes;
    const count = view.getUint32(8);
    for (let i = 0; i < count; i += 1) {
      const header = view.getUint32(12 + i * 4);
      if (facePropertiesFrom(sfntTablesAt(view, header)).postscriptName !== postscriptName) continue;
      const tableCount = view.getUint16(header + 4);
      const records = Array.from({ length: tableCount }, (_, index) => {
        const at = header + 12 + index * 16;
        return { at, length: view.getUint32(at + 12), offset: view.getUint32(at + 8) };
      });
      const directory = 12 + tableCount * 16;
      const size = records.reduce((total, record) => total + Math.ceil(record.length / 4) * 4, directory);
      const out = new Uint8Array(size);
      const outView = new DataView(out.buffer);
      // The face's own header and table directory, then each table, 4-byte aligned.
      out.set(new Uint8Array(bytes, header, directory), 0);
      let offset = directory;
      records.forEach((record, index) => {
        out.set(new Uint8Array(bytes, record.offset, record.length), offset);
        outView.setUint32(12 + index * 16 + 8, offset);
        offset += Math.ceil(record.length / 4) * 4;
      });
      return out.buffer;
    }
    return null;
  } catch {
    return null;
  }
}
