// Minimal MP4/MOV demuxer for slide clips: finds the first video track and
// returns its decoder configuration and samples in decode order. It covers
// ordinary (non-fragmented) files from phones, cameras and editors, with H.264
// or HEVC video. Everything else is rejected with a re-export hint.

export type DemuxedSample = Readonly<{
  byteLength: number;
  byteOffset: number;
  durationUs: number;
  isKey: boolean;
  timestampUs: number;
}>;

export type DemuxedVideoTrack = Readonly<{
  codec: string;
  description: Uint8Array;
  durationSeconds: number;
  height: number;
  // Clockwise display rotation from the track matrix.
  rotation: 0 | 90 | 180 | 270;
  samples: readonly DemuxedSample[];
  width: number;
}>;

export class Mp4DemuxError extends Error {}

type Box = Readonly<{
  end: number;
  payload: number;
  start: number;
  type: string;
}>;

function readType(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function readBoxes(view: DataView, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  let offset = start;
  while (offset + 8 <= end) {
    let size = view.getUint32(offset);
    const type = readType(view, offset + 4);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end) break;
      size = Number(view.getBigUint64(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header || offset + size > end) break;
    boxes.push({ end: offset + size, payload: offset + header, start: offset, type });
    offset += size;
  }
  return boxes;
}

function child(view: DataView, box: Box, type: string, skip = 0): Box | undefined {
  return readBoxes(view, box.payload + skip, box.end).find((b) => b.type === type);
}

function children(view: DataView, box: Box, type: string, skip = 0): Box[] {
  return readBoxes(view, box.payload + skip, box.end).filter((b) => b.type === type);
}

function path(view: DataView, box: Box, ...types: string[]): Box | undefined {
  let current: Box | undefined = box;
  for (const type of types) {
    if (!current) return undefined;
    current = child(view, current, type);
  }
  return current;
}

function fullBoxVersion(view: DataView, box: Box): number {
  return view.getUint8(box.payload);
}

function hex2(value: number): string {
  return value.toString(16).padStart(2, "0");
}

function avcCodec(view: DataView, avcC: Box): string {
  const p = avcC.payload;
  return `avc1.${hex2(view.getUint8(p + 1))}${hex2(view.getUint8(p + 2))}${hex2(view.getUint8(p + 3))}`;
}

function reverseBits32(value: number): number {
  let result = 0;
  for (let i = 0; i < 32; i += 1) {
    result = (result << 1) | ((value >>> i) & 1);
  }
  return result >>> 0;
}

// RFC 6381 codec string for HEVC from its hvcC configuration record.
function hevcCodec(view: DataView, hvcC: Box, entryType: string): string {
  const p = hvcC.payload;
  const byte1 = view.getUint8(p + 1);
  const profileSpace = ["", "A", "B", "C"][byte1 >> 6] ?? "";
  const tier = (byte1 >> 5) & 1 ? "H" : "L";
  const profile = byte1 & 0x1f;
  const compatibility = reverseBits32(view.getUint32(p + 2)).toString(16);
  const level = view.getUint8(p + 12);
  const constraints: string[] = [];
  for (let i = 0; i < 6; i += 1) constraints.push(hex2(view.getUint8(p + 6 + i)));
  while (constraints.length > 0 && constraints[constraints.length - 1] === "00") {
    constraints.pop();
  }
  const suffix = constraints.length > 0 ? `.${constraints.join(".")}` : "";
  return `${entryType}.${profileSpace}${profile}.${compatibility}.${tier}${level}${suffix}`;
}

function readRotation(view: DataView, tkhd: Box): 0 | 90 | 180 | 270 {
  const version = fullBoxVersion(view, tkhd);
  // version/flags, times, track id, reserved, duration, reserved, layer,
  // alternate group, volume, reserved, then the 3x3 matrix.
  const matrix = tkhd.payload + 4 + (version === 1 ? 32 : 20) + 16;
  if (matrix + 8 > tkhd.end) return 0;
  const a = view.getInt32(matrix) / 65536;
  const b = view.getInt32(matrix + 4) / 65536;
  const degrees = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  const normalized = ((degrees % 360) + 360) % 360;
  return normalized === 90 || normalized === 180 || normalized === 270 ? normalized : 0;
}

function isVideoTrack(view: DataView, trak: Box): boolean {
  const hdlr = path(view, trak, "mdia", "hdlr");
  return hdlr !== undefined && readType(view, hdlr.payload + 8) === "vide";
}

function readSizes(view: DataView, stsz: Box): number[] {
  const uniformSize = view.getUint32(stsz.payload + 4);
  const count = view.getUint32(stsz.payload + 8);
  const sizes: number[] = [];
  for (let i = 0; i < count; i += 1) {
    sizes.push(uniformSize || view.getUint32(stsz.payload + 12 + i * 4));
  }
  return sizes;
}

type Timing = { decode: number[]; durations: number[] };

function readTiming(view: DataView, stts: Box, count: number): Timing {
  const decode: number[] = [];
  const durations: number[] = [];
  let time = 0;
  const entries = view.getUint32(stts.payload + 4);
  for (let e = 0; e < entries && decode.length < count; e += 1) {
    const runCount = view.getUint32(stts.payload + 8 + e * 8);
    const delta = view.getUint32(stts.payload + 12 + e * 8);
    for (let i = 0; i < runCount && decode.length < count; i += 1) {
      decode.push(time);
      durations.push(delta);
      time += delta;
    }
  }
  while (decode.length < count) {
    decode.push(time);
    durations.push(0);
  }
  return { decode, durations };
}

function readCompositionOffsets(view: DataView, ctts: Box | undefined, count: number): number[] {
  const offsets: number[] = [];
  if (ctts) {
    const entries = view.getUint32(ctts.payload + 4);
    for (let e = 0; e < entries && offsets.length < count; e += 1) {
      const runCount = view.getUint32(ctts.payload + 8 + e * 8);
      const offset = view.getInt32(ctts.payload + 12 + e * 8);
      for (let r = 0; r < runCount && offsets.length < count; r += 1) offsets.push(offset);
    }
  }
  while (offsets.length < count) offsets.push(0);
  return offsets;
}

// Zero-based indexes of sync samples, or null when every sample is a keyframe.
function readSyncSamples(view: DataView, stss: Box | undefined): Set<number> | null {
  if (!stss) return null;
  const sync = new Set<number>();
  const entries = view.getUint32(stss.payload + 4);
  for (let e = 0; e < entries; e += 1) {
    sync.add(view.getUint32(stss.payload + 8 + e * 4) - 1);
  }
  return sync;
}

function readChunkOffsets(view: DataView, stco: Box): number[] {
  const wide = stco.type === "co64";
  const count = view.getUint32(stco.payload + 4);
  const offsets: number[] = [];
  for (let chunk = 0; chunk < count; chunk += 1) {
    offsets.push(
      wide
        ? Number(view.getBigUint64(stco.payload + 8 + chunk * 8))
        : view.getUint32(stco.payload + 8 + chunk * 4),
    );
  }
  return offsets;
}

function readFileOffsets(
  view: DataView,
  stsc: Box,
  chunkOffsets: readonly number[],
  sizes: readonly number[],
): number[] {
  const fileOffsets: number[] = [];
  const entries = view.getUint32(stsc.payload + 4);
  for (let e = 0; e < entries; e += 1) {
    const firstChunk = view.getUint32(stsc.payload + 8 + e * 12) - 1;
    const perChunk = view.getUint32(stsc.payload + 12 + e * 12);
    const nextFirst =
      e + 1 < entries ? view.getUint32(stsc.payload + 8 + (e + 1) * 12) - 1 : chunkOffsets.length;
    for (let chunk = firstChunk; chunk < nextFirst; chunk += 1) {
      let offset = chunkOffsets[chunk] ?? 0;
      for (let s = 0; s < perChunk && fileOffsets.length < sizes.length; s += 1) {
        fileOffsets.push(offset);
        offset += sizes[fileOffsets.length - 1] ?? 0;
      }
    }
  }
  return fileOffsets;
}

function readSampleTable(
  view: DataView,
  stbl: Box,
  timescale: number,
): DemuxedSample[] {
  const stsz = child(view, stbl, "stsz");
  const stts = child(view, stbl, "stts");
  const stsc = child(view, stbl, "stsc");
  const stco = child(view, stbl, "stco") ?? child(view, stbl, "co64");
  if (!stsz || !stts || !stsc || !stco) {
    throw new Mp4DemuxError("This video's sample table is incomplete.");
  }
  const sizes = readSizes(view, stsz);
  const timing = readTiming(view, stts, sizes.length);
  const offsets = readCompositionOffsets(view, child(view, stbl, "ctts"), sizes.length);
  const sync = readSyncSamples(view, child(view, stbl, "stss"));
  const fileOffsets = readFileOffsets(view, stsc, readChunkOffsets(view, stco), sizes);
  if (fileOffsets.length < sizes.length) {
    throw new Mp4DemuxError("This video's chunk table is incomplete.");
  }
  const presentation = timing.decode.map((time, i) => time + (offsets[i] ?? 0));
  let first = Number.POSITIVE_INFINITY;
  for (const time of presentation) first = Math.min(first, time);
  return sizes.map((byteLength, i) => ({
    byteLength,
    byteOffset: fileOffsets[i] ?? 0,
    durationUs: ((timing.durations[i] ?? 0) * 1e6) / timescale,
    isKey: sync ? sync.has(i) : true,
    timestampUs: (((presentation[i] ?? 0) - first) * 1e6) / timescale,
  }));
}

export function demuxMp4(buffer: ArrayBuffer): DemuxedVideoTrack {
  const view = new DataView(buffer);
  const moov = readBoxes(view, 0, buffer.byteLength).find((b) => b.type === "moov");
  if (!moov) {
    throw new Mp4DemuxError(
      "This file isn't a playable MP4/MOV (no movie header). Re-export it as MP4 and upload again.",
    );
  }
  const trak = children(view, moov, "trak").find((t) => isVideoTrack(view, t));
  if (!trak) throw new Mp4DemuxError("No video track found in this file.");
  const tkhd = child(view, trak, "tkhd");
  const mdhd = path(view, trak, "mdia", "mdhd");
  const stbl = path(view, trak, "mdia", "minf", "stbl");
  const stsd = stbl && child(view, stbl, "stsd");
  if (!tkhd || !mdhd || !stbl || !stsd) {
    throw new Mp4DemuxError("This video's track header is incomplete.");
  }
  const mdhdVersion = fullBoxVersion(view, mdhd);
  const timescale = view.getUint32(mdhd.payload + 4 + (mdhdVersion === 1 ? 16 : 8));
  const duration =
    mdhdVersion === 1
      ? Number(view.getBigUint64(mdhd.payload + 4 + 20))
      : view.getUint32(mdhd.payload + 4 + 12);
  if (timescale <= 0) throw new Mp4DemuxError("This video has an invalid timescale.");

  // stsd: version/flags + entry count, then sample entries.
  const [entry] = readBoxes(view, stsd.payload + 8, stsd.end);
  if (!entry) throw new Mp4DemuxError("This video has no sample description.");
  const width = view.getUint16(entry.payload + 24);
  const height = view.getUint16(entry.payload + 26);
  // Sample entry header (8) + visual sample entry fields (70) precede children.
  const configs = readBoxes(view, entry.payload + 78, entry.end);
  const avcC = configs.find((b) => b.type === "avcC");
  const hvcC = configs.find((b) => b.type === "hvcC");
  let codec: string;
  let config: Box;
  if (avcC && (entry.type === "avc1" || entry.type === "avc3")) {
    codec = avcCodec(view, avcC);
    config = avcC;
  } else if (hvcC && (entry.type === "hvc1" || entry.type === "hev1")) {
    codec = hevcCodec(view, hvcC, entry.type);
    config = hvcC;
  } else {
    throw new Mp4DemuxError(
      `This video uses the "${entry.type.trim()}" codec, which Posta can't read. Re-export it as H.264 MP4.`,
    );
  }
  const samples = readSampleTable(view, stbl, timescale);
  if (samples.length === 0) throw new Mp4DemuxError("This video has no frames.");
  return {
    codec,
    description: new Uint8Array(buffer.slice(config.payload, config.end)),
    durationSeconds: duration / timescale,
    height,
    rotation: readRotation(view, tkhd),
    samples,
    width,
  };
}
