import {
  isTypedNode,
  LayoutMode,
  LayoutWrap,
  NodeType,
  type FigmaNode,
  type FrameNodeData,
  type ParsedNode,
} from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import type { InstanceStyleDelta, CssRules, ParsedNodeLookup, InstanceOverride, StyleTokenReferences } from "../types";
import { getNodePlacement, getNodeRules } from "../utils";
import { NodeParser } from "../nodes/node-parser";
import { applyStyleTokens } from "../utils/style-tokens";
import { TextParser } from "../nodes/text-parser";
import { VectorParser } from "../nodes/vector-parser";

type DeltaOptions = {
  hasGraphic: (id: string) => boolean;
  hasGraphicRoot?: (id: string) => boolean;
  delegatedFill?: boolean;
};

const layoutSize = "width height min-width min-height max-width max-height box-sizing";
const layoutItem =
  "flex flex-shrink align-self grid-row grid-column --figmatic-instance-width --figmatic-instance-height";
const layoutPosition = "position left top transform transform-origin";
const layoutFlow =
  "display flex-direction justify-content align-items align-content flex-wrap column-gap row-gap padding " +
  "grid-template-columns grid-template-rows";
const background = "background background-image background-color";
const border = "border border-width border-style border-color box-shadow";
const effects = "box-shadow text-shadow filter backdrop-filter";
const typography =
  "font-family font-style font-weight font-size line-height letter-spacing text-indent text-align align-content " +
  "font-variant-position font-feature-settings text-transform font-variant text-decoration display " +
  "-webkit-box-orient -webkit-line-clamp text-overflow white-space overflow color";

const fieldGroups: ReadonlyArray<readonly [string, string]> = [
  [
    "size width height layoutSizingHorizontal layoutSizingVertical primaryAxisSizingMode counterAxisSizingMode",
    layoutSize + " " + layoutItem + " display position",
  ],
  ["minWidth maxWidth minHeight maxHeight preserveRatio", layoutSize],
  ["relativeTransform rotation x y", layoutPosition],
  ["layoutPositioning constraints", layoutPosition + " " + layoutSize + " " + layoutItem],
  [
    "layoutAlign layoutGrow gridRowAnchorIndex gridColumnAnchorIndex gridRowSpan gridColumnSpan",
    layoutSize + " " + layoutItem,
  ],
  ["layoutMode layoutWrap", layoutFlow + " " + layoutSize],
  [
    "primaryAxisAlignItems counterAxisAlignItems counterAxisAlignContent itemSpacing counterAxisSpacing gridColumnGap gridRowGap gridColumnsSizing gridRowsSizing",
    layoutFlow,
  ],
  ["padding paddingTop paddingRight paddingBottom paddingLeft", "padding"],
  ["fills fill textRangeFills background backgroundColor", background + " color"],
  ["strokes stroke strokeWeight strokeAlign strokeDashes individualStrokeWeights strokesIncludedInLayout", border],
  [
    "cornerRadius cornerSmoothing rectangleCornerRadii topLeftRadius topRightRadius bottomLeftRadius bottomRightRadius",
    "border-radius",
  ],
  ["opacity", "opacity"],
  ["effects effect", effects],
  ["clipsContent overflowDirection", "overflow overflow-x overflow-y"],
  ["visible", "display"],
  [
    "style fontFamily fontStyle fontWeight fontSize lineHeight letterSpacing paragraphIndent paragraphSpacing textAlignHorizontal textAlignVertical textCase textDecoration textTruncation maxLines opentypeFlags",
    typography,
  ],
  ["styles", background + " " + border + " " + effects + " " + typography],
];

const shorthands = {
  background: ["background-color", "background-image"],
  border: ["border-width", "border-style", "border-color"],
  flex: ["flex-shrink"],
  overflow: ["overflow-x", "overflow-y"],
} as const;

