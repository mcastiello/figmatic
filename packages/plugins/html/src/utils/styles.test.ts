import {
  AxisAlign,
  AxisSizing,
  ColorValue,
  EffectType,
  LayoutAlign,
  LayoutMode,
  LayoutPositioning,
  LayoutSizing,
  LayoutWrap,
  NodeType,
  PaintType,
  StrokeAlign,
  TokensCollection,
  VariableType,
  type VariableAlias,
  type FigmaNode,
} from "@mcastiello/figmatic";
import { getNodePlacement, getNodeRules, solidPaintColor } from "./styles";

function frame(definition: Record<string, unknown>, children: FigmaNode[] = []): FigmaNode {
  return { type: NodeType.Frame, definition, children } as FigmaNode;
}

test("uses responsive dimensions and keeps fixed sizes and constraints on their own axes", () => {
  const panel = frame({
    size: { x: 140, y: 120 },
    layoutMode: LayoutMode.Vertical,
    layoutSizingHorizontal: LayoutSizing.Fill,
    layoutSizingVertical: LayoutSizing.Hug,
    paddingTop: 8,
    paddingBottom: 8,
    minWidth: 75,
    maxHeight: 180,
    itemSpacing: 4,
  });

  expect(getNodeRules(panel)).toMatchObject({
    width: "100%",
    height: "fit-content",
    "min-width": "4.6875rem",
    "max-height": "11.25rem",
    "box-sizing": "border-box",
    "flex-direction": "column",
    "row-gap": "0.25rem",
    padding: "0.5rem 0rem 0.5rem 0rem",
  });
  const fixed = frame({
    layoutSizingHorizontal: LayoutSizing.Fixed,
    layoutSizingVertical: LayoutSizing.Hug,
    size: { x: 88, y: 20 },
  });
  expect(getNodeRules(fixed)).toMatchObject({ width: "5.5rem", height: "fit-content" });
});

test("keeps filling siblings flexible without losing an authored minimum", () => {
  const first = frame({
    layoutSizingVertical: LayoutSizing.Fill,
    layoutSizingHorizontal: LayoutSizing.Fill,
    minHeight: 12,
  });
  const second = frame({ layoutSizingVertical: LayoutSizing.Fill, layoutSizingHorizontal: LayoutSizing.Hug });
  const column = frame({ layoutMode: LayoutMode.Vertical, itemSpacing: 6 }, [first, second]);

  expect({ ...getNodeRules(first), ...getNodePlacement(first, column) }).toMatchObject({
    flex: "1 0 0rem",
    height: "100%",
    width: "100%",
    "min-height": "0.75rem",
    "align-self": "stretch",
  });
  expect({ ...getNodeRules(second), ...getNodePlacement(second, column) }).toMatchObject({
    flex: "1 0 0rem",
    height: "100%",
    width: "fit-content",
    "min-height": "0rem",
  });
});

test("reads legacy auto layout without overriding modern sizing", () => {
  const legacy = frame({
    size: { x: 100, y: 40 },
    layoutMode: LayoutMode.Horizontal,
    primaryAxisSizingMode: AxisSizing.Auto,
    counterAxisSizingMode: AxisSizing.Fixed,
    layoutAlign: LayoutAlign.Stretch,
    layoutGrow: 1,
  });
  const row = frame({ layoutMode: LayoutMode.Horizontal }, [legacy]);
  expect(getNodeRules(legacy)).toMatchObject({ width: "fit-content", height: "2.5rem" });
  expect(getNodePlacement(legacy, row)).toMatchObject({
    width: "100%",
    height: "100%",
    flex: "1 0 0rem",
    "align-self": "stretch",
  });

  const modern = frame({
    ...legacy.definition,
    layoutSizingHorizontal: LayoutSizing.Fixed,
    layoutSizingVertical: LayoutSizing.Hug,
  });
  expect(getNodeRules(modern)).toMatchObject({ width: "6.25rem", height: "fit-content" });
  expect(getNodePlacement(modern, row)).toEqual({ "flex-shrink": "0" });
});

test("stretches wrapped tracks when the flow items all fill and respects track alignment and spacing", () => {
  const fill = frame({ layoutSizingVertical: LayoutSizing.Fill });
  const overlay = frame({ layoutPositioning: LayoutPositioning.Absolute });
  const hidden = frame({ visible: false });
  const style = {
    layoutMode: LayoutMode.Horizontal,
    layoutWrap: LayoutWrap.Wrap,
    counterAxisAlignItems: AxisAlign.Center,
    counterAxisAlignContent: AxisAlign.Auto,
    counterAxisSpacing: 9,
    itemSpacing: 4,
  };
  const full = frame(style, [fill, overlay, hidden]);
  expect(getNodeRules(full)).toMatchObject({
    "align-items": "center",
    "align-content": "stretch",
    "flex-wrap": "wrap",
    "row-gap": "0.5625rem",
    "column-gap": "0.25rem",
  });
  expect(getNodePlacement(fill, full)).toMatchObject({ "align-self": "stretch", height: "auto" });

  const mixed = frame(style, [fill, frame({ layoutSizingVertical: LayoutSizing.Fixed })]);
  expect(getNodeRules(mixed)["align-content"]).toBe("center");

  const distributed = frame({
    ...style,
    primaryAxisAlignItems: AxisAlign.SpaceBetween,
    counterAxisAlignContent: AxisAlign.SpaceBetween,
  });
  const rules = getNodeRules(distributed);
  expect(rules["justify-content"]).toBe("space-between");
  expect(rules["align-content"]).toBe("space-between");
  expect(rules["row-gap"]).toBeUndefined();
  expect(rules["column-gap"]).toBeUndefined();
});

