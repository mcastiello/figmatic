import { ColorValue, NodeType, PaintType, TokensCollection, VariableType, type FigmaNode } from "@mcastiello/figmatic";
import { GraphicExportParser } from "./graphic-export-parser";

test("binds saved paint and uses scope-qualified attributes for editable SVG fills", () => {
  const sourceLayer = {
    id: "icon",
    type: NodeType.Rectangle,
    name: "Status Icon",
    definition: {
      styles: { fill: "foreground" },
      fills: [{ type: PaintType.Solid, color: new ColorValue({ r: 1, g: 0, b: 0, a: 1 }) }],
    },
  } as unknown as FigmaNode;
  const references = new Map([["foreground", new Map([["color", "--status-foreground"]])]]);
  const svg = GraphicExportParser.prepare(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#f00" stroke="black"/></svg>',
    sourceLayer,
    references,
    "status",
  );

  expect(svg).toMatchObject({
    tag: "svg",
    attributes: { "data-figma-export-svg": "", "aria-hidden": "true", focusable: "false" },
    children: [{ attributes: { fill: "var(--status-foreground, #f00)", stroke: "black" } }],
  });
  if (!svg) throw new Error("Missing prepared SVG");
  expect(GraphicExportParser.fillBindings(svg)).toEqual([
    { layer: "svg:status", attribute: "data-figma-svg-status-fill", property: "fill", sourceId: "icon" },
  ]);
});

test("restores theme references for named SVG paints emitted by Figma", () => {
  const colors = [
    ["price-ink", "black", { r: 0, g: 0, b: 0 }],
    ["pill-background", "white", { r: 1, g: 1, b: 1 }],
    ["accent-ink", "rebeccapurple", { r: 0.4, g: 0.2, b: 0.6 }],
  ] as const;
  const fills = colors.map(([id, , color]) => ({
    type: PaintType.Solid,
    color: new ColorValue(color),
    boundVariables: { color: { type: "VARIABLE_ALIAS", id } },
  }));
  const sourceLayer = {
    id: "quote-details",
    type: NodeType.Vector,
    name: "Quote details",
    definition: { fills },
  } as unknown as FigmaNode;

  for (const [id] of colors) {
    TokensCollection.set(id, {
      id,
      key: id,
      name: id,
      description: "",
      scopes: [],
      resolvedType: VariableType.Color,
      variableCollectionId: "quote",
      valuesByMode: {},
    });
  }

  try {
    const svg = GraphicExportParser.prepare(
      '<svg xmlns="http://www.w3.org/2000/svg"><path fill="black"/>\n' +
        '<path fill="white" fill-opacity="0.35"/><path fill="rebeccapurple"/>\n' +
        '<path fill="rgba(255,255,255,0.5)"/><path fill="currentColor"/><path fill="constructor"/></svg>',
      sourceLayer,
      new Map(),
    );

    expect(svg?.children.map(({ attributes }) => attributes.fill)).toEqual([
      "var(--figma-price-ink-price_2d_ink, black)",
      "var(--figma-pill-background-pill_2d_background, white)",
      "var(--figma-accent-ink-accent_2d_ink, rebeccapurple)",
      "rgba(255,255,255,0.5)",
      "currentColor",
      "constructor",
    ]);
    expect(svg?.children[1].attributes["fill-opacity"]).toBe("0.35");
  } finally {
    for (const [id] of colors) TokensCollection.delete(id);
  }
});

test("matches explicit and default SVG fills with their visible Figma paints", () => {
  const paint = { type: PaintType.Solid, color: new ColorValue({ r: 1, g: 0, b: 0 }) };
  const black = { type: PaintType.Solid, color: new ColorValue({ r: 0, g: 0, b: 0 }) };
  const sourceLayer = {
    id: "colored-icon",
    type: NodeType.Vector,
    name: "Colored icon",
    definition: {
      styles: { fill: "accent" },
      fills: [{ ...paint, visible: false }, { ...paint, opacity: 0 }, paint, black],
    },
  } as unknown as FigmaNode;
  const references = new Map([["accent", new Map([["color", "--icon-accent"]])]]);
  const svg = GraphicExportParser.prepare(
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="rgb(255, 0, 0)"/>' +
      '<path fill="hsl(0, 100%, 50%)"/><path fill="rgba(255, 0, 0, 0.5)"/>' +
      '<path/><g fill="currentColor"><path/></g></svg>',
    sourceLayer,
    references,
  );

  expect(svg?.children.map(({ attributes }) => attributes.fill)).toEqual([
    "var(--icon-accent, rgb(255, 0, 0))",
    "var(--icon-accent, hsl(0, 100%, 50%))",
    "rgba(255, 0, 0, 0.5)",
    "var(--icon-accent, #000000)",
    "currentColor",
  ]);
  expect(svg?.children[4].children[0].attributes.fill).toBeUndefined();
});

