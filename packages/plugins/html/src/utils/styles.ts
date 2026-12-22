import {
  AxisAlign,
  AxisSizing,
  ColorValue,
  EffectType,
  type FigmaNode,
  type FrameNodeData,
  type GradientPaint,
  type ImagePaint,
  LayoutAlign,
  LayoutMode,
  LayoutPositioning,
  LayoutSizing,
  LayoutWrap,
  NodesCollection,
  type NodeData,
  type NodesMap,
  NodeStyles,
  NodeStylesCollection,
  NodeType,
  OverflowDirection,
  type Paint,
  PaintType,
  type SolidPaint,
  StrokeAlign,
  type StyledNodeData,
  type StyleRecord,
  StyleType,
  TokenStyleTypes,
  TokensCollection,
  type TypeStyle,
  type VectorNodeData,
  type VariableAlias,
  type WithColorValues,
} from "@mcastiello/figmatic";
import type { CssRules } from "../types";
import { className } from "./text";
import { imageFillReference } from "./image-fills";
import { tokenReference, visibilityTokenReference } from "./token-names";

/**
 * Resolves the saved style records referenced by a layer.
 * @template {Partial<StyledNodeData>} Node
 * @param {Node | undefined} node A Figma layer definition with possible style references.
 * @returns {StyleRecord[]} The saved style records found in the document.
 */
export const getNodeStyles = <Node extends Partial<StyledNodeData>>(node?: Node): StyleRecord[] =>
  (node?.styles
    ? Object.keys(node.styles).filter((key): key is TokenStyleTypes =>
        Object.values<string>(TokenStyleTypes).includes(key),
      )
    : []
  )
    .map((key) => (node?.styles?.[key] ? NodeStylesCollection.get(node?.styles?.[key]) : undefined))
    .filter((value): value is StyleRecord => !!value);

/**
 * Resolves the saved typography definition referenced by a text layer.
 * @template {Partial<StyledNodeData>} Node
 * @param {Node | undefined} node A Figma layer definition with possible style references.
 * @returns {WithColorValues<TypeStyle> | undefined} The resolved typography values, if available.
 */
export const getNodeTextStyles = <Node extends Partial<StyledNodeData>>(
  node?: Node,
): WithColorValues<TypeStyle> | undefined =>
  (node?.styles
    ? Object.keys(node.styles).filter((key): key is TokenStyleTypes =>
        Object.values<string>(TokenStyleTypes).includes(key),
      )
    : []
  )
    .map((key) => (node?.styles?.[key] ? NodeStylesCollection.get(node?.styles?.[key]) : undefined))
    .filter((value): value is StyleRecord => value?.styleType === StyleType.Text)
    .map(({ id }) => NodeStyles.get(id) as WithColorValues<TypeStyle> | undefined)
    .pop();

/**
 * Builds a CSS class name from a layer name or its position among layers of the same type.
 * @template {keyof NodesMap} Type
 * @template {NodesMap[Type]} Node
 * @param {Node} node The Figma layer.
 * @returns {string} The generated class name.
 */
export const getClassName = <Type extends keyof NodesMap, Node extends NodesMap[Type]>(node: Node) =>
  node.name
    ? className(node.name)
    : `${node.type?.toLowerCase()}-${NodesCollection.getByType(node.type).indexOf(node)}`;

/**
 * Converts a Figma pixel measurement using a 16-pixel root font size.
 * @param {number} value The measurement in Figma pixels.
 * @returns {string} The formatted CSS length in rem.
 */
export const rem = (value: number): string => `${Number((value / 16).toFixed(8))}rem`;

/**
 * Converts a length to rem while retaining its bound variable when available.
 * @param {number} value The authored length in Figma pixels.
 * @param {VariableAlias | undefined} variable The layer's optional length binding.
 * @param {number} scale The multiplier applied to the authored length.
 * @returns {string} A rem length or a CSS calculation using the variable.
 */
export function lengthValue(value: number, variable?: VariableAlias, scale = 1): string {
  const token = tokenReference(variable?.id, String(value));
  return token ? `calc(${token} * ${rem(scale)})` : rem(value * scale);
}

/**
 * Formats a ratio as a CSS percentage.
 * @param {number} value The unitless ratio.
 * @returns {string} The percentage rounded to at most five decimal places.
 */
const percent = (value: number): string => `${Number((value * 100).toFixed(5))}%`;

type LayerStyle = Partial<
  WithColorValues<
    FrameNodeData & Pick<VectorNodeData, "layoutGrow" | "individualStrokeWeights"> & Pick<NodeData, "boundVariables">
  >
>;

const axisAlignment: Partial<Record<AxisAlign | "SPACE_AROUND" | "SPACE_EVENLY", string>> = {
  [AxisAlign.Min]: "flex-start",
  [AxisAlign.Center]: "center",
  [AxisAlign.Max]: "flex-end",
  [AxisAlign.SpaceBetween]: "space-between",
  SPACE_AROUND: "space-around",
  SPACE_EVENLY: "space-evenly",
  [AxisAlign.Baseline]: "baseline",
};

const itemAlignment: Partial<Record<LayoutAlign, string>> = {
  [LayoutAlign.Min]: "flex-start",
  [LayoutAlign.Center]: "center",
  [LayoutAlign.Max]: "flex-end",
};

