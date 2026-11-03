// The limit covers the complete project, not each upload separately. Keep
// room during imports for ZIP headers, workspace edits and resource metadata.
export const maxProjectBytes = 500_000_000;
export const projectImportHeadroom = 1_000_000;
export const projectLimitMessage = "This project is larger than the 500 MB limit. Remove some media or use smaller files and try again.";

export function exceedsProjectLimit(bytes: number): boolean {
  return bytes > maxProjectBytes;
}

export function importExceedsProjectLimit(currentBytes: number, addedBytes: number): boolean {
  return exceedsProjectLimit(currentBytes + addedBytes + projectImportHeadroom);
}
