import type { ParsedComponent } from "@mcastiello/figmatic";
import { HtmlCode } from "../types";

/**
 * Reads metadata written by an HTML node parser.
 * @param {ParsedComponent | undefined} parsed Parsed node definition.
 * @param {HtmlCode} key Metadata key.
 * @returns {Metadata | undefined} Decoded metadata, if the parser stored it.
 */
export function readHtmlCode<Metadata>(parsed: ParsedComponent | undefined, key: HtmlCode): Metadata | undefined {
  const serialized = parsed?.code?.[key]?.[0];
  return serialized === undefined ? undefined : (JSON.parse(serialized) as Metadata);
}

/**
 * Stores structured parser metadata in the shared string-array code format.
 * @param {ParsedComponent} parsed Definition to update.
 * @param {HtmlCode} key Metadata key.
 * @param {Metadata} value Serializable metadata.
 * @returns {void}
 */
export function writeHtmlCode<Metadata>(parsed: ParsedComponent, key: HtmlCode, value: Metadata): void {
  (parsed.code ??= {})[key] = [JSON.stringify(value)];
}

/**
 * Reads one required module fragment.
 * @param {ParsedComponent} parsed Component parser output.
 * @param {HtmlCode} key Source fragment key.
 * @returns {string} Fragment to interpolate.
 */
export function requireHtmlCode(parsed: ParsedComponent, key: HtmlCode): string {
  const value = parsed.code?.[key]?.[0];
  if (value === undefined) throw new Error(`Missing component source fragment: ${key}`);
  return value;
}

/**
 * Joins optional source fragments without changing their internal whitespace.
 * @param {ParsedComponent} parsed Component parser output.
 * @param {HtmlCode} key Source group key.
 * @param {string} suffix Separator used when the group is present.
 * @returns {string} Joined source group.
 */
export function joinHtmlCode(parsed: ParsedComponent, key: HtmlCode, suffix = "\n"): string {
  const fragments = parsed.code?.[key];
  return fragments?.length ? fragments.join("\n") + suffix : "";
}