/**
 * Reads the common paint and layout properties of a Figma layer.
 * @param {FigmaNode} node The layer whose properties are requested.
 * @returns {LayerStyle} The available style and layout data.
 */
function layerStyle(node: FigmaNode): LayerStyle {
  return node.definition as LayerStyle;
}

/**
 * Resolves the topmost visible solid paint in a Figma paint stack.
 * @param {WithColorValues<Paint[]> | undefined} paints The layer's paint stack in Figma order.
 * @param {VariableAlias[] | undefined} aliases The matching per-paint variable bindings.
 * @returns {string | undefined} The CSS color for the topmost visible solid paint.
 */
export function getSolidPaintColor(paints?: WithColorValues<Paint[]>, aliases?: VariableAlias[]): string | undefined {
  const index = paints?.findLastIndex((entry) => entry.type === PaintType.Solid && entry.visible !== false) ?? -1;
  const paint = paints?.[index];
  return paint?.type === PaintType.Solid ? solidPaintColor(paint, aliases?.[index]) : undefined;
}

/**
 * Formats a color or its variable with the authored opacity.
 * @param {ColorValue} color The parsed Figma color.
 * @param {VariableAlias | undefined} alias The optional color variable binding.
 * @param {number} opacity The paint or effect opacity multiplier.
 * @returns {string} The CSS color or variable expression.
 */
function colorValue(color: ColorValue, alias?: VariableAlias, opacity = 1): string {
  const token = tokenReference(alias?.id, color.toString());
  if (!token) return color.withAlpha(color.alpha * opacity).toString();
  return opacity === 1 ? token : `color-mix(in srgb, ${token} ${percent(opacity)}, transparent)`;
}

const paintTokenColors = new Map<string, ColorValue[]>();
let paintTokenRevision = -1;

/**
 * Reads the resolved colors of a paint's bound variable across Figma modes.
 * @param {string} id Figma variable ID or published key.
 * @returns {ColorValue[]} Resolved colors in the current export.
 */
function tokenColors(id: string): ColorValue[] {
  if (paintTokenRevision !== TokensCollection.revision) {
    paintTokenColors.clear();
    paintTokenRevision = TokensCollection.revision;
  }
  let colors = paintTokenColors.get(id);
  if (!colors) {
    colors = Object.values(TokensCollection.resolveTokenVariable(id)).filter(
      (value): value is ColorValue => value instanceof ColorValue,
    );
    paintTokenColors.set(id, colors);
  }
  return colors;
}

/**
 * Detects when Figma has written the variable's alpha into the separate paint opacity.
 * @param {WithColorValues<SolidPaint>} paint The Figma solid paint.
 * @param {VariableAlias | undefined} binding Bound paint color when available.
 * @returns {boolean} Whether a resolved token color matches the exported channels and opacity.
 */
export function hasMaterializedPaintOpacity(
  paint: WithColorValues<SolidPaint>,
  binding: VariableAlias | undefined,
): boolean {
  const { color, opacity = 1 } = paint;
  return (
    binding !== undefined &&
    opacity >= 0 &&
    opacity < 1 &&
    color.alpha === 1 &&
    tokenColors(binding.id).some((value) => value.hex === color.hex && Math.abs(value.alpha - opacity) < 0.000001)
  );
}

/**
 * Resolves a solid paint's CSS color using its own variable binding or the layer's binding.
 * @param {WithColorValues<SolidPaint>} paint The Figma solid paint.
 * @param {VariableAlias | undefined} alias The optional layer-level color binding.
 * @returns {string} The color value with paint opacity applied.
 */
export function solidPaintColor(paint: WithColorValues<SolidPaint>, alias?: VariableAlias): string {
  const binding = paint.boundVariables?.color ?? alias;
  const { color, opacity = 1 } = paint;
  if (hasMaterializedPaintOpacity(paint, binding)) return colorValue(color.withAlpha(opacity), binding);
  return colorValue(color, binding, opacity);
}

/**
 * Formats the gradient stop colors and positions for a CSS gradient.
 * @param {WithColorValues<GradientPaint>} paint The Figma gradient paint.
 * @param {number} offset The offset applied to the stop positions.
 * @param {number} scale The scale applied to the stop positions.
 * @returns {string} The comma-separated CSS gradient stops.
 */
function gradientStops(paint: WithColorValues<GradientPaint>, offset = 0, scale = 1): string {
  return paint.gradientStops
    .map(({ color, position, boundVariables }) => {
      const value = colorValue(color, boundVariables?.color, paint.opacity);
      return `${value} ${percent(offset + position * scale)}`;
    })
    .join(", ");
}

/**
 * Converts Figma's linear gradient handles to a CSS angle and stop positions.
 * @param {WithColorValues<GradientPaint>} paint The authored linear gradient.
 * @param {number} width The layer's width in Figma pixels.
 * @param {number} height The layer's height in Figma pixels.
 * @returns {string | undefined} The CSS linear gradient when the handles and stops are usable.
 */
function linearGradient(paint: WithColorValues<GradientPaint>, width: number, height: number): string | undefined {
  const [start, end] = paint.gradientHandlePositions;
  if (!start || !end || paint.gradientStops.length < 2) return;

  const dx = (end.x - start.x) * width;
  const dy = (end.y - start.y) * height;
  const length = Math.hypot(dx, dy);
  if (!length) return;

  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const gradientWidth = (Math.abs(dx) * width + Math.abs(dy) * height) / length;
  const startX = (start.x - (dx >= 0 ? 0 : 1)) * width;
  const startY = (start.y - (dy >= 0 ? 0 : 1)) * height;
  const offset = (startX * dx + startY * dy) / length;
  const stops = gradientStops(paint, offset / gradientWidth, length / gradientWidth);

  return `linear-gradient(${Number(angle.toFixed(5))}deg, ${stops})`;
}

