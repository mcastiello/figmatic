import {
  ColorValue,
  isExportableNode,
  NodesCollection,
  NodeType,
  PaintType,
  type FigmaFile,
  type FigmaNode,
  type Paint,
  type SolidPaint,
  type VariableAlias,
  type StyledNodeData,
  type WithColorValues,
} from "@mcastiello/figmatic";
import { colord, extend } from "colord";
import namedColors from "colord/plugins/names";
import type { SvgPaintProperty, SvgPaintAttribute, StyleTokenReferences, TemplateElement } from "../types";
import { kebabCase } from "../utils/export-names";
import { parseExportedSvg } from "../utils/exported-svg";
import { NodeParser } from "../nodes/node-parser";
import { styleTokenReference } from "../utils/style-tokens";
import { hasMaterializedPaintOpacity } from "../utils/styles";
import { tokenReference } from "../utils/token-names";

extend([namedColors]);

type GraphicCandidate = { node: FigmaNode; scope?: string };
type NeedsLiveMarkup = (node: FigmaNode) => boolean;
type PaintPlacement = { sourceId: string; base: string; properties: SvgPaintProperty[]; key: string };
type PaintContext = {
  rootId: string;
  scope?: string;
  styleTokens: StyleTokenReferences;
  placements: Map<TemplateElement, PaintPlacement>;
};

const paintedShapes = new Set([
  "path",
  "rect",
  "circle",
  "ellipse",
  "polygon",
  "polyline",
  "line",
  "text",
  "tspan",
  "use",
]);
const definitions = new Set(["defs", "symbol", "mask", "clipPath", "pattern", "marker", "filter"]);

/** Prepares Figma's explicitly exported SVGs for inline component templates. */
export class GraphicExportParser {
  /**
   * Collects visible component variants and interior layers with authored export settings.
   * @param {WithColorValues<FigmaFile>} file The selected Figma document.
   * @param {NeedsLiveMarkup} needsLiveMarkup Checks whether a graphic would flatten text or interactive content.
   * @returns {GraphicCandidate[]} The graphics to download, in component and layer order.
   */
  static candidates(
    file: WithColorValues<FigmaFile>,
    needsLiveMarkup: NeedsLiveMarkup = () => false,
  ): GraphicCandidate[] {
    const graphics = new Map<string, GraphicCandidate>();
    for (const component of NodesCollection.getByType(NodeType.Component)) {
      if (!file.components?.[component.id] || !NodeParser.isRenderable(component)) continue;
      const parent = component.parent;
      const hasSettings =
        this.hasExportSettings(component) || (parent?.type === NodeType.ComponentSet && this.hasExportSettings(parent));
      if (hasSettings && !needsLiveMarkup(component)) {
        graphics.set(component.id, { node: component });
        continue;
      }

      const names = new Set<string>();
      for (const child of component.children) this.collectCandidates(child, graphics, names, needsLiveMarkup);
    }
    return [...graphics.values()];
  }

  /**
   * Checks whether Figma has an explicit Export setting for a layer.
   * @param {FigmaNode} node - The layer to inspect.
   * @returns {boolean} Whether the layer has authored settings.
   */
  private static hasExportSettings(node: FigmaNode): boolean {
    return isExportableNode(node.definition) && Boolean(node.definition.exportSettings?.length);
  }

  /**
   * Searches for outermost explicit graphics while preserving component instance boundaries.
   * @param {FigmaNode} node - The current layer.
   * @param {Map<string, GraphicCandidate>} graphics - Graphics collected across selected components.
   * @param {Set<string>} names Graphic scopes reserved within the current component.
   * @param {NeedsLiveMarkup} needsLiveMarkup Checks whether a graphic would flatten text or interactive content.
   * @returns {void}
   */
  private static collectCandidates(
    node: FigmaNode,
    graphics: Map<string, GraphicCandidate>,
    names: Set<string>,
    needsLiveMarkup: NeedsLiveMarkup,
  ): void {
    if (node.type === NodeType.Instance || !NodeParser.isRenderable(node)) return;
    if (!this.hasExportSettings(node) || needsLiveMarkup(node)) {
      for (const child of node.children) this.collectCandidates(child, graphics, names, needsLiveMarkup);
      return;
    }
    const base = kebabCase(node.name ?? "") || "graphic";
    let scope = base;
    for (let suffix = 2; names.has(scope); suffix++) scope = `${base}-${suffix}`;
    names.add(scope);
    if (!graphics.has(node.id)) graphics.set(node.id, { node, scope });
  }

