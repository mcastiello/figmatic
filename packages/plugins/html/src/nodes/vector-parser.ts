import {
  NodeType,
  PaintType,
  type NodesMap,
  type Paint,
  type ParsedComponent,
  type Path,
  type VariableAlias,
  type WithColorValues,
} from "@mcastiello/figmatic";
import { getNodeRules, solidPaintColor } from "../utils";
import { NodeParser } from "./node-parser";
import type { TemplateElement } from "./template";

type Shape =
  | NodeType.BooleanOperation
  | NodeType.Ellipse
  | NodeType.Line
  | NodeType.Rectangle
  | NodeType.RegularPolygon
  | NodeType.Star
  | NodeType.Vector;

type Paints = WithColorValues<Paint[]>;
type PaintBinding = { paint: Paints[number]; alias?: VariableAlias };

function visiblePaints(paints?: Paints, aliases?: VariableAlias[]): PaintBinding[] {
  return (
    paints?.flatMap((paint, index) =>
      paint.visible !== false && paint.opacity !== 0 ? [{ paint, alias: aliases?.[index] }] : [],
    ) ?? []
  );
}

function svgPaths(
  kind: "fill" | "stroke",
  geometry: readonly Path[],
  paintFor: (path: Path) => PaintBinding[],
): TemplateElement[] | undefined {
  const paths: TemplateElement[] = [];
  for (const [pathIndex, path] of geometry.entries()) {
    for (const [paintIndex, { paint, alias }] of paintFor(path).entries()) {
      if (paint.type !== PaintType.Solid || !paint.color) return;
      const rule = path.windingRule === "EVENODD" ? "evenodd" : "nonzero";
      paths.push({
        key: `${kind}-${pathIndex}-${paintIndex}`,
        tag: "path",
        attributes: { d: path.path },
        styles: { fill: solidPaintColor(paint, alias), "fill-rule": rule },
        content: "",
        children: [],
      });
    }
  }
  return paths;
}

function svgElement(definition: NodesMap[Shape]["definition"]): TemplateElement | undefined {
  const {
    absoluteBoundingBox,
    boundVariables,
    fillGeometry = [],
    fillOverrideTable,
    fillOverrideTableMap,
    fills,
    size,
    strokeGeometry = [],
    strokes,
  } = definition;
  const fillPaints = visiblePaints(fills, boundVariables?.fills);
  const strokePaints = visiblePaints(strokes, boundVariables?.strokes);
  if ((!fillGeometry.length && fillPaints.length) || (!strokeGeometry.length && strokePaints.length)) return;

  const fill = svgPaths("fill", fillGeometry, ({ overrideID }) => {
    const override =
      overrideID === undefined ? undefined : (fillOverrideTable?.[overrideID] ?? fillOverrideTableMap?.[overrideID]);
    return override?.fills ? visiblePaints(override.fills) : fillPaints;
  });
  const stroke = svgPaths("stroke", strokeGeometry, () => strokePaints);
  if (!fill || !stroke || (!fill.length && !stroke.length)) return;

  const width = Math.max(1, size?.x ?? absoluteBoundingBox?.width ?? 0);
  const height = Math.max(1, size?.y ?? absoluteBoundingBox?.height ?? 0);
  return {
    key: "svg",
    tag: "svg",
    attributes: { "aria-hidden": "true", focusable: "false", viewBox: `0 0 ${width} ${height}` },
    styles: {
      display: "block",
      position: "absolute",
      inset: "0",
      overflow: "visible",
      width: boundVariables?.size?.x ? "100%" : `${width}px`,
      height: boundVariables?.size?.y ? "100%" : `${height}px`,
    },
    content: "",
    children: [...fill, ...stroke],
  };
}

export class VectorParser<Type extends Shape> extends NodeParser<Type> {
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
    const svg = svgElement(node.definition);
    if (svg) {
      component.styles.rules = getNodeRules(node, true);
      component.code = { vector: [JSON.stringify(svg)] };
    }
    return component;
  }
}
