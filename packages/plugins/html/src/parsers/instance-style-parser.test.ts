import type { InstanceOverride } from "../types";
import {
  ColorValue,
  EffectType,
  LayoutMode,
  LayoutPositioning,
  LayoutSizing,
  NodeType,
  PaintType,
  TokensCollection,
  VariableType,
  type FigmaNode,
  type ParsedComponent,
  type ParsedNode,
} from "@mcastiello/figmatic";

import { InstanceStyleParser } from "./instance-style-parser";

const noParsedNode = () => undefined;
const noGraphics = { hasGraphic: () => false };
const red = { type: PaintType.Solid, color: new ColorValue({ r: 1, g: 0, b: 0, a: 1 }) };
const blue = { type: PaintType.Solid, color: new ColorValue({ r: 0, g: 0, b: 1, a: 1 }) };

function node(id: string, type: NodeType, definition: Record<string, unknown> = {}, parent?: FigmaNode): FigmaNode {
  return { id, type, definition, parent, children: [] } as unknown as FigmaNode;
}

function parsed(definition: ParsedComponent): ParsedNode {
  return { definition } as ParsedNode;
}

function entry(source: FigmaNode, override: FigmaNode, fields: string[], root = false): InstanceOverride {
  return { source, override, fields, path: [source.id], root };
}

afterEach(() => TokensCollection.clear());

test("retains variable-backed appearance without copying incidental auto-layout measurements", () => {
  TokensCollection.set("alpha", {
    id: "alpha",
    name: "Opacity",
    key: "alpha",
    description: "",
    scopes: [],
    resolvedType: VariableType.Float,
    variableCollectionId: "library",
    valuesByMode: { primary: 0.4 },
  });
  const row = node("row", NodeType.Frame, { layoutMode: LayoutMode.Horizontal });
  const source = node("layer", NodeType.Rectangle, { size: { x: 100, y: 20 } }, row);
  const override = node(
    "override",
    NodeType.Rectangle,
    {
      size: { x: 75, y: 50 },
      opacity: 0.4,
      boundVariables: { opacity: { id: "alpha", type: "VARIABLE_ALIAS" } },
    },
    row,
  );

  expect(
    InstanceStyleParser.layerDeltas(entry(source, override, ["boundVariables"]), noParsedNode, new Map(), noGraphics),
  ).toEqual([{ rules: { opacity: "var(--figma-opacity-alpha, 0.4)" } }]);
});

test("reuses placement and typography parsing and resets removed text effects", () => {
  const parent = node("parent", NodeType.Frame, { size: { x: 100, y: 40 } });
  const source = node(
    "label",
    NodeType.Text,
    {
      size: { x: 100, y: 20 },
      relativeTransform: [
        [1, 0, 0],
        [0, 1, 8],
      ],
      effects: [{ type: EffectType.DropShadow, color: red.color, offset: { x: 1, y: 2 }, radius: 4 }],
      style: { fontSize: 12, fontWeight: 400 },
    },
    parent,
  );
  const override = node(
    "override",
    NodeType.Text,
    {
      size: { x: 80, y: 20 },
      relativeTransform: [
        [1, 0, 16],
        [0, 1, 8],
      ],
      effects: [],
      style: { fontSize: 16, fontWeight: 700 },
    },
    parent,
  );

  expect(
    InstanceStyleParser.layerDeltas(
      entry(source, override, ["size", "relativeTransform", "effects", "style"]),
      noParsedNode,
      new Map(),
      noGraphics,
    ),
  ).toEqual([
    { rules: { width: "5rem", left: "1rem", "font-size": "1rem", "font-weight": "700", "text-shadow": "unset" } },
  ]);
});

test("keeps authored host sizing outside the internal root override", () => {
  const source = node("component", NodeType.Component, {
    size: { x: 160, y: 40 },
    layoutMode: LayoutMode.Horizontal,
    paddingLeft: 8,
    paddingRight: 8,
    effects: [{ type: EffectType.LayerBlur, radius: 4 }],
  });
  const override = node("instance", NodeType.Instance, {
    size: { x: 120, y: 20 },
    layoutMode: LayoutMode.Horizontal,
    paddingLeft: 20,
    paddingRight: 8,
    effects: [],
  });

  expect(
    InstanceStyleParser.layerDeltas(
      entry(source, override, ["size", "paddingLeft", "effects"], true),
      noParsedNode,
      new Map(),
      noGraphics,
    ),
  ).toEqual([{ rules: { padding: "0rem 0.5rem 0rem 1.25rem", filter: "unset" } }]);
});

test("resets a previous background shorthand before applying fill and supports visibility overrides", () => {
  const source = node("layer", NodeType.Rectangle, { size: { x: 20, y: 40 } });
  const override = node("override", NodeType.Rectangle, { size: { x: 20, y: 40 }, visible: false });
  const getParsedNode = (id: string) =>
    parsed({
      markup: { tag: "div" },
      styles: {
        name: id,
        rules: id === source.id ? { background: "center / cover #ffffff" } : { "background-color": "#ff0000" },
      },
    });
  const change = entry(source, override, ["fills", "visible"]);
  const rules = InstanceStyleParser.layerDeltas(change, getParsedNode, new Map(), noGraphics);

  expect(rules).toEqual([{ rules: { background: "unset", "background-color": "#ff0000", display: "none" } }]);
  expect(Object.keys(rules[0].rules)).toEqual(["background", "background-color", "display"]);
  expect(
    InstanceStyleParser.layerDeltas(change, getParsedNode, new Map(), { ...noGraphics, delegatedFill: true }),
  ).toEqual([{ rules: { display: "none" } }]);
});