  /**
   * Sanitizes and binds the downloaded SVG so its paints can use tokens and reactive attributes.
   * @param {string} source - The SVG returned by Figma's graphic export.
   * @param {FigmaNode} node - The exported component or inner graphic.
   * @param {StyleTokenReferences} styleTokens - Shared style references for the export.
   * @param {string | undefined} scope - The attribute prefix used for a nested graphic.
   * @returns {TemplateElement | undefined} The prepared SVG, when the markup can be rendered.
   */
  static prepare(
    source: string,
    node: FigmaNode,
    styleTokens: StyleTokenReferences,
    scope?: string,
  ): TemplateElement | undefined {
    const svg = parseExportedSvg(source);
    if (!svg) return;

    svg.key = `exported-svg-${node.id}`;
    svg.attributes["data-figma-export-svg"] = "";
    svg.attributes["aria-hidden"] = "true";
    svg.attributes.focusable = "false";
    Object.assign(svg.styles, { display: "block", width: "100%", height: "100%" });

    const placements = new Map<TemplateElement, PaintPlacement>();
    this.collectPaintPlacements(svg, node, { rootId: node.id, scope, styleTokens, placements });
    this.applyPaintBindings(placements);
    return svg;
  }

  /**
   * Finds SVG paints that can be adjusted without modifying definition elements or local references.
   * @param {TemplateElement} element - The current sanitized SVG element.
   * @param {FigmaNode} owner - The nearest source layer associated with this subtree.
   * @param {PaintContext} context - The graphic's bound paint and naming context.
   * @param {boolean} hasInheritedFill - Whether an ancestor already sets the current fill.
   * @param {boolean} insideDefinition - Whether the current subtree belongs to an SVG definition.
   * @returns {void}
   */
  private static collectPaintPlacements(
    element: TemplateElement,
    owner: FigmaNode,
    context: PaintContext,
    hasInheritedFill = false,
    insideDefinition = false,
  ): void {
    const attrs = element.attributes;
    const sourceId = attrs["data-node-id"];
    const sourceNode = (sourceId && NodesCollection.get(sourceId)) || owner;
    delete attrs["data-node-id"];
    const isDefinition = insideDefinition || definitions.has(element.tag);
    if (!isDefinition) {
      if (paintedShapes.has(element.tag) && element.tag !== "line" && !hasInheritedFill && attrs.fill === undefined) {
        attrs.fill = "#000000";
      }
      this.recordPaintPlacement(element, sourceNode, context);
    }
    for (const child of element.children) {
      this.collectPaintPlacements(
        child,
        sourceNode,
        context,
        hasInheritedFill || attrs.fill !== undefined,
        isDefinition,
      );
    }
  }

  /**
   * Resolves the painted element's token references and records its binding identity.
   * @param {TemplateElement} element - The paint-bearing SVG element.
   * @param {FigmaNode} sourceNode - The Figma layer that supplies bindings.
   * @param {PaintContext} context - Naming scope, token references, and collected placements.
   * @returns {void}
   */
  private static recordPaintPlacement(element: TemplateElement, sourceNode: FigmaNode, context: PaintContext): void {
    const { attributes } = element;
    const { rootId, scope, styleTokens, placements } = context;
    const properties: SvgPaintProperty[] = [];
    for (const property of ["fill", "stroke"] as const) {
      const value = attributes[property];
      if (!value || value.toLowerCase() === "none") continue;
      this.applyPaintReference(sourceNode, property, attributes, styleTokens);
      properties.push(property);
    }
    if (!properties.length) return;

    const name = kebabCase(sourceNode.name ?? "") || "layer";
    const base = scope ? (sourceNode.id === rootId ? scope : `${scope}--${name}`) : name;
    const key = JSON.stringify([sourceNode.id, ...properties.map((property) => [property, attributes[property]])]);
    placements.set(element, { sourceId: sourceNode.id, base, properties, key });
  }

  /**
   * Uses a variable or saved style when a unique visible Figma paint matches the SVG color.
   * @param {FigmaNode} node - The Figma source layer.
   * @param {SvgPaintProperty} property - The SVG paint role.
   * @param {TemplateElement["attributes"]} attributes - The sanitized SVG presentation attributes.
   * @param {StyleTokenReferences} styleTokens - Shared styles for the export.
   * @returns {void}
   */
  private static applyPaintReference(
    node: FigmaNode,
    property: SvgPaintProperty,
    attributes: TemplateElement["attributes"],
    styleTokens: StyleTokenReferences,
  ): void {
    const value = attributes[property];
    const { fills, strokes, styles, boundVariables } = node.definition as WithColorValues<StyledNodeData>;
    const paints = (property === "fill" ? fills : strokes) as WithColorValues<Paint[]> | undefined;
    const bindings =
      property === "fill" ? (boundVariables?.fills ?? boundVariables?.textRangeFills) : boundVariables?.strokes;
    const color = this.svgSolidColor(value)?.hex;
    if (!color) return;
    const matches = paints?.flatMap((paint, index) =>
      paint.type === PaintType.Solid && paint.visible !== false && paint.opacity !== 0 && paint.color.hex === color
        ? [{ paint, index }]
        : [],
    );
    if (matches?.length !== 1) return;
    const [{ paint, index }] = matches;
    const alias = paint.boundVariables?.color ?? bindings?.[index];
    if (alias) {
      this.applyVariablePaint(property, attributes, paint, alias);
      return;
    }
    const style = property === "fill" ? (styles?.fill ?? styles?.fills) : (styles?.stroke ?? styles?.strokes);
    attributes[property] = styleTokenReference(styleTokens, style, "color", value);
  }

