import {
  NodeType,
  PaintType,
  type FigmaNode,
  type NodesMap,
  type Paint,
  type ParsedComponent,
  type Path,
  type StyledNodeData,
  type VariableAlias,
  type WithColorValues,
  FigmaticSeverity,
} from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import type { StyleTokenReferences, TemplateElement } from "../types";
import { getNodeRules, getSolidPaintColor, rem, solidPaintColor } from "../utils";
import { readHtmlCode, writeHtmlCode } from "../utils/html-code";
import { styleTokenReference } from "../utils/style-tokens";
import { NodeParser } from "./node-parser";

type Shape =
  | NodeType.BooleanOperation
  | NodeType.Ellipse
  | NodeType.Line
  | NodeType.Rectangle
  | NodeType.RegularPolygon
  | NodeType.Star
  | NodeType.Vector;

type Paints = WithColorValues<Paint[]>;
type PaintBinding = { paint: Paints[number]; alias?: VariableAlias; styleId?: string };

type VectorOptions = { instancePaint?: boolean; instanceStyle?: boolean; styleTokens?: StyleTokenReferences };

/** Converts Figma fill and stroke geometry into SVG paths. */
export class VectorParser<Type extends Shape> extends NodeParser<Type> {
  /**
   * Collects paints that contribute to the graphic.
   * @param {Paints | undefined} paints - Paints authored on the layer.
   * @param {VariableAlias[] | undefined} aliases - Fill or stroke variable bindings.
   * @param {string | undefined} styleId - The saved paint style ID.
   * @returns {PaintBinding[]} The visible paints and their variable references.
   */
  private visiblePaints(paints?: Paints, aliases?: VariableAlias[], styleId?: string): PaintBinding[] {
    return (
      paints?.flatMap((paint, index) =>
        paint.visible !== false && paint.opacity !== 0 ? [{ paint, alias: aliases?.[index], styleId }] : [],
      ) ?? []
    );
  }

  /**
   * Renders paths with solid paint and preserves their source paint bindings.
   * @param {"fill" | "stroke"} kind - The paint geometry family.
   * @param {readonly Path[]} geometry - Paths in the layer's local coordinate space.
   * @param {(path: Path) => PaintBinding[]} paintFor - Resolves paints for a path.
   * @returns {TemplateElement[] | undefined} The paths, or undefined for unsupported paints.
   */
  private svgPaths(
    kind: "fill" | "stroke",
    geometry: readonly Path[],
    paintFor: (path: Path) => PaintBinding[],
  ): TemplateElement[] | undefined {
    const paths: TemplateElement[] = [];
    for (const [pathIndex, path] of geometry.entries()) {
      for (const [paintIndex, { paint, alias, styleId }] of paintFor(path).entries()) {
        if (paint.type !== PaintType.Solid || !paint.color) return;
        const rule = path.windingRule === "EVENODD" ? "evenodd" : "nonzero";
        paths.push({
          key: `${kind}-${pathIndex}-${paintIndex}`,
          tag: "path",
          attributes: { d: path.path },
          styles: { fill: solidPaintColor(paint, alias), "fill-rule": rule },
          paintStyleId: styleId,
          content: "",
          children: [],
        });
      }
    }
    return paths;
  }

  /**
   * Builds a scalable SVG when the authored geometry can represent all visible paints.
   * @param {NodesMap[Shape]["definition"]} definition - The vector layer.
   * @returns {TemplateElement | undefined} The SVG with its generated path children.
   */
  private svgElement(definition: NodesMap[Shape]["definition"]): TemplateElement | undefined {
    const {
      absoluteBoundingBox,
      boundVariables,
      fillGeometry = [],
      fillOverrideTable,
      fillOverrideTableMap,
      fills,
      preserveRatio,
      size,
      strokeGeometry = [],
      strokes,
    } = definition;
    const styleIds = "styles" in definition ? definition.styles : undefined;
    const fillPaints = this.visiblePaints(fills, boundVariables?.fills, styleIds?.fill ?? styleIds?.fills);
    const strokePaints = this.visiblePaints(strokes, boundVariables?.strokes, styleIds?.stroke ?? styleIds?.strokes);
    if ((!fillGeometry.length && fillPaints.length) || (!strokeGeometry.length && strokePaints.length)) return;

    const fill = this.svgPaths("fill", fillGeometry, ({ overrideID }) => {
      const override =
        overrideID === undefined ? undefined : (fillOverrideTable?.[overrideID] ?? fillOverrideTableMap?.[overrideID]);
      return override?.fills ? this.visiblePaints(override.fills) : fillPaints;
    });
    const stroke = this.svgPaths("stroke", strokeGeometry, () => strokePaints);
    if (!fill || !stroke || (!fill.length && !stroke.length)) return;

    const width = Math.max(1, size?.x ?? absoluteBoundingBox?.width ?? 0);
    const height = Math.max(1, size?.y ?? absoluteBoundingBox?.height ?? 0);
    return {
      key: "svg",
      tag: "svg",
      attributes: {
        "aria-hidden": "true",
        focusable: "false",
        viewBox: `0 0 ${width} ${height}`,
        ...(preserveRatio ? {} : { preserveAspectRatio: "none" }),
      },
      styles: {
        display: "block",
        position: "absolute",
        inset: "0",
        overflow: "visible",
        width: size || absoluteBoundingBox || boundVariables?.size?.x ? "100%" : rem(width),
        height: size || absoluteBoundingBox || boundVariables?.size?.y ? "100%" : rem(height),
      },
      content: "",
      children: [...fill, ...stroke],
    };
  }

