import {
  AxisAlign,
  type ColorValue,
  EffectType,
  type FigmaNode,
  type FrameNodeData,
  type GradientPaint,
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
  type TypeStyle,
  type VectorNodeData,
  type VariableAlias,
  type WithColorValues,
} from "@mcastiello/figmatic";
import { className } from "./text";
import { tokenReference, visibilityTokenReference } from "../nodes/tokens";

export const getNodeStyles = <Node extends Partial<StyledNodeData>>(node?: Node): StyleRecord[] =>
  (node?.styles
    ? Object.keys(node.styles).filter((key): key is TokenStyleTypes =>
        Object.values<string>(TokenStyleTypes).includes(key),
      )
    : []
  )
    .map((key) => (node?.styles?.[key] ? NodeStylesCollection.get(node?.styles?.[key]) : undefined))
    .filter((value): value is StyleRecord => !!value);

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

export const getClassName = <Type extends keyof NodesMap, Node extends NodesMap[Type]>(node: Node) =>
  node.name
    ? className(node.name)
    : `${node.type?.toLowerCase()}-${NodesCollection.getByType(node.type).indexOf(node)}`;

export const px = (value: number): string => `${Number(value.toFixed(5))}px`;

export function lengthValue(value: number, variable?: VariableAlias, scale = 1): string {
  const token = tokenReference(variable?.id, String(value));
  return token ? `calc(${token} * ${scale}px)` : px(value * scale);
}

const percent = (value: number): string => `${Number((value * 100).toFixed(5))}%`;

type LayerStyle = Partial<
  WithColorValues<
    FrameNodeData & Pick<VectorNodeData, "layoutGrow" | "individualStrokeWeights"> & Pick<NodeData, "boundVariables">
  >
>;
type Rules = Record<string, string>;

const axisAlignment: Partial<Record<AxisAlign, string>> = {
  [AxisAlign.Min]: "flex-start",
  [AxisAlign.Center]: "center",
  [AxisAlign.Max]: "flex-end",
  [AxisAlign.SpaceBetween]: "space-between",
  [AxisAlign.Baseline]: "baseline",
};

const itemAlignment: Partial<Record<LayoutAlign, string>> = {
  [LayoutAlign.Min]: "flex-start",
  [LayoutAlign.Center]: "center",
  [LayoutAlign.Max]: "flex-end",
  [LayoutAlign.Stretch]: "stretch",
};

function layerStyle(node: FigmaNode): LayerStyle {
  return node.definition as LayerStyle;
}

export function getSolidPaintColor(paints?: WithColorValues<Paint[]>, aliases?: VariableAlias[]): string | undefined {
  const index = paints?.findLastIndex((entry) => entry.type === PaintType.Solid && entry.visible !== false) ?? -1;
  const paint = paints?.[index];
  return paint?.type === PaintType.Solid ? solidPaintColor(paint, aliases?.[index]) : undefined;
}

function colorValue(color: ColorValue, alias?: VariableAlias, opacity = 1): string {
  const token = tokenReference(alias?.id, color.toString());
  if (!token) return color.withAlpha(color.alpha * opacity).toString();
  return opacity === 1 ? token : `color-mix(in srgb, ${token} ${percent(opacity)}, transparent)`;
}

export function solidPaintColor(paint: WithColorValues<SolidPaint>, alias?: VariableAlias): string {
  return colorValue(paint.color, paint.boundVariables?.color ?? alias, paint.opacity);
}

function gradientStops(paint: WithColorValues<GradientPaint>, offset = 0, scale = 1): string {
  return paint.gradientStops
    .map(({ color, position, boundVariables }) => {
      const value = colorValue(color, boundVariables?.color, paint.opacity);
      return `${value} ${percent(offset + position * scale)}`;
    })
    .join(", ");
}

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

function radialGradient(paint: WithColorValues<GradientPaint>, width: number, height: number): string | undefined {
  const [center, end, side] = paint.gradientHandlePositions;
  if (!center || !end || !side || paint.gradientStops.length < 2) return;

  const radiusX = Math.hypot((end.x - center.x) * width, (side.x - center.x) * width);
  const radiusY = Math.hypot((end.y - center.y) * height, (side.y - center.y) * height);
  if (!radiusX || !radiusY) return;

  const origin = `${percent(center.x)} ${percent(center.y)}`;
  return `radial-gradient(ellipse ${px(radiusX)} ${px(radiusY)} at ${origin}, ${gradientStops(paint)})`;
}