  /**
   * References a token and moves duplicated SVG opacity into its fallback.
   * @param {SvgPaintProperty} property The SVG fill or stroke being themed.
   * @param {TemplateElement["attributes"]} attributes The exported presentation attributes.
   * @param {WithColorValues<SolidPaint>} paint The matching Figma solid paint.
   * @param {VariableAlias} alias The Figma variable binding.
   * @returns {void}
   */
  private static applyVariablePaint(
    property: SvgPaintProperty,
    attributes: TemplateElement["attributes"],
    paint: WithColorValues<SolidPaint>,
    alias: VariableAlias,
  ): void {
    const opacityProperty = property + "-opacity";
    const opacityValue = attributes[opacityProperty];
    const opacity = opacityValue?.endsWith("%") ? Number(opacityValue.slice(0, -1)) / 100 : Number(opacityValue);
    const paintOpacity = paint.opacity ?? 1;
    const isMaterialized = Math.abs(opacity - paintOpacity) < 0.000001 && hasMaterializedPaintOpacity(paint, alias);
    const fallback = isMaterialized ? paint.color.withAlpha(opacity).toString() : attributes[property];
    const reference = tokenReference(alias.id, fallback);
    if (reference === undefined) return;

    attributes[property] = reference;
    if (isMaterialized) delete attributes[opacityProperty];
  }

  /**
   * Normalizes an opaque SVG color for comparison with Figma paints.
   * @param {string} value The sanitized SVG fill or stroke.
   * @returns {ColorValue | undefined} An opaque color when the paint can be matched safely.
   */
  private static svgSolidColor(value: string): ColorValue | undefined {
    // Colord's names plugin reads from an ordinary object.
    if (Object.hasOwn(Object.prototype, value.toLowerCase())) return;
    const color = colord(value);
    // Leave alpha embedded in a color intact. Separate fill or stroke opacity stays on the SVG.
    if (!color.isValid() || color.alpha() !== 1) return;
    const { r, g, b } = color.toRgb();
    return new ColorValue({ r: r / 255, g: g / 255, b: b / 255 });
  }

  /**
   * Assigns stable, distinct attribute names to paints within one SVG.
   * @param {ReadonlyMap<TemplateElement, PaintPlacement>} placements - Collected SVG placements.
   * @returns {void}
   */
  private static applyPaintBindings(placements: ReadonlyMap<TemplateElement, PaintPlacement>): void {
    const reserved = new Set(Array.from(placements.values(), ({ base }) => base));
    const names = new Map<string, string>();
    const used = new Set<string>();
    for (const [element, { sourceId, base, properties, key }] of placements) {
      let name = names.get(key);
      if (!name) {
        name = base;
        if (used.has(base)) {
          for (let suffix = 2; reserved.has(name); suffix++) name = `${base}-${suffix}`;
          reserved.add(name);
        }
        names.set(key, name);
        used.add(name);
      }
      const layer = `svg:${name}`;
      element.attributes["data-figma-layer"] = layer;
      element.svgPaintAttributes = properties.map((property) => ({
        layer,
        sourceId,
        attribute: `data-figma-svg-${name}-${property}`,
        property,
      }));
    }
  }

  /**
   * Lists the fill bindings available to instance overrides.
   * @param {TemplateElement} element - The prepared SVG subtree.
   * @returns {SvgPaintAttribute[]} The fill bindings in document order.
   */
  static fillBindings(element: TemplateElement): SvgPaintAttribute[] {
    const bindings: SvgPaintAttribute[] = [];
    this.collectFillBindings(element, bindings);
    return bindings;
  }

  /**
   * Accumulates fill bindings without copying the list at each subtree.
   * @param {TemplateElement} element - The current SVG element.
   * @param {SvgPaintAttribute[]} bindings - The bindings collected in document order.
   * @returns {void}
   */
  private static collectFillBindings(element: TemplateElement, bindings: SvgPaintAttribute[]): void {
    for (const binding of element.svgPaintAttributes ?? []) {
      if (binding.property === "fill") bindings.push(binding);
    }
    for (const child of element.children) this.collectFillBindings(child, bindings);
  }
}
