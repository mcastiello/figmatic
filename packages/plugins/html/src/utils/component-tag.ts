import { kebabCase, normalizeTagPrefix } from "./export-names";

/**
 * Builds a CSS-safe custom element name from its base name and package version.
 * @param {string} name The base custom element name.
 * @param {string} version The version supplied by the generated component package.
 * @returns {string} A version-specific custom element tag.
 */
export function getComponentTag(name: string, version: string): string {
  const release = /^(\d+)(?:\.\d+){0,2}$/.test(version);
  const readable = kebabCase(version) || "unknown";
  // Keep distinct prereleases and metadata distinct after normalizing punctuation and case.
  const key = Array.from(version, (character) => character.codePointAt(0)!.toString(16)).join("-");
  const suffix = release ? readable : `${readable}-x-${key || "empty"}`;
  return `${normalizeTagPrefix(name)}-v${suffix}`;
}
