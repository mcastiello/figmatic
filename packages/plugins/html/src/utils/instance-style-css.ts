import type { InstanceSlot, InstanceStyleRule, TemplateElement } from "../types";
import { variantClass } from "./variant-selection";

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
 * @param {string} guard Active parent variant selector for a shared instance.
 * @returns {string} Override selector relative to the generated scope.
 */
function overrideSelector({ path, part, svgSource, modeGuard }: InstanceStyleRule, guard: string): string {
  const target =
    svgSource !== undefined
      ? [...path.slice(0, -1).map((id) => marker("id", id)), marker("svg-id", svgSource)]
      : path.map((id) => marker("id", id));
  const svgPart = part === undefined ? "" : ` > svg > ${marker("part", part)}`;
  return /* language=CSS */ `:scope${guard} ${target.join(" ")}${svgPart}${modeGuard ?? ""}`;
}

/**
 * Merges overrides with identical declarations and scopes them to one component.
 * @param {string} tag Generated component tag.
 * @param {readonly { rule: InstanceStyleRule; guard: string }[]} rules Overrides and variant selectors in cascade order.
 * @param {string} limitTag The component tag at the nested scope boundary.
 * @returns {string} Scoped overrides, or an empty string when there are none.
 */
function scopedRules(
  tag: string,
  rules: readonly { rule: InstanceStyleRule; guard: string }[],
  limitTag: string,
): string {
  if (!rules.length) return "";
  const groups = new Map<string, Set<string>>();
  for (const { rule, guard } of rules) {
    const body = rule.declarations.map((declaration) => `    ${declaration}`).join("\n");
    const selectors = groups.get(body) ?? new Set<string>();
    selectors.add(overrideSelector(rule, guard));
    groups.set(body, selectors);
  }
  const css = Array.from(
    groups,
    ([declarations, selectors]) => /* language=CSS */ `  ${[...selectors].join(",\n  ")} {\n${declarations}\n  }`,
  ).join("\n");
  return /* language=CSS */ `@scope (${tag}) to (:scope ${limitTag}) {\n${css}\n}`;
}

type TemplateOverrides = { sources: Map<string, Set<number>>; hasStyledLayers: boolean };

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
  const sources = new Map<string, Set<number>>();
  let hasStyledLayers = false;

  /**
   * Collects placement IDs in depth-first template order.
   * @param {TemplateElement | undefined} element Current layer.
   * @param {number} variant Authored variant index.
   * @returns {void}
   */
  const visit = (element: TemplateElement | undefined, variant: number): void => {
    if (!element) return;
    if (element.attributes["data-figma-style-svg-id"] !== undefined) hasStyledLayers = true;
    const source = element.attributes["data-figma-style-id"];
    if (source !== undefined) {
      hasStyledLayers = true;
      if (styles.has(source) && element.attributes["data-figma-instance"] !== undefined) {
        const variants = sources.get(source) ?? new Set<number>();
        variants.add(variant);
        sources.set(source, variants);
      }
    }
    element.children.forEach((child) => visit(child, variant));
  };
  templates.forEach(visit);
  return { sources, hasStyledLayers };
}

/**
 * Finds Figma placement IDs that share an exported slot with another placement.
 *
 * @param {ReadonlyArray<readonly InstanceSlot[]>} variants Slots in variant order.
 * @returns {Set<string>} Placement IDs that need parent variant selectors.
 */
function sharedPlacements(variants: ReadonlyArray<readonly InstanceSlot[]>): Set<string> {
  const placements = new Map<string, Set<string>>();
  for (const slots of variants) {
    for (const { id, nodeId } of slots) {
      const sources = placements.get(id) ?? new Set<string>();
      sources.add(nodeId);
      placements.set(id, sources);
    }
  }
  return new Set(Array.from(placements.values()).flatMap((ids) => (ids.size > 1 ? [...ids] : [])));
}

/**
 * Restricts a placement's rules to the rows where it occurs.
 *
 * @param {ReadonlySet<number>} variants Authored rows using the placement.
 * @param {readonly (readonly string[])[]} [selectors] CSS pseudo and visual selectors by row.
 * @returns {string | undefined} Scope qualifier or undefined for a nonselectable placement.
 */
function placementGuard(variants: ReadonlySet<number>, selectors?: readonly (readonly string[])[]): string | undefined {
  const conditions = [
    ...new Set([...variants].flatMap((index) => (selectors ? (selectors[index] ?? []) : [`.${variantClass(index)}`]))),
  ];
  if (conditions.includes("")) return "";
  if (!conditions.length) return undefined;
  return conditions.length === 1 ? conditions[0] : `:is(${conditions.join(", ")})`;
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
 * @param {ReadonlyArray<readonly InstanceSlot[]>} [instances] Rendered slots by authored row.
 * @param {readonly (readonly string[])[]} [selectors] Selectors in authored row order.
 * @param {string} [visualLimitTag] Unqualified component scope limit when emitting conditional story overrides.
 * @returns {string} Component stylesheet with applicable placement and mode overrides.
 */
export function instanceStyleCss(
  tag: string,
  base: string,
  templates: ReadonlyArray<TemplateElement | undefined>,
  styles: ReadonlyMap<string, InstanceStyleRule[]>,
  instances: ReadonlyArray<readonly InstanceSlot[]> = [],
  selectors?: readonly (readonly string[])[],
  visualLimitTag?: string,
): string {
  const { sources, hasStyledLayers } = collectTemplateOverrides(templates, styles);
  if (!hasStyledLayers) return base;

  const shared = sharedPlacements(instances);
  const rules = [...sources].flatMap(([id, variants]) => {
    if (visualLimitTag && !shared.has(id)) return [];
    const guard = shared.has(id) ? placementGuard(variants, selectors) : "";
    return guard === undefined ? [] : (styles.get(id) ?? []).map((rule) => ({ rule, guard }));
  });
  if (visualLimitTag && !base && !rules.length) return "";
  const limitTag = visualLimitTag ?? tag;
  const normal = scopedRules(
    tag,
    rules.filter(({ rule }) => rule.modeGuard === undefined),
    limitTag,
  );
  const modes = scopedRules(
    tag,
    rules.filter(({ rule }) => rule.modeGuard !== undefined),
    limitTag,
  );
  const layerOrder = /* language=CSS */ `@layer ${baseLayer}, ${overrideLayer};`;
  return [layerOrder, cssLayer(baseLayer, base), cssLayer(overrideLayer, normal), modes].filter(Boolean).join("\n");
}