/**
 * Converts Figma's radial gradient handles to a CSS ellipse and stop positions.
 * @param {WithColorValues<GradientPaint>} paint The authored radial gradient.
 * @param {number} width The layer's width in Figma pixels.
 * @param {number} height The layer's height in Figma pixels.
 * @returns {string | undefined} The CSS radial gradient when the handles and stops are usable.
 */
function radialGradient(paint: WithColorValues<GradientPaint>, width: number, height: number): string | undefined {
  const [center, end, side] = paint.gradientHandlePositions;
  if (!center || !end || !side || paint.gradientStops.length < 2) return;

  const radiusX = Math.hypot((end.x - center.x) * width, (side.x - center.x) * width);
  const radiusY = Math.hypot((end.y - center.y) * height, (side.y - center.y) * height);
  if (!radiusX || !radiusY) return;

  const origin = `${percent(center.x)} ${percent(center.y)}`;
  return `radial-gradient(ellipse ${rem(radiusX)} ${rem(radiusY)} at ${origin}, ${gradientStops(paint)})`;
}

/**
 * Builds a CSS background layer for the image fill's scale mode.
 * @param {ImagePaint} paint The Figma image paint.
 * @returns {string | undefined} The image reference, size, position, and repeat CSS.
 */
function imageLayer(paint: ImagePaint): string | undefined {
  if (!paint.imageRef || paint.opacity === 0) return;
  const image = imageFillReference(paint.imageRef);
  if (paint.scaleMode === "TILE") return `${image} left top / auto repeat`;
  if (paint.scaleMode === "FIT") return `${image} center / contain no-repeat`;
  if (paint.scaleMode !== "STRETCH") return `${image} center / cover no-repeat`;

  const [xAxis, yAxis] = paint.imageTransform ?? [];
  if (xAxis && yAxis) {
    const [sx, crossX, tx] = xAxis;
    const [crossY, sy, ty] = yAxis;
    if (crossX === 0 && crossY === 0 && sx > 0 && sy > 0) {
      const x = sx === 1 ? "0%" : percent(tx / (1 - sx));
      const y = sy === 1 ? "0%" : percent(ty / (1 - sy));
      return `${image} ${x} ${y} / ${percent(1 / sx)} ${percent(1 / sy)} no-repeat`;
    }
  }
  return `${image} center / 100% 100% no-repeat`;
}

/**
 * Adds text color or the visible background paint stack to the layer's CSS.
 * @param {CssRules} rules The mutable stylesheet declarations.
 * @param {LayerStyle} style The layer's paint, size, and variable bindings.
 * @param {boolean} isText Whether the fill supplies text color.
 * @returns {void}
 */
function addFillRules(rules: CssRules, style: LayerStyle, isText: boolean): void {
  const { absoluteBoundingBox: bounds, size } = style;
  const { fills: paints = [], boundVariables } = style;

  if (isText) {
    const solid = getSolidPaintColor(paints, boundVariables?.fills ?? boundVariables?.textRangeFills);
    if (solid) rules.color = solid;
    return;
  }

  const width = size?.x ?? bounds?.width ?? 0;
  const height = size?.y ?? bounds?.height ?? 0;
  const layers: string[] = [];
  let hasImage = false;

  for (const [index, paint] of paints.entries()) {
    if (paint.visible === false) continue;
    if (paint.type === PaintType.Solid) {
      const color = solidPaintColor(paint, boundVariables?.fills?.[index]);
      if (!rules["background-color"] && !layers.length) {
        rules["background-color"] = color;
      } else {
        layers.push(`linear-gradient(${color}, ${color})`);
      }
    } else if (paint.type === PaintType.Image) {
      const layer = imageLayer(paint);
      if (layer) {
        layers.push(layer);
        hasImage = true;
      }
    } else if (width && height && paint.type === PaintType.GradientLinear) {
      const gradient = linearGradient(paint, width, height);
      if (gradient) layers.push(gradient);
    } else if (width && height && paint.type === PaintType.GradientRadial) {
      const gradient = radialGradient(paint, width, height);
      if (gradient) layers.push(gradient);
    }
  }

  if (!layers.length) return;
  const stack = layers.reverse().join(", ");
  if (hasImage) {
    const underlay = rules["background-color"];
    delete rules["background-color"];
    rules.background = underlay ? `${stack}, ${underlay}` : stack;
  } else {
    rules["background-image"] = stack;
  }
}

/**
 * Exports a layer's fill or stroke paints as CSS background values.
 * @param {FigmaNode} node The source layer.
 * @param {"fills" | "strokes"} property The paint stack to export.
 * @returns {{ rules: CssRules; value: string } | undefined} The declarations and combined value for supported paints.
 */
export function getPaintStyle(
  node: FigmaNode,
  property: "fills" | "strokes",
): { rules: CssRules; value: string } | undefined {
  return getPaintStyleRules(layerStyle(node), property);
}

