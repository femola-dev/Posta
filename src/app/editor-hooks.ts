// React hooks over the framework-independent stores in src/posta.

import { useSyncExternalStore } from "react";

import { getEditingTextId, subscribeEditingTextId } from "../posta/editor-ui";
import { getFontCatalog, subscribeFontCatalog, type FontCatalog } from "../posta/font-library";

/** The text box being typed into, if any. */
export function useEditingTextId(): string | null {
  return useSyncExternalStore(subscribeEditingTextId, getEditingTextId, getEditingTextId);
}

/** Uploaded font families and files, updated as fonts load. */
export function useFontCatalog(): FontCatalog {
  return useSyncExternalStore(subscribeFontCatalog, getFontCatalog, getFontCatalog);
}