  /**
   * Adds SVG geometry metadata for supported shapes and retains ordinary CSS fallbacks.
   * @param {Node} node - The Figma vector layer.
   * @returns {Promise<ParsedComponent>} The layer's styles, markup, and SVG metadata.
   */
  override async parse<Node extends NodesMap[Type]>(node: Node): Promise<ParsedComponent> {
    const component = await super.parse(node);
    const bindings = node.definition.boundVariables;
    if (
      bindings?.individualStrokeWeights ||
      (node.type === NodeType.Rectangle &&
        (bindings?.topLeftRadius ||
          bindings?.topRightRadius ||
          bindings?.bottomRightRadius ||
          bindings?.bottomLeftRadius ||
          bindings?.rectangleCornerRadii))
    )
      return component;
    const svg = this.svgElement(node.definition);
    if (svg) {
      component.styles.rules = getNodeRules(node, true);
      writeHtmlCode(component, HtmlCode.Vector, svg);
    }
    this.log(`Vector Node ${node.name} parsed`, FigmaticSeverity.Debug, component);
    return component;
  }

  /**
   * Reads the geometry metadata generated by the vector parser.
   * @param {ParsedComponent | undefined} parsed - A parsed layer definition.
   * @returns {TemplateElement | undefined} A copy of the parsed vector geometry.
   */
  static getGeometry(parsed: ParsedComponent | undefined): TemplateElement | undefined {
    return readHtmlCode<TemplateElement>(parsed, HtmlCode.Vector);
  }

  /**
   * Resolves a solid vector paint for an instance override.
   * @param {TemplateElement | undefined} path - The parsed path, when geometry is available.
   * @param {FigmaNode} node - The layer that supplies fallback paint and bindings.
   * @param {"fill" | "stroke"} role - The SVG paint role.
   * @param {StyleTokenReferences} styleTokens - Shared style references for this export.
   * @returns {string | undefined} A paint value, or undefined for unsupported paint stacks.
   */
  static overridePaint(
    path: TemplateElement | undefined,
    node: FigmaNode,
    role: "fill" | "stroke",
    styleTokens: StyleTokenReferences,
  ): string | undefined {
    const value = path?.styles.fill;
    const { fills, strokes, styles, boundVariables } = node.definition as WithColorValues<StyledNodeData>;
    const paints = role === "fill" ? fills : strokes;
    const style = role === "fill" ? (styles?.fill ?? styles?.fills) : (styles?.stroke ?? styles?.strokes);
    if (value) return styleTokenReference(styleTokens, path?.paintStyleId ?? style, "color", value);

    const visible = paints?.filter((paint) => paint.visible !== false && paint.opacity !== 0) ?? [];
    if (!visible.length) return "none";
    if (visible.length !== 1) return;
    const aliases =
      role === "fill" ? (boundVariables?.fills ?? boundVariables?.textRangeFills) : boundVariables?.strokes;
    const color = getSolidPaintColor(paints, aliases);
    if (color) return styleTokenReference(styleTokens, style, "color", color);
  }

  /**
   * Mounts the vector geometry and resolves the paint references used in this variant.
   * @param {TemplateElement} layer - The template layer that owns the vector.
   * @param {ParsedComponent | undefined} parsed - The parsed vector definition.
   * @param {VectorOptions} options - The available paint, style, and override metadata.
   * @returns {TemplateElement | undefined} The vector layer when it has supported geometry.
   */
  static renderVector(
    layer: TemplateElement,
    parsed: ParsedComponent | undefined,
    { instancePaint, instanceStyle, styleTokens }: VectorOptions,
  ): TemplateElement | undefined {
    const svg = this.getGeometry(parsed);
    if (!svg) return;

    for (const path of svg.children) {
      if (instancePaint && path.key.startsWith("fill-")) path.attributes["data-figma-fill"] = "";
      if (instanceStyle) path.attributes["data-figma-style-part"] = path.key;
      const color = path.styles.fill;
      if (styleTokens?.size && path.paintStyleId && color) {
        path.styles.fill = styleTokenReference(styleTokens, path.paintStyleId, "color", color);
      }
    }
    return { ...layer, content: "", children: [svg] };
  }
}
