import {
  isStyledNode,
  NodeStylesCollection,
  NodesCollection,
  NodeType,
  StyleType,
  TokensCollection,
  type FigmaNode,
} from "@mcastiello/figmatic";
import type { StyleTheme, StyleTokenReferences } from "../types";
import { parseTextStyles } from "./style-parse";
import { getEffectRules, getEffectStyleRules, getNodeTextStyles, getPaintStyle, getPaintStyleRules } from "./styles";
import { kebabCase } from "./export-names";
import { hasImageFills } from "./image-fills";
import { reference } from "./token-names";

type StyleValues = {
  kind: string;
  name: string;
  remote: boolean;
  values: Map<string, string>;
  fromSelectedPage: boolean;
};

/**
 * Collects saved paint values suitable for CSS tokens.
 * @param {ReturnType<typeof getPaintStyle>} paint Resolved Figma paint.
 * @returns {[string, string][]} Background and color properties for the saved paint.
 */
function paintValues(paint: ReturnType<typeof getPaintStyle>): [string, string][] {
  if (!paint || hasImageFills(paint.value)) return [];
  const entries: [string, string][] = [["background", paint.value]];
  const color = paint.rules["background-color"];
  if (color && !paint.rules["background-image"]) entries.push(["color", color]);
  return entries;
}

/**
 * Collects the saved effect values for HTML and SVG.
 * @param {(context: "box" | "text" | "vector") => Record<string, string>} render Function that resolves CSS effects for a rendering context.
 * @returns {[string, string][]} Effect declarations by CSS property.
 */
function effectValues(render: (context: "box" | "text" | "vector") => Record<string, string>): [string, string][] {
  const entries = Object.entries({ ...render("box"), ...render("text") });
  const vectorFilter = render("vector").filter;
  if (vectorFilter) entries.push(["vector-filter", vectorFilter]);
  return entries;
}

/**
 * Collects saved style values from selected nodes and fallback samples.
 * @returns {Map<string, StyleValues>} Usable saved styles indexed by Figma ID.
 */
function styleValues(): Map<string, StyleValues> {
  const styles = new Map<string, StyleValues>();
  /**
   * Records a sample if its type matches the saved style and it has CSS declarations.
   * @param {string} id Saved style ID.
   * @param {StyleType} type Expected Figma style type.
   * @param {string} kind CSS token family.
   * @param {Iterable<[string, string]>} rules CSS property and value pairs.
   * @param {boolean} fromSelectedPage Whether the sample came from a selected page.
   * @returns {void}
   */
  const add = (
    id: string,
    type: StyleType,
    kind: string,
    rules: Iterable<[string, string]>,
    fromSelectedPage = true,
  ): void => {
    const record = NodeStylesCollection.get(id);
    if (!record || record.styleType !== type || !record.name) return;
    const values = new Map(rules);
    if (values.size) {
      styles.set(record.id, { kind, name: record.name, remote: record.remote === true, values, fromSelectedPage });
    }
  };

  for (const node of NodesCollection.values()) {
    const definition = node.definition;
    if (!isStyledNode(definition) || !definition.styles) continue;
    const { fill, fills, stroke, strokes, effect, text } = definition.styles;
    for (const [id, property] of [
      [fill ?? fills, "fills"],
      [stroke ?? strokes, "strokes"],
    ] as const) {
      if (!id || styles.has(id)) continue;
      add(id, StyleType.Fill, "paint", paintValues(getPaintStyle(node, property)));
    }
    if (effect && !styles.has(effect)) {
      add(
        effect,
        StyleType.Effect,
        "effect",
        effectValues((context) => getEffectRules(node, context)),
      );
    }
    if (text && !styles.has(text)) {
      const typography = getNodeTextStyles(definition);
      if (typography) add(text, StyleType.Text, "text", parseTextStyles(typography));
    }
  }
  for (const id of NodeStylesCollection.keys()) {
    if (styles.has(id)) continue;
    for (const sample of TokensCollection.getStyleSamples(id)) {
      if ("fills" in sample) {
        add(id, StyleType.Fill, "paint", paintValues(getPaintStyleRules(sample, "fills")), false);
      } else if ("effects" in sample) {
        add(
          id,
          StyleType.Effect,
          "effect",
          effectValues((context) => getEffectStyleRules(sample.effects, context)),
          false,
        );
      } else {
        add(id, StyleType.Text, "text", parseTextStyles(sample.style), false);
      }
      if (styles.has(id)) break;
    }
  }
  return styles;
}

