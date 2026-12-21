import type { InstanceStyleRule, TemplateElement } from "../types";

const baseLayer = "figmatic-components";
const overrideLayer = "figmatic-instance-overrides";

/**
 * Creates an attribute selector for an exported Figma layer marker.
 * @param {string} name Marker suffix.
 * @param {string} value Source layer or SVG part ID.
 * @returns {string} Attribute selector with an escaped value.
 */
function marker(name: string, value: string): string {
  const escaped = Array.from(value, (character) => {
    const code = character.codePointAt(0)!;
    return character === '"' || character === "\\" || code < 32 || code === 127 ? `\\${code.toString(16)} ` : character;
  }).join("");
  return /* language=CSS */ `[data-figma-style-${name}="${escaped}"]`;
}

/**
 * Resolves the selector for one placed layer or SVG part.
 * @param {InstanceStyleRule} rule Path and qualifiers for the override.
 * @returns {string} Override selector relative to the generated scope.
 */
function overrideSelector({ path, part, svgSource, modeGuard }: InstanceStyleRule): string {
  const target =
    svgSource !== undefined
      ? [...path.slice(0, -1).map((id) => marker("id", id)), marker("svg-id", svgSource)]
      : path.map((id) => marker("id", id));
  const svgPart = part === undefined ? "" : ` > svg > ${marker("part", part)}`;
  return /* language=CSS */ `:scope ${target.join(" ")}${svgPart}${modeGuard ?? ""}`;
}

/**
 * Merges overrides with identical declarations and scopes them to one component.
 * @param {string} tag Generated component tag.
 * @param {readonly InstanceStyleRule[]} rules Overrides in cascade order.
 * @returns {string} Scoped overrides, or an empty string when there are none.
 */
function scopedRules(tag: string, rules: readonly InstanceStyleRule[]): string {
  if (!rules.length) return "";
  const groups = new Map<string, Set<string>>();
  for (const rule of rules) {
    const body = rule.declarations.map((declaration) => `    ${declaration}`).join("\n");
    const selectors = groups.get(body) ?? new Set<string>();
    selectors.add(overrideSelector(rule));
    groups.set(body, selectors);
  }
  const css = Array.from(
    groups,
    ([declarations, selectors]) => /* language=CSS */ `  ${[...selectors].join(",\n  ")} {\n${declarations}\n  }`,
  ).join("\n");
  return /* language=CSS */ `@scope (${tag}) to (:scope ${tag}) {\n${css}\n}`;
}

type TemplateOverrides = { sources: Set<string>; hasStyledLayers: boolean };

/**
 * Identifies placements with recorded overrides and any layers that serve as override targets.
 * @param {ReadonlyArray<TemplateElement | undefined>} templates Component roots in variant order.
 * @param {ReadonlyMap<string, InstanceStyleRule[]>} styles Override rules keyed by placement ID.
 * @returns {TemplateOverrides} Override source IDs by first occurrence and whether the template needs cascade layers.
 */
function collectTemplateOverrides(
  templates: ReadonlyArray<TemplateElement | undefined>,
  styles: ReadonlyMap<string, InstanceStyleRule[]>,
): TemplateOverrides {
  const sources = new Set<string>();
  let hasStyledLayers = false;

  /**
   * Collects placement IDs in depth-first template order.
   * @param {TemplateElement | undefined} element Current layer.
   * @returns {void}
   */
  const visit = (element: TemplateElement | undefined): void => {
    if (!element) return;
    if (element.attributes["data-figma-style-svg-id"] !== undefined) hasStyledLayers = true;
    const source = element.attributes["data-figma-style-id"];
    if (source !== undefined) {
      hasStyledLayers = true;
      if (styles.has(source) && element.attributes["data-figma-instance"] !== undefined) sources.add(source);
    }
    element.children.forEach(visit);
  };
  templates.forEach(visit);
  return { sources, hasStyledLayers };
}

/**
 * Wraps nonempty CSS in a named cascade layer.
 * @param {string} name Layer name.
 * @param {string} css Layer stylesheet.
 * @returns {string} Indented cascade layer or an empty string.
 */
function cssLayer(name: string, css: string): string {
  if (!css) return "";
  const body = css
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
  return /* language=CSS */ `@layer ${name} {\n${body}\n}`;
}

/**
 * Adds placement-specific styles to a component stylesheet.
 * @param {string} tag Generated component tag.
 * @param {string} base Base component stylesheet.
 * @param {ReadonlyArray<TemplateElement | undefined>} templates Component roots in variant order.
 * @param {ReadonlyMap<string, InstanceStyleRule[]>} styles Override rules keyed by placement ID.
 * @returns {string} Component stylesheet with applicable placement and mode overrides.
 */
export function instanceStyleCss(
  tag: string,
  base: string,
  templates: ReadonlyArray<TemplateElement | undefined>,
  styles: ReadonlyMap<string, InstanceStyleRule[]>,
): string {
  const { sources, hasStyledLayers } = collectTemplateOverrides(templates, styles);
  if (!hasStyledLayers) return base;

  const rules = Array.from(sources).flatMap((id) => styles.get(id) ?? []);
  const normal = scopedRules(
    tag,
    rules.filter(({ modeGuard }) => modeGuard === undefined),
  );
  const modes = scopedRules(
    tag,
    rules.filter(({ modeGuard }) => modeGuard !== undefined),
  );
  const layerOrder = /* language=CSS */ `@layer ${baseLayer}, ${overrideLayer};`;
  return [layerOrder, cssLayer(baseLayer, base), cssLayer(overrideLayer, normal), modes].filter(Boolean).join("\n");
}