type PaintStyle = Pick<
  LayerStyle,
  "absoluteBoundingBox" | "size" | "boundVariables" | "fills" | "strokes" | "background"
>;

/**
 * Builds CSS background values from a saved or local paint stack.
 * @param {PaintStyle} style The paint data, dimensions, and variable bindings.
 * @param {"fills" | "strokes"} property The paint stack to export.
 * @returns {{ rules: CssRules; value: string } | undefined} The declarations and combined paint value, if available.
 */
export function getPaintStyleRules(
  style: PaintStyle,
  property: "fills" | "strokes",
): { rules: CssRules; value: string } | undefined {
  const { absoluteBoundingBox, size, boundVariables } = style;
  const fills = property === "fills" ? (style.fills?.length ? style.fills : style.background) : style.strokes;
  if (!fills?.length) return;

  const aliases =
    property === "strokes" ? boundVariables?.strokes : (boundVariables?.fills ?? boundVariables?.textRangeFills);
  const rules: CssRules = {};
  addFillRules(rules, { absoluteBoundingBox, size, fills, boundVariables: { fills: aliases } }, false);
  const { "background-color": color, "background-image": image } = rules;
  const value =
    rules.background ?? (image && color ? `${image}, linear-gradient(${color}, ${color})` : (image ?? color));
  if (value) return { rules, value };
}

/**
 * Checks whether an auto-layout item fills the parent's cross axis.
 * @param {LayerStyle} style The child's authored sizing and alignment.
 * @param {boolean} horizontal Whether the parent lays items out along the horizontal axis.
 * @returns {boolean} Whether the item fills its cross-axis slot.
 */
function crossAxisFills(style: LayerStyle, horizontal: boolean): boolean {
  const size = horizontal ? style.layoutSizingVertical : style.layoutSizingHorizontal;
  return size === LayoutSizing.Fill || (size === undefined && style.layoutAlign === LayoutAlign.Stretch);
}

/**
 * Resolves CSS track alignment for wrapped auto-layout children.
 * @param {FigmaNode} node The parent frame.
 * @param {LayerStyle} style The parent's authored alignment settings.
 * @param {boolean} horizontal Whether the auto-layout direction is horizontal.
 * @returns {string} The CSS align-content value.
 */
function wrappedTrackAlignment(node: FigmaNode, style: LayerStyle, horizontal: boolean): string {
  const { counterAxisAlignContent, counterAxisAlignItems } = style;
  const explicit = counterAxisAlignContent && axisAlignment[counterAxisAlignContent];
  if (explicit) return explicit;

  const items = node.children
    .filter((child) => child.definition.visible !== false)
    .map(layerStyle)
    .filter((child) => child.layoutPositioning !== LayoutPositioning.Absolute);
  if (items.length && items.every((child) => crossAxisFills(child, horizontal))) return "stretch";

  if (counterAxisAlignItems === AxisAlign.Center) return "center";
  return counterAxisAlignItems === AxisAlign.Max ? "flex-end" : "flex-start";
}

/**
 * Adds CSS flex or grid rules for the frame's Figma auto layout.
 * @param {CssRules} rules The mutable stylesheet declarations.
 * @param {FigmaNode} node The auto-layout frame.
 * @param {LayerStyle} style The frame's layout, spacing, and padding settings.
 * @returns {void}
 */
function addLayoutRules(rules: CssRules, node: FigmaNode, style: LayerStyle): void {
  const {
    layoutMode,
    layoutWrap,
    primaryAxisAlignItems,
    counterAxisAlignItems,
    counterAxisAlignContent,
    itemSpacing,
    counterAxisSpacing,
    paddingTop = 0,
    paddingRight = 0,
    paddingBottom = 0,
    paddingLeft = 0,
    boundVariables,
  } = style;

  if (!layoutMode || layoutMode === LayoutMode.None) return;

  if (layoutMode === LayoutMode.Grid) {
    rules.display = "grid";
    for (const [property, sizing] of [
      ["grid-template-columns", style.gridColumnsSizing],
      ["grid-template-rows", style.gridRowsSizing],
    ] as const) {
      if (sizing)
        rules[property] = sizing.replace(/(?<![\w.])(\d+(?:\.\d+)?|\.\d+)px\b/g, (_, value: string) =>
          rem(Number(value)),
        );
    }
    if (style.gridColumnGap) rules["column-gap"] = rem(style.gridColumnGap);
    if (style.gridRowGap) rules["row-gap"] = rem(style.gridRowGap);
  } else {
    const horizontal = layoutMode === LayoutMode.Horizontal;
    rules.display = "flex";
    rules["flex-direction"] = horizontal ? "row" : "column";

    const justify = primaryAxisAlignItems && axisAlignment[primaryAxisAlignItems];
    if (justify) rules["justify-content"] = justify;
    rules["align-items"] = (counterAxisAlignItems && axisAlignment[counterAxisAlignItems]) || "flex-start";
    if (!justify?.startsWith("space-") && ((itemSpacing ?? 0) > 0 || boundVariables?.itemSpacing)) {
      rules[horizontal ? "column-gap" : "row-gap"] = lengthValue(itemSpacing ?? 0, boundVariables?.itemSpacing);
    }

    if (layoutWrap === LayoutWrap.Wrap) {
      rules["flex-wrap"] = "wrap";
      if (
        counterAxisAlignContent !== AxisAlign.SpaceBetween &&
        (counterAxisSpacing || boundVariables?.counterAxisSpacing)
      ) {
        rules[horizontal ? "row-gap" : "column-gap"] = lengthValue(
          counterAxisSpacing ?? 0,
          boundVariables?.counterAxisSpacing,
        );
      }
      rules["align-content"] = wrappedTrackAlignment(node, style, horizontal);
    }
  }

  const padding = [
    [paddingTop, boundVariables?.paddingTop],
    [paddingRight, boundVariables?.paddingRight],
    [paddingBottom, boundVariables?.paddingBottom],
    [paddingLeft, boundVariables?.paddingLeft],
  ] as const;
  if (padding.some(([value, binding]) => value || binding)) {
    rules.padding = padding.map(([value, binding]) => lengthValue(value, binding)).join(" ");
  }
}