/**
 * Parses a Figma style path into folder and style names.
 * @param {string} name Saved style name.
 * @returns {string[]} Nonempty path segments.
 */
function segments(name: string): string[] {
  return name
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Assigns CSS theme names to Figma style folders.
 * @param {ReadonlyMap<string, StyleValues>} styles Saved styles with usable values.
 * @returns {Map<string, StyleTheme>} Theme metadata indexed by folder.
 */
function collectStyleThemes(styles: ReadonlyMap<string, StyleValues>): Map<string, StyleTheme> {
  const names = new Set<string>();
  for (const style of styles.values()) {
    if (style.remote) continue;
    const path = segments(style.name);
    if (path.length > 1) names.add(path[0]);
  }
  const themes = new Map<string, StyleTheme>();
  const used = new Set<string>();
  const baseIds = new Set([...names].map((folder) => kebabCase(folder) || "style"));
  for (const folder of [...names].sort()) {
    const base = kebabCase(folder) || "style";
    let id = base;
    for (let index = 2; used.has(id) || (id !== base && baseIds.has(id)); index++) id = `${base}-${index}`;
    used.add(id);
    themes.set(folder, { id, label: id, classes: [`figma-style-theme-${id}`] });
  }
  return themes;
}

/**
 * Lists CSS themes derived from the available saved styles.
 * @returns {StyleTheme[]} Theme IDs, labels, and CSS classes.
 */
export function getStyleThemes(): StyleTheme[] {
  return [...collectStyleThemes(styleValues()).values()];
}

/**
 * Generates saved style custom properties and their theme overrides.
 * @param {Set<string>} occupied Custom property names already reserved by this export.
 * @param {Map<string, ReadonlyMap<string, string>> | undefined} references Output index for CSS names by style and property.
 * @returns {string} Saved style token stylesheet.
 */
export function generateStyleTokens(
  occupied: Set<string>,
  references?: Map<string, ReadonlyMap<string, string>>,
): string {
  references?.clear();
  const styles = styleValues();
  const themes = collectStyleThemes(styles);
  const names = new Map<string, string>();
  const defaults = new Map<string, string>();
  const choices = new Map<StyleTheme, Map<string, string>>();

  /**
   * Reserves a CSS custom property name for a saved style or theme selection.
   * @param {string} key Stable style or theme selection key.
   * @param {string} base Preferred CSS custom property name.
   * @returns {string} Allocated CSS custom property name.
   */
  const allocate = (key: string, base: string): string => {
    const existing = names.get(key);
    if (existing) return existing;
    let name = base;
    for (let index = 2; occupied.has(name); index++) name = `${base}-${index}`;
    names.set(key, name);
    occupied.add(name);
    return name;
  };

  const orderedStyles = [...styles].sort(
    ([left, first], [right, second]) =>
      Number(second.fromSelectedPage) - Number(first.fromSelectedPage) || left.localeCompare(right),
  );
  for (const [id, { kind, name, remote, values }] of orderedStyles) {
    const parts = segments(name);
    const theme = !remote && parts.length > 1 ? themes.get(parts[0]) : undefined;
    const path = theme ? parts.slice(1) : parts;
    const slug = kebabCase(path.join(" ")) || "value";
    const choicesForTheme = theme ? (choices.get(theme) ?? new Map<string, string>()) : undefined;
    if (theme && choicesForTheme) choices.set(theme, choicesForTheme);

    const tokens = new Map<string, string>();
    for (const [property, value] of values) {
      const base = `${kind}-${slug}-${property}`;
      const key = JSON.stringify([kind, path.map((entry) => entry.toLowerCase()), property]);
      const authored = allocate(`authored:${id}:${property}`, `--figma-style-${theme ? theme.id + "-" : ""}${base}`);
      defaults.set(authored, value);
      if (!choicesForTheme) {
        tokens.set(property, authored);
        continue;
      }

      const selection = allocate(`selection:${key}`, `--figma-style-theme-${base}`);
      if (choicesForTheme.has(selection)) {
        const duplicate = allocate(`selection:${key}:${id}`, `--figma-style-theme-${base}`);
        choicesForTheme.set(duplicate, value);
        tokens.set(property, duplicate);
      } else {
        choicesForTheme.set(selection, value);
        tokens.set(property, selection);
      }
    }
    references?.set(id, tokens);
  }

  /**
   * Formats saved style custom properties as a CSS rule.
   * @param {string} selector CSS selector for the saved style values.
   * @param {ReadonlyMap<string, string>} rules Style token names and values.
   * @returns {string} Formatted CSS block.
   */
  const block = (selector: string, rules: ReadonlyMap<string, string>): string =>
    /* language=CSS */ `${selector} {\n${[...rules].map(([name, value]) => `  ${name}: ${value};`).join("\n")}\n}`;
  if (!defaults.size) return "";
  return (
    [
      block(":root", defaults),
      ...[...choices].map(
        ([
          {
            classes: [name],
          },
          rules,
        ]) => block(/* language=CSS */ `:root.${name}, :root .${name}, .${name} :where([data-figma-modes])`, rules),
      ),
    ].join("\n\n") + "\n"
  );
}

/**
 * References a saved style token when the export includes it.
 * @param {StyleTokenReferences} references Custom property names by style ID and property.
 * @param {string | undefined} id Saved Figma style ID.
 * @param {string} property Requested CSS property.
 * @param {string} fallback Authored value to keep as a fallback.
 * @returns {string} CSS token reference or the authored value.
 */
export function styleTokenReference(
  references: StyleTokenReferences,
  id: string | undefined,
  property: string,
  fallback: string,
): string {
  const token = id && references.get(id)?.get(property);
  return token ? reference(token, fallback) : fallback;
}

/**
 * Uses saved style references in the parsed CSS for a layer.
 * @param {FigmaNode} node Source Figma layer.
 * @param {Record<string, string>} original CSS properties before saved styles are applied.
 * @param {StyleTokenReferences} references Custom property names by style ID and property.
 * @param {boolean} vectorGeometry Whether SVG paths render this layer?s geometry.
 * @returns {Record<string, string>} Layer CSS with references for available saved styles.
 */
export function applyStyleTokens(
  node: FigmaNode,
  original: Record<string, string>,
  references: StyleTokenReferences,
  vectorGeometry: boolean,
): Record<string, string> {
  const definition = node.definition;
  if (node.type === NodeType.Instance || !isStyledNode(definition) || !definition.styles) return original;
  const { fill, fills, stroke, strokes, effect, text } = definition.styles;
  const rules = { ...original };
  if (node.type === NodeType.Text && rules.color) {
    rules.color = styleTokenReference(references, fill ?? fills, "color", rules.color);
  } else if (!vectorGeometry && references.get(fill ?? fills ?? "")?.has("background")) {
    const paint = getPaintStyle(node, "fills");
    if (paint && !hasImageFills(paint.value)) {
      delete rules["background-color"];
      delete rules["background-image"];
      rules.background = styleTokenReference(references, fill ?? fills, "background", paint.value);
    }
  }

  const context = vectorGeometry ? "vector" : node.type === NodeType.Text ? "text" : "box";
  const effects = effect && references.has(effect) ? getEffectRules(node, context) : undefined;
  if (!vectorGeometry && references.get(stroke ?? strokes ?? "")?.has("color")) {
    const paint = getPaintStyle(node, "strokes")?.rules["background-color"];
    if (paint) {
      for (const key of ["border", "border-color", "box-shadow"]) {
        const value = rules[key];
        if (!value) continue;
        const shadow = key === "box-shadow" ? effects?.[key] : undefined;
        const prefix = shadow && value.endsWith(shadow) ? value.slice(0, -shadow.length) : value;
        rules[key] =
          prefix.replaceAll(paint, styleTokenReference(references, stroke ?? strokes, "color", paint)) +
          value.slice(prefix.length);
      }
    }
  }

  if (effects) {
    for (const [property, value] of Object.entries(effects)) {
      const name = vectorGeometry && property === "filter" ? "vector-filter" : property;
      const current = rules[property];
      if (current?.endsWith(value)) {
        rules[property] = current.slice(0, -value.length) + styleTokenReference(references, effect, name, value);
      }
    }
  }

  if (text) {
    for (const property of references.get(text)?.keys() ?? []) {
      if (rules[property]) rules[property] = styleTokenReference(references, text, property, rules[property]);
    }
  }
  return rules;
}