test("removes only SVG opacity already supplied by a resolved paint token", () => {
  const black = { r: 0, g: 0, b: 0 };
  const white = { r: 1, g: 1, b: 1 };
  const red = { r: 1, g: 0, b: 0 };
  const blue = { r: 0, g: 0, b: 1 };
  const tokens = [
    { id: "inset", light: { ...black, a: 0.06 }, dark: { ...white, a: 0.12 } },
    { id: "border", light: { ...white, a: 0.4 }, dark: { ...black, a: 0.8 } },
    { id: "independent", light: { ...red, a: 1 }, dark: { ...white, a: 1 } },
  ];
  for (const { id, light, dark } of tokens) {
    TokensCollection.set(id, {
      id,
      key: id,
      name: id,
      description: "",
      scopes: [],
      resolvedType: VariableType.Color,
      variableCollectionId: "quote",
      valuesByMode: { light, dark },
    });
  }

  const sourceLayer = {
    id: "inset",
    type: NodeType.Vector,
    name: "Quote inset",
    definition: {
      fills: [
        {
          type: PaintType.Solid,
          color: new ColorValue(black),
          opacity: 0.05999999865889549,
          boundVariables: { color: { type: "VARIABLE_ALIAS", id: "inset" } },
        },
        {
          type: PaintType.Solid,
          color: new ColorValue(red),
          opacity: 0.4,
          boundVariables: { color: { type: "VARIABLE_ALIAS", id: "independent" } },
        },
        {
          type: PaintType.Solid,
          color: new ColorValue(blue),
          opacity: 0.4,
          boundVariables: { color: { type: "VARIABLE_ALIAS", id: "unloaded" } },
        },
      ],
      strokes: [{ type: PaintType.Solid, color: new ColorValue(white), opacity: 0.4 }],
      boundVariables: { strokes: [{ type: "VARIABLE_ALIAS", id: "border" }] },
    },
  } as unknown as FigmaNode;

  try {
    const svg = GraphicExportParser.prepare(
      '<svg xmlns="http://www.w3.org/2000/svg">\n' +
        '<path fill="black" fill-opacity="0.06" stroke="white" stroke-opacity="40%" opacity="0.8"/>\n' +
        '<path fill="black" fill-opacity="0.25" stroke="white" stroke-opacity="0.5"/>\n' +
        '<path fill="red" fill-opacity="0.4"/><path fill="blue" fill-opacity="0.4"/></svg>',
      sourceLayer,
      new Map(),
    );

    expect(svg?.children[0].attributes).toMatchObject({
      fill: "var(--figma-inset-inset, rgba(0, 0, 0, 0.06))",
      stroke: "var(--figma-border-border, rgba(255, 255, 255, 0.4))",
      opacity: "0.8",
    });
    expect(svg?.children[0].attributes["fill-opacity"]).toBeUndefined();
    expect(svg?.children[0].attributes["stroke-opacity"]).toBeUndefined();
    expect(svg?.children[1].attributes).toMatchObject({
      fill: "var(--figma-inset-inset, black)",
      stroke: "var(--figma-border-border, white)",
      "fill-opacity": "0.25",
      "stroke-opacity": "0.5",
    });
    expect(svg?.children[2].attributes).toMatchObject({
      fill: "var(--figma-independent-independent, red)",
      "fill-opacity": "0.4",
    });
    expect(svg?.children[3].attributes).toMatchObject({ fill: "blue", "fill-opacity": "0.4" });
  } finally {
    for (const { id } of tokens) TokensCollection.delete(id);
  }
});