test("keeps measured dimensions for intentionally overlapping layouts", () => {
  const child = frame({
    absoluteBoundingBox: { x: 120, y: 76, width: 40, height: 24 },
    constraints: { horizontal: "SCALE", vertical: "SCALE" },
    layoutSizingHorizontal: LayoutSizing.Fill,
    layoutSizingVertical: LayoutSizing.Hug,
  });
  const row = frame(
    {
      absoluteBoundingBox: { x: 100, y: 70, width: 60, height: 30 },
      layoutMode: LayoutMode.Horizontal,
      layoutSizingHorizontal: LayoutSizing.Hug,
      layoutSizingVertical: LayoutSizing.Hug,
      itemSpacing: -8,
    },
    [child],
  );
  expect(getNodeRules(row)).toMatchObject({ width: "3.75rem", height: "1.875rem" });
  expect(getNodePlacement(child, row)).toEqual({
    position: "absolute",
    left: "1.25rem",
    top: "0.375rem",
    width: "2.5rem",
    height: "1.5rem",
  });
});

test("rotates a flex child inside its aligned slot without using document offsets", () => {
  const icon = frame({
    relativeTransform: [
      [-1, 0, 124],
      [0, -1, 38],
    ],
    layoutAlign: LayoutAlign.Center,
  });
  const row = frame({ layoutMode: LayoutMode.Horizontal, itemSpacing: 4 }, [icon]);

  expect(getNodePlacement(icon, row)).toEqual({
    transform: "matrix(-1, 0, 0, -1, 0, 0)",
    "transform-origin": "center",
    "flex-shrink": "0",
    "align-self": "center",
  });
});

test("mirrors an in-flow grid child without changing its track or span", () => {
  const item = frame({
    relativeTransform: [
      [-1, 0, 64],
      [0, 1, 12],
    ],
    gridRowAnchorIndex: 0,
    gridColumnAnchorIndex: 1,
    gridColumnSpan: 2,
  });
  const grid = frame({ layoutMode: LayoutMode.Grid }, [item]);

  expect(getNodePlacement(item, grid)).toEqual({
    transform: "matrix(-1, 0, 0, 1, 0, 0)",
    "transform-origin": "center",
    "grid-row": "1 / span 1",
    "grid-column": "2 / span 2",
  });
});

test("does not transform a positioned-in-flow child when only its Figma translation changed", () => {
  const item = frame({
    relativeTransform: [
      [1, 0, 100],
      [0, 1, 60],
    ],
  });
  const row = frame({ layoutMode: LayoutMode.Horizontal }, [item]);

  expect(getNodePlacement(item, row)).toEqual({ "flex-shrink": "0" });
});

test("scales absolute dimensions and offsets from the untransformed parent and layer geometry", () => {
  const icon = frame({
    constraints: { horizontal: "SCALE", vertical: "SCALE" },
    size: { x: 8.5, y: 12.25 },
    absoluteBoundingBox: { x: 120, y: 76, width: 18, height: 20 },
    relativeTransform: [
      [-1, 0, 12.25],
      [0, 1, 2.5],
    ],
  });
  const source = frame({ size: { x: 16, y: 16 } }, [icon]);

  expect(getNodePlacement(icon, source)).toEqual({
    position: "absolute",
    left: "76.5625%",
    top: "15.625%",
    width: "53.125%",
    height: "76.5625%",
    transform: "matrix(-1, 0, 0, 1, 0, 0)",
    "transform-origin": "top left",
  });
});

test("scales only the constrained axis using bounding boxes when relative geometry is missing", () => {
  const layer = frame({
    constraints: { horizontal: "SCALE", vertical: "TOP" },
    absoluteBoundingBox: { x: 8, y: 20, width: 10, height: 24 },
  });
  const source = frame({ absoluteBoundingBox: { x: 2, y: 4, width: 30, height: 72 } }, [layer]);

  expect(getNodePlacement(layer, source)).toEqual({
    position: "absolute",
    left: "20%",
    top: "1rem",
    width: "33.33333%",
  });
  expect(getNodePlacement(layer, frame({ absoluteBoundingBox: { x: 2, y: 4, width: 0, height: 72 } }))).toEqual({
    position: "absolute",
    left: "0.375rem",
    top: "1rem",
  });
});

