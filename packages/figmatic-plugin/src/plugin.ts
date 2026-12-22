import type { FigmaPluginGlobals } from "./plugin-globals.js";

export type * from "./plugin-globals.js";
export type * from "@figma/plugin-typings/plugin-api-standalone.js";

declare const figma: FigmaPluginGlobals["figma"];
declare const __html__: FigmaPluginGlobals["__html__"];
declare const __uiFiles__: FigmaPluginGlobals["__uiFiles__"];
declare const fetch: FigmaPluginGlobals["fetch"];

/** Access the live Plugin API from the main code of a Figma plugin. */
export function getFigmaPluginGlobals(): FigmaPluginGlobals {
  if (typeof figma === "undefined") {
    throw new ReferenceError("The Figma Plugin API is available only in the Figma plugin host.");
  }

  return {
    figma,
    __html__: typeof __html__ === "undefined" ? undefined : __html__,
    __uiFiles__: typeof __uiFiles__ === "undefined" ? undefined : __uiFiles__,
    fetch: (url, init) => fetch(url, init),
  };
}