const hostSizing = new Set((layoutSize + " " + layoutItem + " " + layoutPosition).split(" "));
const styleFields = new Map([
  ["inheritFillStyleId", "fills"],
  ["fillStyleId", "fills"],
  ["inheritStrokeStyleId", "strokes"],
  ["strokeStyleId", "strokes"],
  ["inheritEffectStyleId", "effects"],
  ["effectStyleId", "effects"],
  ["inheritTextStyleId", "style"],
  ["textStyleId", "style"],
]);

/**
 * Compares source layers with their overrides to produce instance CSS.
 */
export class InstanceStyleParser {
  /**
   * Normalizes Figma override fields and expands changed variable bindings.
   * @param {InstanceOverride} entry - The source layer and its instance snapshot.
   * @returns {ReadonlySet<string>} Authoritative fields that can generate CSS overrides.
   */
  static #fieldsFor(entry: InstanceOverride): ReadonlySet<string> {
    const fields = new Set(
      entry.fields.map((field) => {
        const name = field.split(".", 1)[0];
        return styleFields.get(name) ?? name;
      }),
    );
    if (fields.has("boundVariables")) {
      const before = new Map(Object.entries(entry.source.definition.boundVariables ?? {}));
      const after = new Map(Object.entries(entry.override.definition.boundVariables ?? {}));
      const keys = new Set([...before.keys(), ...after.keys()]);
      for (const key of keys) {
        if (JSON.stringify(before.get(key)) !== JSON.stringify(after.get(key))) fields.add(key);
      }
    }
    return fields;
  }

  /**
   * Restricts a CSS diff to declarations influenced by the overridden fields.
   * @param {ReadonlySet<string>} fields - The normalized Figma override fields.
   * @returns {Set<string>} The CSS properties allowed in this diff.
   */
  static #allowedProperties(fields: ReadonlySet<string>): Set<string> {
    const properties = new Set<string>();
    for (const [group, styles] of fieldGroups) {
      if (group.split(" ").some((field) => fields.has(field))) {
        for (const property of styles.split(" ")) properties.add(property);
      }
    }
    return properties;
  }

  /**
   * Resolves CSS for an override snapshot or source layer.
   * @param {FigmaNode} node - The layer whose styling is resolved.
   * @param {ParsedNode | undefined} parsed - Previously parsed HTML properties for the layer.
   * @param {boolean} vector - Whether SVG supplies the layer's paint.
   * @param {boolean} renderInstanceContents - Whether to use rules for the instance's frame contents.
   * @param {StyleTokenReferences} styleTokens - Shared styles for the active export.
   * @param {boolean} placement - Whether to include the layer's parent-relative positioning.
   * @returns {CssRules} The comparable declarations for the layer.
   */
  static #layerRules(
    node: FigmaNode,
    parsed: ParsedNode | undefined,
    vector: boolean,
    renderInstanceContents: boolean,
    styleTokens: StyleTokenReferences,
    placement: boolean,
  ): CssRules {
    const parsedStyles = parsed?.definition.styles.rules;
    const usesParsed = !renderInstanceContents && Boolean(parsed?.definition.code?.[HtmlCode.Vector]?.[0]) === vector;
    const rules = usesParsed && parsedStyles ? { ...parsedStyles } : getNodeRules(node, vector, renderInstanceContents);
    if (!(usesParsed && parsedStyles) && isTypedNode(node, NodeType.Text)) {
      TextParser.addTypography(node, rules);
    }

    const styled = applyStyleTokens(node, rules, styleTokens, vector);
    const position = placement && node.parent ? getNodePlacement(node, node.parent) : {};
    const result = { ...styled, ...position };
    if (node.type === NodeType.Instance && !renderInstanceContents) {
      Object.assign(result, NodeParser.instanceSizing(result, position));
    }
    if (!NodeParser.isRenderable(node)) {
      result.display = "none";
    }
    return result;
  }

  /**
   * Finds changed CSS properties with resets and shorthand ordering.
   * @param {CssRules} before - The source layer's CSS.
   * @param {CssRules} after - The overridden layer's CSS.
   * @param {ReadonlySet<string>} allowed - Properties this override can affect.
   * @returns {CssRules} Declarations needed to apply the override.
   */
  static #cssDifference(before: CssRules, after: CssRules, allowed: ReadonlySet<string>): CssRules {
    const rules: CssRules = {};
    const properties = new Set([...Object.keys(before), ...Object.keys(after)]);
    const normalized = new Set<string>();

    // Switching between a shorthand and its longhands requires the whole family in cascade order.
    for (const [shorthand, longhands] of Object.entries(shorthands)) {
      if (!allowed.has(shorthand) || before[shorthand] === after[shorthand]) continue;
      rules[shorthand] = after[shorthand] ?? "unset";
      normalized.add(shorthand);
      for (const property of longhands) {
        const value = after[property];
        if (value !== undefined) rules[property] = value;
        normalized.add(property);
      }
    }
    for (const property of properties) {
      if (allowed.has(property) && !normalized.has(property) && before[property] !== after[property]) {
        rules[property] = after[property] ?? "unset";
      }
    }
    return rules;
  }

  /**
   * Calculates the CSS overrides for a mounted instance layer.
   * @param {InstanceOverride} entry - The matching source node and instance snapshot.
   * @param {ParsedNodeLookup} getParsedNode - Resolves HTML parser output by node ID.
   * @param {StyleTokenReferences} styleTokens - Shared styles for the active export.
   * @param {DeltaOptions} options - Graphic and delegated fill context for the layer.
   * @returns {InstanceStyleDelta[]} Styles to apply to the layer's box or SVG parts.
   */
  static layerDeltas(
    entry: InstanceOverride,
    getParsedNode: ParsedNodeLookup,
    styleTokens: StyleTokenReferences,
    options: DeltaOptions,
  ): InstanceStyleDelta[] {
    const fields = this.#fieldsFor(entry);
    const allowed = this.#allowedProperties(fields);
    if (!allowed.size) return [];
    const { source, override } = entry;
    const graphicRoot = options.hasGraphicRoot?.(source.id) ?? false;
    const sourceGraphic = graphicRoot || options.hasGraphic(source.id);
    const fillChanged = ["fills", "fill", "textRangeFills", "styles"].some((field) => fields.has(field));
    const strokeChanged = ["strokes", "stroke", "styles"].some((field) => fields.has(field));
    const result: InstanceStyleDelta[] = [];

    if (sourceGraphic) {
      const rules: CssRules = {};
      for (const role of ["fill", "stroke"] as const) {
        if (role === "fill" ? !fillChanged || options.delegatedFill : !strokeChanged) continue;
        const before = VectorParser.overridePaint(undefined, source, role, styleTokens);
        const after = VectorParser.overridePaint(undefined, override, role, styleTokens);
        if (after !== undefined && before !== after) {
          rules[role] = after;
          rules[`${role}-opacity`] = "1";
        }
      }
      if (Object.keys(rules).length) result.push({ rules, svgSource: source.id });
      if (!graphicRoot && !entry.root) return result;
    }

    const sourceParsed = getParsedNode(source.id);
    const overrideParsed = getParsedNode(override.id);
    const beforeSvg = VectorParser.getGeometry(sourceParsed?.definition);
    const afterSvg = VectorParser.getGeometry(overrideParsed?.definition);
    const before = this.#layerRules(source, sourceParsed, Boolean(beforeSvg), false, styleTokens, !entry.root);
    const after = this.#layerRules(
      override,
      overrideParsed,
      Boolean(beforeSvg),
      Boolean(entry.root),
      styleTokens,
      !entry.root,
    );
    if (fields.has("visible") && before.display === "none" && after.display === undefined) {
      after.display = source.type === NodeType.Text ? "inline" : "block";
    }

    if (entry.root) for (const property of hostSizing) allowed.delete(property);
    if (sourceGraphic) {
      // SVG handles paint and internal layout. A directly exported layer still has an outer CSS box.
      for (const property of [...allowed]) {
        if (!hostSizing.has(property) && (property !== "display" || !fields.has("visible"))) allowed.delete(property);
      }
    } else if (options.delegatedFill) {
      if (source.type === NodeType.Text) allowed.delete("color");
      else if (!beforeSvg) for (const property of background.split(" ")) allowed.delete(property);
    }

    const wrapper = this.#cssDifference(before, after, allowed);
    if (Object.keys(wrapper).length) result.push({ rules: wrapper });

    if (beforeSvg && (fillChanged || strokeChanged)) {
      const afterPaths = new Map(afterSvg?.children.map((path) => [path.key, path]));
      for (const path of beforeSvg.children) {
        const role = path.key.startsWith("fill-") ? "fill" : path.key.startsWith("stroke-") ? "stroke" : undefined;
        if (!role || (role === "fill" ? !fillChanged || options.delegatedFill : !strokeChanged)) continue;
        const next = afterPaths.get(path.key);
        const previousColor = VectorParser.overridePaint(path, source, role, styleTokens);
        const color = afterSvg && !next ? "none" : VectorParser.overridePaint(next, override, role, styleTokens);
        const rules: CssRules = {};
        if (color !== undefined && color !== previousColor) rules.fill = color;
        if (next?.styles["fill-rule"] && next.styles["fill-rule"] !== path.styles["fill-rule"]) {
          rules["fill-rule"] = next.styles["fill-rule"];
        }
        if (Object.keys(rules).length) result.push({ rules, part: path.key });
      }
    }
    return result;
  }

  /**
   * Repositions immediate children when an instance overrides its parent's layout mode.
   * @param {InstanceOverride} entry - The source and overridden parent layout.
   * @returns {{ layer: string; rules: CssRules }[]} Child layer IDs and their placement overrides.
   */
  static childPlacementDeltas(entry: InstanceOverride): { layer: string; rules: CssRules }[] {
    type ParentLayout = Partial<Pick<FrameNodeData, "layoutMode" | "layoutWrap" | "itemSpacing">>;
    const fields = this.#fieldsFor(entry);
    const oldLayout = entry.source.definition as ParentLayout;
    const newLayout = entry.override.definition as ParentLayout;
    const oldSpacing = oldLayout.itemSpacing ?? 0;
    const newSpacing = newLayout.itemSpacing ?? 0;
    const modeChanged =
      fields.has("layoutMode") &&
      (oldLayout.layoutMode ?? LayoutMode.None) !== (newLayout.layoutMode ?? LayoutMode.None);
    const wrapChanged =
      fields.has("layoutWrap") &&
      (oldLayout.layoutWrap ?? LayoutWrap.NoWrap) !== (newLayout.layoutWrap ?? LayoutWrap.NoWrap);
    const overlapChanged = fields.has("itemSpacing") && oldSpacing !== newSpacing && (oldSpacing < 0 || newSpacing < 0);
    if (!modeChanged && !wrapChanged && !overlapChanged) return [];

    const snapshots = isTypedNode(entry.override, NodeType.Instance)
      ? (entry.override.overrides ?? [])
      : entry.override.children;
    const bySourceId = new Map(snapshots.map((child) => [child.id.split(";").at(-1), child]));
    return entry.source.children.flatMap((source) => {
      const snapshot = bySourceId.get(source.id);
      if (!snapshot) return [];

      const before = getNodePlacement(source, entry.source);
      const after = getNodePlacement(snapshot, entry.override);
      const snapshotRules = getNodeRules(snapshot);
      if (source.type === NodeType.Instance) {
        Object.assign(before, NodeParser.instanceSizing({ ...getNodeRules(source), ...before }, before));
        Object.assign(after, NodeParser.instanceSizing({ ...snapshotRules, ...after }, after));
      }

      // Drop a no-longer-applicable placement rule back to the snapshot's normal CSS.
      for (const property of Object.keys(before)) {
        if (after[property] === undefined && snapshotRules[property] !== undefined) {
          after[property] = snapshotRules[property];
        }
      }
      const rules = this.#cssDifference(before, after, new Set([...Object.keys(before), ...Object.keys(after)]));
      return Object.keys(rules).length ? [{ layer: source.id, rules }] : [];
    });
  }
}