test("paints a per-side stroke excluded from layout without changing the price container geometry", () => {
  const geometry = { size: { x: 125, y: 76 }, layoutMode: LayoutMode.Horizontal, paddingLeft: 13, paddingRight: 13 };
  const price = frame({
    layoutPositioning: LayoutPositioning.Absolute,
    relativeTransform: [
      [1, 0, 13],
      [0, 1, 0],
    ],
  });
  const box = frame({
    ...geometry,
    strokes: [{ type: PaintType.Solid, color: new ColorValue({ r: 0, g: 0, b: 0 }) }],
    strokeAlign: StrokeAlign.Inside,
    strokeWeight: 1,
    strokesIncludedInLayout: false,
    individualStrokeWeights: { top: 0, right: 1, bottom: 0, left: 0 },
    effects: [
      {
        type: EffectType.DropShadow,
        color: new ColorValue({ r: 1, g: 1, b: 1 }),
        offset: { x: 2, y: 3 },
        radius: 4,
      },
    ],
  });
  const { "box-shadow": shadow, ...layout } = getNodeRules(box);
  expect(layout).toEqual(getNodeRules(frame(geometry)));
  expect(shadow).toBe("inset -0.0625rem 0 0 0 #000000, 0.125rem 0.1875rem 0.25rem 0rem #ffffff");
  expect(getNodePlacement(price, box)).toEqual(getNodePlacement(price, frame(geometry)));
});

test("preserves token-bound side widths and paints a centered stroke on both sides of the edge", () => {
  const weight: VariableAlias = { type: "VARIABLE_ALIAS", id: "weight" };
  TokensCollection.set("weight", {
    id: "weight",
    name: "Divider Width",
    key: "weight",
    description: "",
    variableCollectionId: "stroke-scale",
    resolvedType: VariableType.Float,
    scopes: [],
    valuesByMode: { default: 2 },
  });

  try {
    const style = {
      strokes: [{ type: PaintType.Solid, color: new ColorValue({ r: 0, g: 0, b: 0 }) }],
      strokeAlign: StrokeAlign.Center,
      individualStrokeWeights: { top: 0, right: 2, bottom: 0, left: 0 },
      boundVariables: { individualStrokeWeights: { BORDER_RIGHT_WEIGHT: weight } },
    };
    expect(getNodeRules(frame(style))).toEqual({
      "box-shadow":
        "inset calc(var(--figma-divider-width-weight, 2) * -0.03125rem) 0 0 0 #000000, calc(var(--figma-divider-width-weight, 2) * 0.03125rem) 0 0 0 #000000",
    });
    expect(getNodeRules(frame({ ...style, strokesIncludedInLayout: true }))).toEqual({
      "border-style": "solid",
      "border-color": "#000000",
      "border-width": "0rem calc(var(--figma-divider-width-weight, 2) * 0.0625rem) 0rem 0rem",
    });
  } finally {
    TokensCollection.clear();
  }
});

test("uses a bound solid color once when Figma also exports its alpha as paint opacity", () => {
  const alias: VariableAlias = { type: "VARIABLE_ALIAS", id: "ink" };
  const core: VariableAlias = { type: "VARIABLE_ALIAS", id: "palette" };
  TokensCollection.set("palette", {
    id: "palette",
    name: "Palette",
    key: "palette",
    description: "",
    variableCollectionId: "colors",
    resolvedType: VariableType.Color,
    scopes: [],
    valuesByMode: {
      "palette-light": { r: 0, g: 0, b: 0, a: 0.06 },
      "palette-dark": { r: 1, g: 1, b: 1, a: 0.1 },
      "palette-clear": { r: 1, g: 1, b: 1, a: 0 },
    },
  });
  TokensCollection.set("ink", {
    id: "ink",
    name: "Ink",
    key: "ink",
    description: "",
    variableCollectionId: "component-colors",
    resolvedType: VariableType.Color,
    scopes: [],
    valuesByMode: { light: core, dark: core },
  });

  try {
    const css = (opacity: number, color = new ColorValue({ r: 0, g: 0, b: 0, a: 1 })) =>
      solidPaintColor({ type: PaintType.Solid, blendMode: "NORMAL", color, opacity, boundVariables: { color: alias } });
    expect(css(0.06)).toBe("var(--figma-ink-ink, rgba(0, 0, 0, 0.06))");
    expect(css(0.1, new ColorValue({ r: 1, g: 1, b: 1, a: 1 }))).toBe("var(--figma-ink-ink, rgba(255, 255, 255, 0.1))");

    expect(css(0, new ColorValue({ r: 1, g: 1, b: 1, a: 1 }))).toBe("var(--figma-ink-ink, rgba(255, 255, 255, 0))");
    expect(css(0)).toBe("color-mix(in srgb, var(--figma-ink-ink, #000000) 0%, transparent)");
    expect(css(0.5)).toBe("color-mix(in srgb, var(--figma-ink-ink, #000000) 50%, transparent)");
    expect(css(0.1)).toBe("color-mix(in srgb, var(--figma-ink-ink, #000000) 10%, transparent)");
  } finally {
    TokensCollection.clear();
  }
});