/**
 * Paints solid per-side strokes without changing the layout box.
 * @param {readonly (readonly [number | undefined, VariableAlias | undefined])[]} sides Stroke widths and bindings in top, right, bottom, left order.
 * @param {number} fallbackWidth The layer's uniform stroke width when a side omits its own width.
 * @param {StrokeAlign} alignment The placement of the stroke around the layer.
 * @param {string} color The CSS stroke color.
 * @returns {string[]} Shadows for the authored sides.
 */
function sideStrokeShadows(
  sides: readonly (readonly [number | undefined, VariableAlias | undefined])[],
  fallbackWidth: number,
  alignment: StrokeAlign,
  color: string,
): string[] {
  const directions = [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
  ] as const;
  const fraction = alignment === StrokeAlign.Center ? 0.5 : 1;
  return directions.flatMap(([x, y], index) => {
    const [sideWidth, binding] = sides[index];
    const width = sideWidth ?? fallbackWidth;
    if (!width && !binding) return [];

    const shadows: string[] = [];
    if (alignment !== StrokeAlign.Outside) {
      const horizontal = x ? lengthValue(width, binding, x * fraction) : "0";
      const vertical = y ? lengthValue(width, binding, y * fraction) : "0";
      shadows.push(`inset ${horizontal} ${vertical} 0 0 ${color}`);
    }
    if (alignment !== StrokeAlign.Inside) {
      const horizontal = x ? lengthValue(width, binding, -x * fraction) : "0";
      const vertical = y ? lengthValue(width, binding, -y * fraction) : "0";
      shadows.push(`${horizontal} ${vertical} 0 0 ${color}`);
    }
    return shadows;
  });
}

/**
 * Adds the layer's opacity, clipping, strokes, and effects to its CSS.
 * @param {CssRules} rules The mutable stylesheet declarations.
 * @param {FigmaNode} node The source layer.
 * @param {LayerStyle} style The layer's paint properties and variable bindings.
 * @param {boolean} vectorGeometry Whether SVG supplies the layer's fills and strokes.
 * @returns {void}
 */
function addPaintRules(rules: CssRules, node: FigmaNode, style: LayerStyle, vectorGeometry: boolean): void {
  const { clipsContent, cornerRadius, rectangleCornerRadii, opacity, overflowDirection, boundVariables } = style;
  const isText = node.type === NodeType.Text;

  if ((opacity !== undefined && opacity !== 1) || boundVariables?.opacity) {
    const fallback = String(opacity ?? 1);
    rules.opacity = tokenReference(boundVariables?.opacity?.id, fallback) ?? fallback;
  }
  if (!vectorGeometry) {
    addFillRules(rules, style, isText);

    if (node.type === NodeType.Ellipse) {
      rules["border-radius"] = "50%";
    } else {
      const legacyRadii = boundVariables?.rectangleCornerRadii;
      const bindings = [
        boundVariables?.topLeftRadius ?? legacyRadii?.RECTANGLE_TOP_LEFT_CORNER_RADIUS,
        boundVariables?.topRightRadius ?? legacyRadii?.RECTANGLE_TOP_RIGHT_CORNER_RADIUS,
        boundVariables?.bottomRightRadius ?? legacyRadii?.RECTANGLE_BOTTOM_RIGHT_CORNER_RADIUS,
        boundVariables?.bottomLeftRadius ?? legacyRadii?.RECTANGLE_BOTTOM_LEFT_CORNER_RADIUS,
      ];
      if (rectangleCornerRadii?.some(Boolean) || bindings.some(Boolean)) {
        rules["border-radius"] = bindings
          .map((alias, index) => lengthValue(rectangleCornerRadii?.[index] ?? cornerRadius ?? 0, alias))
          .join(" ");
      } else if (cornerRadius) {
        rules["border-radius"] = rem(cornerRadius);
      }
    }
  }

  if (clipsContent) rules.overflow = "hidden";
  if (overflowDirection === OverflowDirection.Horizontal || overflowDirection === OverflowDirection.Both) {
    rules["overflow-x"] = "auto";
  }
  if (overflowDirection === OverflowDirection.Vertical || overflowDirection === OverflowDirection.Both) {
    rules["overflow-y"] = "auto";
  }

  const shadows: string[] = [];
  const stroke = vectorGeometry ? undefined : getSolidPaintColor(style.strokes, boundVariables?.strokes);
  const weights = style.individualStrokeWeights;
  const strokeBindings = boundVariables?.individualStrokeWeights;
  const separateWidths = [
    [weights?.top, strokeBindings?.top ?? strokeBindings?.BORDER_TOP_WEIGHT],
    [weights?.right, strokeBindings?.right ?? strokeBindings?.BORDER_RIGHT_WEIGHT],
    [weights?.bottom, strokeBindings?.bottom ?? strokeBindings?.BORDER_BOTTOM_WEIGHT],
    [weights?.left, strokeBindings?.left ?? strokeBindings?.BORDER_LEFT_WEIGHT],
  ] as const;
  const hasSeparateWidths = separateWidths.some(([value, binding]) => value !== undefined || binding);
  if (stroke && hasSeparateWidths && !style.strokesIncludedInLayout && !style.strokeDashes?.length) {
    shadows.push(
      ...sideStrokeShadows(separateWidths, style.strokeWeight ?? 0, style.strokeAlign ?? StrokeAlign.Inside, stroke),
    );
  } else if (stroke && hasSeparateWidths) {
    rules["border-style"] = style.strokeDashes?.length ? "dashed" : "solid";
    rules["border-color"] = stroke;
    rules["border-width"] = separateWidths
      .map(([value, binding]) => lengthValue(value ?? style.strokeWeight ?? 0, binding))
      .join(" ");
  } else if (stroke && style.strokeWeight) {
    if (style.strokesIncludedInLayout) {
      rules.border = `${rem(style.strokeWeight)} ${style.strokeDashes?.length ? "dashed" : "solid"} ${stroke}`;
    } else {
      if (style.strokeAlign !== StrokeAlign.Outside) {
        const weight = style.strokeAlign === StrokeAlign.Center ? style.strokeWeight / 2 : style.strokeWeight;
        shadows.push(`inset 0 0 0 ${rem(weight)} ${stroke}`);
      }
      if (style.strokeAlign === StrokeAlign.Outside || style.strokeAlign === StrokeAlign.Center) {
        const weight = style.strokeAlign === StrokeAlign.Center ? style.strokeWeight / 2 : style.strokeWeight;
        shadows.push(`0 0 0 ${rem(weight)} ${stroke}`);
      }
    }
  }

  const effects = getEffectRules(node, vectorGeometry ? "vector" : isText ? "text" : "box");
  Object.assign(rules, effects);
  if (shadows.length) {
    rules["box-shadow"] = [...shadows, effects["box-shadow"]].filter(Boolean).join(", ");
  }
}