function addFillRules(rules: Rules, style: LayerStyle, isText: boolean): void {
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

  for (const [index, paint] of paints.entries()) {
    if (paint.visible === false) continue;
    if (paint.type === PaintType.Solid) {
      const color = solidPaintColor(paint, boundVariables?.fills?.[index]);
      if (!rules["background-color"] && !layers.length) {
        rules["background-color"] = color;
      } else {
        layers.push(`linear-gradient(${color}, ${color})`);
      }
    } else if (width && height && paint.type === PaintType.GradientLinear) {
      const gradient = linearGradient(paint, width, height);
      if (gradient) layers.push(gradient);
    } else if (width && height && paint.type === PaintType.GradientRadial) {
      const gradient = radialGradient(paint, width, height);
      if (gradient) layers.push(gradient);
    }
  }

  if (layers.length) rules["background-image"] = layers.reverse().join(", ");
}

function addLayoutRules(rules: Rules, style: LayerStyle): void {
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
    if (style.gridColumnsSizing) rules["grid-template-columns"] = style.gridColumnsSizing;
    if (style.gridRowsSizing) rules["grid-template-rows"] = style.gridRowsSizing;
    if (style.gridColumnGap) rules["column-gap"] = px(style.gridColumnGap);
    if (style.gridRowGap) rules["row-gap"] = px(style.gridRowGap);
  } else {
    const horizontal = layoutMode === LayoutMode.Horizontal;
    rules.display = "flex";
    rules["flex-direction"] = horizontal ? "row" : "column";

    const justify = primaryAxisAlignItems && axisAlignment[primaryAxisAlignItems];
    const align = counterAxisAlignItems && axisAlignment[counterAxisAlignItems];
    if (justify) rules["justify-content"] = justify;
    if (align) rules["align-items"] = align;
    if ((itemSpacing ?? 0) > 0 || boundVariables?.itemSpacing) {
      rules[horizontal ? "column-gap" : "row-gap"] = lengthValue(itemSpacing ?? 0, boundVariables?.itemSpacing);
    }

    if (layoutWrap === LayoutWrap.Wrap) {
      rules["flex-wrap"] = "wrap";
      if (counterAxisSpacing || boundVariables?.counterAxisSpacing) {
        rules[horizontal ? "row-gap" : "column-gap"] = lengthValue(
          counterAxisSpacing ?? 0,
          boundVariables?.counterAxisSpacing,
        );
      }
      const alignContent = counterAxisAlignContent && axisAlignment[counterAxisAlignContent];
      rules["align-content"] = alignContent || "flex-start";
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

function addPaintRules(rules: Rules, node: FigmaNode, style: LayerStyle, vectorGeometry: boolean): void {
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
        rules["border-radius"] = px(cornerRadius);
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
  const filters: string[] = [];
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
  if (stroke && hasSeparateWidths) {
    rules["border-style"] = style.strokeDashes?.length ? "dashed" : "solid";
    rules["border-color"] = stroke;
    rules["border-width"] = separateWidths
      .map(([value, binding]) => lengthValue(value ?? style.strokeWeight ?? 0, binding))
      .join(" ");
  } else if (stroke && style.strokeWeight) {
    if (style.strokesIncludedInLayout) {
      rules.border = `${px(style.strokeWeight)} ${style.strokeDashes?.length ? "dashed" : "solid"} ${stroke}`;
    } else {
      if (style.strokeAlign !== StrokeAlign.Outside) {
        const weight = style.strokeAlign === StrokeAlign.Center ? style.strokeWeight / 2 : style.strokeWeight;
        shadows.push(`inset 0 0 0 ${px(weight)} ${stroke}`);
      }
      if (style.strokeAlign === StrokeAlign.Outside || style.strokeAlign === StrokeAlign.Center) {
        const weight = style.strokeAlign === StrokeAlign.Center ? style.strokeWeight / 2 : style.strokeWeight;
        shadows.push(`0 0 0 ${px(weight)} ${stroke}`);
      }
    }
  }

  for (const effect of style.effects ?? []) {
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
      if (isText && effect.type === EffectType.DropShadow) {
        rules["text-shadow"] = [rules["text-shadow"], `${shadow} ${value}`].filter(Boolean).join(", ");
      } else if (vectorGeometry) {
        if (effect.type === EffectType.DropShadow) filters.push(`drop-shadow(${shadow} ${value})`);
      } else {
        const inset = effect.type === EffectType.DropShadow ? "" : "inset ";
        shadows.push(`${inset}${shadow} ${lengthValue(spread, bindings?.spread)} ${value}`);
      }
    }
  }
  if (shadows.length) rules["box-shadow"] = shadows.join(", ");
  if (filters.length) rules.filter = filters.join(" ");
}

export function getNodeRules(node: FigmaNode, vectorGeometry = false): Rules {
  const style = layerStyle(node);
  const { absoluteBoundingBox: bounds, size, boundVariables } = style;
  const rules: Rules = {};

  if (bounds || size) {
    rules.display = "block";
    rules.position = "relative";
    rules["box-sizing"] = "border-box";
    rules.width = lengthValue(size?.x ?? bounds?.width ?? 0, boundVariables?.size?.x);
    rules.height = lengthValue(size?.y ?? bounds?.height ?? 0, boundVariables?.size?.y);
  }
  for (const [property, value, binding] of [
    ["min-width", style.minWidth, boundVariables?.minWidth],
    ["max-width", style.maxWidth, boundVariables?.maxWidth],
    ["min-height", style.minHeight, boundVariables?.minHeight],
    ["max-height", style.maxHeight, boundVariables?.maxHeight],
  ] as const) {
    if (value != null || binding) rules[property] = lengthValue(value ?? 0, binding);
  }

  if (node.type !== NodeType.Instance) {
    addLayoutRules(rules, style);
    addPaintRules(rules, node, style, vectorGeometry);
  }

  const display = visibilityTokenReference(
    boundVariables?.visible?.id,
    rules.display ?? (node.type === NodeType.Text ? "inline" : "block"),
  );
  if (display) rules.display = display;

  return rules;
}

export function getNodePlacement(node: FigmaNode, parent: FigmaNode): Rules {
  const style = layerStyle(node);
  const parentStyle = layerStyle(parent);
  const { absoluteBoundingBox: bounds } = style;
  const { absoluteBoundingBox: parentBounds, layoutMode, itemSpacing } = parentStyle;
  const layout = layoutMode && layoutMode !== LayoutMode.None && (itemSpacing ?? 0) >= 0;
  const absolute = !layout || style.layoutPositioning === LayoutPositioning.Absolute;

  if (absolute) {
    const [xAxis, yAxis] = style.relativeTransform ?? [];
    const border =
      parentStyle.strokesIncludedInLayout && getSolidPaintColor(parentStyle.strokes)
        ? (parentStyle.strokeWeight ?? 0)
        : 0;
    if (xAxis?.length >= 3 && yAxis?.length >= 3) {
      const [a, c, x] = xAxis;
      const [b, d, y] = yAxis;
      const rules = { position: "absolute", left: px(x - border), top: px(y - border) };
      if (a === 1 && b === 0 && c === 0 && d === 1) return rules;

      const matrix = [a, b, c, d].map((value) => Number(value.toFixed(7))).join(", ");
      return { ...rules, transform: `matrix(${matrix}, 0, 0)`, "transform-origin": "top left" };
    }

    return bounds && parentBounds
      ? {
          position: "absolute",
          left: px(bounds.x - parentBounds.x - border),
          top: px(bounds.y - parentBounds.y - border),
        }
      : {};
  }

  if (layoutMode === LayoutMode.Grid) {
    const rules: Rules = {};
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
  const { layoutAlign, layoutGrow, layoutSizingHorizontal, layoutSizingVertical } = style;
  const mainSize = horizontal ? layoutSizingHorizontal : layoutSizingVertical;
  const crossSize = horizontal ? layoutSizingVertical : layoutSizingHorizontal;
  const rules: Rules = { "flex-shrink": "0" };

  if (layoutGrow || mainSize === LayoutSizing.Fill) rules.flex = "1 0 0px";
  if (crossSize === LayoutSizing.Fill || layoutAlign === LayoutAlign.Stretch) {
    rules["align-self"] = "stretch";
    rules[horizontal ? "height" : "width"] = "auto";
  } else if (layoutAlign && itemAlignment[layoutAlign]) {
    rules["align-self"] = itemAlignment[layoutAlign];
  }

  return rules;
}