test("reveals source block layers with their normal display type", () => {
  const hidden = node("hidden", NodeType.Frame, { visible: false });
  const revealed = node("revealed", NodeType.Frame, { visible: true });
  expect(
    InstanceStyleParser.layerDeltas(entry(hidden, revealed, ["visible"]), noParsedNode, new Map(), noGraphics),
  ).toEqual([{ rules: { display: "block" } }]);
});

test("keeps delegated SVG fill attributes independent from CSS stroke path deltas", () => {
  const source = node("vector", NodeType.Vector);
  const override = node("instance", NodeType.Vector);
  const lookup = (id: string) =>
    parsed({
      markup: { tag: "div" },
      styles: { name: id, rules: {} },
      code: {
        vector: [
          JSON.stringify({
            children: [
              { key: "fill-0-0", styles: { fill: id === source.id ? "red" : "blue" } },
              { key: "stroke-0-0", styles: { fill: id === source.id ? "black" : "white" } },
            ],
          }),
        ],
      },
    });
  const change = entry(source, override, ["fills", "strokes"]);

  expect(InstanceStyleParser.layerDeltas(change, lookup, new Map(), { ...noGraphics, delegatedFill: true })).toEqual([
    { part: "stroke-0-0", rules: { fill: "white" } },
  ]);
});

test("keeps positioned SVG wrappers separate from paints baked inside a graphic", () => {
  const frame = node("frame", NodeType.Frame, { size: { x: 100, y: 80 } });
  const source = node(
    "graphic",
    NodeType.Rectangle,
    {
      size: { x: 20, y: 20 },
      relativeTransform: [
        [1, 0, 0],
        [0, 1, 0],
      ],
      styles: {},
      fills: [red],
    },
    frame,
  );
  const override = node(
    "override",
    NodeType.Rectangle,
    {
      size: { x: 32, y: 20 },
      relativeTransform: [
        [1, 0, 16],
        [0, 1, 0],
      ],
      styles: {},
      fills: [blue],
    },
    frame,
  );
  const change = entry(source, override, ["size", "relativeTransform", "fills"]);
  const options = { hasGraphic: () => true };
  const paint = { svgSource: source.id, rules: { fill: "#0000ff", "fill-opacity": "1" } };

  expect(InstanceStyleParser.layerDeltas(change, noParsedNode, new Map(), options)).toEqual([paint]);
  expect(
    InstanceStyleParser.layerDeltas(change, noParsedNode, new Map(), { ...options, hasGraphicRoot: () => true }),
  ).toEqual([paint, { rules: { width: "2rem", left: "1rem" } }]);
});

test("reflows immediate clone layers for an authored parent layout change without resizing ordinary text", () => {
  const size = { x: 32, y: 20 };
  const fills = node("fill", NodeType.Rectangle, { size, layoutSizingHorizontal: LayoutSizing.Fill });
  const absolute = node("positioned", NodeType.Rectangle, {
    size,
    layoutPositioning: LayoutPositioning.Absolute,
    relativeTransform: [
      [1, 0, 8],
      [0, 1, 4],
    ],
  });
  const text = node("label", NodeType.Text, { size: { x: 30, y: 10 } });
  const nested = node("nested", NodeType.Component, { layoutMode: LayoutMode.Horizontal });
  Object.assign(nested, { children: [fills, absolute, text] });

  const fixed = node("Iinstance;fill", NodeType.Rectangle, { size, layoutSizingHorizontal: LayoutSizing.Fixed });
  const relative = node("Iinstance;positioned", NodeType.Rectangle, { size });
  const measuredText = node("Iinstance;label", NodeType.Text, { size: { x: 90, y: 10 } });
  const snapshot = node("instance", NodeType.Instance, { layoutMode: LayoutMode.Vertical });
  Object.assign(snapshot, { overrides: [fixed, relative, measuredText] });

  expect(InstanceStyleParser.childPlacementDeltas(entry(nested, snapshot, ["layoutMode"], true))).toEqual([
    {
      layer: "fill",
      rules: { flex: "unset", "flex-shrink": "0", "min-width": "unset", width: "2rem" },
    },
    {
      layer: "positioned",
      rules: { position: "relative", left: "unset", top: "unset", "flex-shrink": "0" },
    },
  ]);
  expect(InstanceStyleParser.childPlacementDeltas(entry(nested, snapshot, ["fills"], true))).toEqual([]);
});

test("maps inherited paint style IDs to token-bearing CSS", () => {
  const source = node("layer", NodeType.Rectangle, { styles: { fill: "first" }, fills: [red] });
  const override = node("override", NodeType.Rectangle, { styles: { fill: "second" }, fills: [red] });
  const styleTokens = new Map([
    ["first", new Map([["background", "--figma-first-paint"]])],
    ["second", new Map([["background", "--figma-second-paint"]])],
  ]);

  expect(
    InstanceStyleParser.layerDeltas(
      entry(source, override, ["inheritFillStyleId"]),
      noParsedNode,
      styleTokens,
      noGraphics,
    ),
  ).toEqual([{ rules: { background: "var(--figma-second-paint, #ff0000)" } }]);
});