/**
 * Converts the visible effects on a Figma layer into CSS.
 * @param {FigmaNode} node The layer with authored effects.
 * @param {"box" | "text" | "vector"} context The element that renders the effects.
 * @returns {CssRules} The blur and shadow declarations supported for the element.
 */
export function getEffectRules(node: FigmaNode, context: "box" | "text" | "vector"): CssRules {
  return getEffectStyleRules(layerStyle(node).effects, context);
}

/**
 * Converts an authored effect stack into CSS for its render target.
 * @param {LayerStyle["effects"]} effects The Figma layer's effects and variable bindings.
 * @param {"box" | "text" | "vector"} context The element that renders the effects.
 * @returns {CssRules} The CSS shadow, filter, and backdrop-filter declarations.
 */
export function getEffectStyleRules(effects: LayerStyle["effects"], context: "box" | "text" | "vector"): CssRules {
  const rules: CssRules = {};
  const filters: string[] = [];
  const shadows: string[] = [];
  for (const effect of effects ?? []) {
    if (effect.visible === false) continue;

    if (effect.type === EffectType.LayerBlur) {
      filters.push(`blur(${lengthValue(effect.radius, effect.boundVariables?.radius)})`);
    } else if (effect.type === EffectType.BackgroundBlur) {
      rules["backdrop-filter"] = `blur(${lengthValue(effect.radius, effect.boundVariables?.radius)})`;
    } else if ("offset" in effect) {
      const { offset, color, radius, spread = 0 } = effect;
      const bindings = effect.boundVariables;
      const shadow = `${lengthValue(offset.x, bindings?.offsetX)} ${lengthValue(offset.y, bindings?.offsetY)} ${lengthValue(radius, bindings?.radius)}`;
      const value = colorValue(color, bindings?.color);
      if (context === "text" && effect.type === EffectType.DropShadow) {
        rules["text-shadow"] = [rules["text-shadow"], `${shadow} ${value}`].filter(Boolean).join(", ");
      } else if (context === "vector") {
        if (effect.type === EffectType.DropShadow) filters.push(`drop-shadow(${shadow} ${value})`);
      } else {
        const inset = effect.type === EffectType.DropShadow ? "" : "inset ";
        shadows.push(`${inset}${shadow} ${lengthValue(spread, bindings?.spread)} ${value}`);
      }
    }
  }
  if (shadows.length) rules["box-shadow"] = shadows.join(", ");
  if (filters.length) rules.filter = filters.join(" ");
  return rules;
}

/**
 * Reads the sizing mode for an axis, including older auto-layout definitions.
 * @param {LayerStyle} style The layer's sizing and auto-layout settings.
 * @param {boolean} horizontal Whether to resolve width instead of height.
 * @returns {LayoutSizing | undefined} The authored or inferred sizing mode.
 */
function layoutSize(style: LayerStyle, horizontal: boolean): LayoutSizing | undefined {
  const size = horizontal ? style.layoutSizingHorizontal : style.layoutSizingVertical;
  if (size) return size;

  const mode = style.layoutMode;
  if (mode !== LayoutMode.Horizontal && mode !== LayoutMode.Vertical) return;
  const mainAxis = horizontal === (mode === LayoutMode.Horizontal);
  const legacy = mainAxis ? style.primaryAxisSizingMode : style.counterAxisSizingMode;
  if (legacy === AxisSizing.Auto) return LayoutSizing.Hug;
}

/**
 * Detects negative auto-layout spacing that requires measured child placement.
 * @param {LayerStyle} style The parent's layout and item spacing.
 * @returns {boolean} Whether Figma's layout intentionally overlaps its items.
 */
function hasOverlappingItems(style: LayerStyle): boolean {
  const horizontalOrVertical = style.layoutMode === LayoutMode.Horizontal || style.layoutMode === LayoutMode.Vertical;
  return horizontalOrVertical && (style.itemSpacing ?? 0) < 0;
}

/**
 * Resolves an authored size, falling back to the measured bounding box.
 * @param {LayerStyle} style The layer's size, bounds, and variable bindings.
 * @param {boolean} horizontal Whether to resolve the horizontal dimension.
 * @returns {string | undefined} The CSS length, if a measurement or variable is available.
 */
function measuredSize(style: LayerStyle, horizontal: boolean): string | undefined {
  const { size, absoluteBoundingBox: bounds, boundVariables } = style;
  const value = horizontal ? (size?.x ?? bounds?.width) : (size?.y ?? bounds?.height);
  const binding = horizontal ? boundVariables?.size?.x : boundVariables?.size?.y;
  if (value !== undefined || binding) return lengthValue(value ?? 0, binding);
}

/**
 * Generates the layer's CSS size, layout, paint, effects, and visibility.
 * @param {FigmaNode} node The source layer.
 * @param {boolean} vectorGeometry Whether SVG geometry supplies the fills and strokes.
 * @param {boolean} renderInstanceContents Whether to render an instance snapshot's own layout and paint.
 * @returns {CssRules} Base declarations before placement in the parent.
 */
export function getNodeRules(node: FigmaNode, vectorGeometry = false, renderInstanceContents = false): CssRules {
  const style = layerStyle(node);
  const { boundVariables } = style;
  const rules: CssRules = {};
  const overlapping = hasOverlappingItems(style);
  const children = (node.children ?? []).filter(({ definition }) => definition.visible !== false);
  const onlyPositionedChildren =
    children.length > 0 &&
    (!style.layoutMode ||
      style.layoutMode === LayoutMode.None ||
      children.every((child) => layerStyle(child).layoutPositioning === LayoutPositioning.Absolute));

  for (const [property, horizontal] of [
    ["width", true],
    ["height", false],
  ] as const) {
    const sizing = layoutSize(style, horizontal);
    const value =
      sizing === LayoutSizing.Fill
        ? "100%"
        : sizing === LayoutSizing.Hug && !overlapping
          ? "fit-content"
          : measuredSize(style, horizontal);
    if (value) rules[property] = value;
    if (sizing === LayoutSizing.Hug && onlyPositionedChildren) {
      // Absolutely positioned layers do not contribute intrinsic dimensions in CSS.
      const minimum = measuredSize(style, horizontal);
      if (minimum) rules[`min-${property}`] = minimum;
    }
  }

  if (rules.width || rules.height) {
    rules.display = "block";
    rules.position = "relative";
    rules["box-sizing"] = "border-box";
  }
  for (const [property, value, binding] of [
    ["min-width", style.minWidth, boundVariables?.minWidth],
    ["max-width", style.maxWidth, boundVariables?.maxWidth],
    ["min-height", style.minHeight, boundVariables?.minHeight],
    ["max-height", style.maxHeight, boundVariables?.maxHeight],
  ] as const) {
    if (value != null || binding) rules[property] = lengthValue(value ?? 0, binding);
  }

  if (node.type !== NodeType.Instance || renderInstanceContents) {
    addLayoutRules(rules, node, style);
    addPaintRules(rules, node, style, vectorGeometry);
  }

  const display = visibilityTokenReference(
    boundVariables?.visible?.id,
    rules.display ?? (node.type === NodeType.Text ? "inline" : "block"),
  );
  if (display) rules.display = display;

  return rules;
}

/**
 * Preserves the orientation of a layer occupying a flex or grid slot.
 * @param {LayerStyle} style The layer's relative transform.
 * @returns {CssRules} A CSS transform about the slot center, when the orientation changes.
 */
function flowTransform(style: LayerStyle): CssRules {
  const [xAxis, yAxis] = style.relativeTransform ?? [];
  if (!xAxis || xAxis.length < 2 || !yAxis || yAxis.length < 2) return {};

  const [a, c] = xAxis;
  const [b, d] = yAxis;
  const coefficients = [a, b, c, d];
  if (!coefficients.every(Number.isFinite)) return {};
  const matrix = coefficients.map((value) => Number(value.toFixed(7))).join(", ");
  if (matrix === "1, 0, 0, 1") return {};

  // Flex and grid position the slot. Keep the layer's orientation around that slot's center.
  return { transform: `matrix(${matrix}, 0, 0)`, "transform-origin": "center" };
}

/**
 * Calculates the layer's position and sizing within its parent layout.
 * @param {FigmaNode} node The child whose placement is resolved.
 * @param {FigmaNode} parent The containing layer.
 * @returns {CssRules} Absolute, flex, or grid placement declarations.
 */
export function getNodePlacement(node: FigmaNode, parent: FigmaNode): CssRules {
  const style = layerStyle(node);
  const parentStyle = layerStyle(parent);
  const { absoluteBoundingBox: bounds } = style;
  const { absoluteBoundingBox: parentBounds, layoutMode } = parentStyle;
  // CSS gaps cannot overlap flex items. Keep the authored boxes for intentional negative gaps.
  const overlapping = hasOverlappingItems(parentStyle);
  const absolute =
    !layoutMode ||
    layoutMode === LayoutMode.None ||
    overlapping ||
    style.layoutPositioning === LayoutPositioning.Absolute;

  if (absolute) {
    const sizes: CssRules = {};
    if (overlapping) {
      const width = measuredSize(style, true);
      const height = measuredSize(style, false);
      if (width) sizes.width = width;
      if (height) sizes.height = height;
    }
    const [xAxis, yAxis] = style.relativeTransform ?? [];
    const border =
      parentStyle.strokesIncludedInLayout && getSolidPaintColor(parentStyle.strokes)
        ? (parentStyle.strokeWeight ?? 0)
        : 0;
    const transform = xAxis?.length >= 3 && yAxis?.length >= 3 ? ([xAxis, yAxis] as const) : undefined;
    const x = transform?.[0][2] ?? (bounds && parentBounds ? bounds.x - parentBounds.x : undefined);
    const y = transform?.[1][2] ?? (bounds && parentBounds ? bounds.y - parentBounds.y : undefined);
    if (x === undefined || y === undefined) return sizes;

    const left = x - border;
    const top = y - border;
    const rules: CssRules = { ...sizes, position: "absolute", left: rem(left), top: rem(top) };

    if (!overlapping && style.constraints) {
      // CSS absolute percentages use the containing frame's padding box.
      for (const [constraint, position, dimension, offset, span, parentSpan, binding] of [
        [
          style.constraints.horizontal,
          "left",
          "width",
          left,
          style.size?.x ?? bounds?.width,
          parentStyle.size?.x ?? parentBounds?.width,
          style.boundVariables?.size?.x,
        ],
        [
          style.constraints.vertical,
          "top",
          "height",
          top,
          style.size?.y ?? bounds?.height,
          parentStyle.size?.y ?? parentBounds?.height,
          style.boundVariables?.size?.y,
        ],
      ] as const) {
        const extent = (parentSpan ?? 0) - 2 * border;
        if (constraint !== "SCALE" || !(extent > 0) || !Number.isFinite(extent)) continue;
        rules[position] = percent(offset / extent);
        if (span !== undefined) {
          const value = tokenReference(binding?.id, String(span));
          rules[dimension] = value ? `calc(${value} * ${percent(1 / extent)})` : percent(span / extent);
        }
      }
    }

    if (!transform) return rules;
    const [[a, c], [b, d]] = transform;
    if (a === 1 && b === 0 && c === 0 && d === 1) return rules;

    const matrix = [a, b, c, d].map((value) => Number(value.toFixed(7))).join(", ");
    return { ...rules, transform: `matrix(${matrix}, 0, 0)`, "transform-origin": "top left" };
  }

  if (layoutMode === LayoutMode.Grid) {
    const rules = flowTransform(style);
    if (style.gridRowAnchorIndex !== undefined) {
      rules["grid-row"] = `${style.gridRowAnchorIndex + 1} / span ${style.gridRowSpan ?? 1}`;
    }
    if (style.gridColumnAnchorIndex !== undefined) {
      rules["grid-column"] = `${style.gridColumnAnchorIndex + 1} / span ${style.gridColumnSpan ?? 1}`;
    }
    return rules;
  }

  if (layoutMode !== LayoutMode.Horizontal && layoutMode !== LayoutMode.Vertical) return {};

  const horizontal = layoutMode === LayoutMode.Horizontal;
  const { layoutAlign, layoutGrow, layoutSizingHorizontal, layoutSizingVertical, boundVariables } = style;
  const mainSize = horizontal ? layoutSizingHorizontal : layoutSizingVertical;
  const grows = mainSize === LayoutSizing.Fill || (mainSize === undefined && (layoutGrow ?? 0) > 0);
  const fillsCrossAxis = crossAxisFills(style, horizontal);
  const rules = flowTransform(style);

  if (grows || fillsCrossAxis) rules["box-sizing"] = "border-box";
  if (grows) {
    rules[horizontal ? "width" : "height"] = "100%";
    rules.flex = `${layoutGrow && layoutGrow > 0 ? layoutGrow : 1} 0 0rem`;
    const hasMinimum = horizontal
      ? style.minWidth != null || boundVariables?.minWidth
      : style.minHeight != null || boundVariables?.minHeight;
    if (!hasMinimum) rules[horizontal ? "min-width" : "min-height"] = "0rem";
  } else {
    rules["flex-shrink"] = "0";
  }

  if (fillsCrossAxis) {
    rules["align-self"] = "stretch";
    // A wrapped child fills its flex track. Only a single-track frame uses its full cross-axis dimension.
    rules[horizontal ? "height" : "width"] = parentStyle.layoutWrap === LayoutWrap.Wrap ? "auto" : "100%";
  } else if (layoutAlign && itemAlignment[layoutAlign]) {
    rules["align-self"] = itemAlignment[layoutAlign];
  }

  return rules;
}
