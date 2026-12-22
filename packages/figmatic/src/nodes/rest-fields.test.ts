import { EllipseNode } from "./ellipse";
import { FrameNode } from "./frame";
import { TextNode } from "./text";
import { NodeType, type EllipseNodeData, type FrameNodeData, type TextNodeData } from "../types";
import { ColorValue } from "../resources/parse/color";

test("maps frame layout, stroke, interactions, and nested bindings in the definition", () => {
  const properties = {
    scrollBehavior: "STICKY_SCROLLS",
    absoluteRenderBounds: null,
    layoutGrow: 0,
    background: [
      {
        type: "GRADIENT_LINEAR",
        blendMode: "NORMAL",
        gradientHandlePositions: [{ x: 0, y: 1 }],
        gradientStops: [{ color: { r: 0, g: 0, b: 0, a: 1 }, position: 0 }],
        interpolationHueMethod: "SHORTER",
      },
    ],
    strokeDashes: [4, 2, 1, 2],
    complexStrokeProperties: { strokeType: "BASIC" },
    boundVariables: {
      individualStrokeWeights: { BORDER_TOP_WEIGHT: { type: "VARIABLE_ALIAS", id: "stroke-token" } },
      size: { x: { type: "VARIABLE_ALIAS", id: "width-token" } },
    },
    interactions: [{ trigger: { type: "ON_CLICK" }, actions: [null] }],
  } satisfies Partial<FrameNodeData> & Pick<FrameNode["definition"], "scrollBehavior" | "boundVariables">;

  const node = new FrameNode({ id: "synthetic-frame", name: "Frame", type: NodeType.Frame, ...properties });

  const { background, ...otherProperties } = properties;
  expect(node.definition).toMatchObject(otherProperties);
  const paint = node.definition.background?.[0];
  expect(paint?.type).toBe("GRADIENT_LINEAR");
  if (paint?.type === "GRADIENT_LINEAR") {
    expect(paint.gradientStops[0].color).toBeInstanceOf(ColorValue);
    expect(paint.gradientStops[0].color.hex).toBe("#000000");
  }
  expect(JSON.stringify(node.definition.background)).toBe(JSON.stringify(background));
});

test("maps text layout metadata and per-line indentation", () => {
  const properties = {
    characters: "First\nSecond",
    layoutVersion: 4,
    lineIndentations: [0, 2],
    styleOverrideTable: { 1: { inheritTextStyleId: "synthetic-style" } },
    absoluteRenderBounds: null,
  } satisfies Partial<TextNodeData>;

  const node = new TextNode({ id: "synthetic-text", name: "Text", type: NodeType.Text, ...properties });

  expect(node.content).toBe(properties.characters);
  expect(node.definition).toMatchObject(properties);
});

test("maps an ellipse aspect ratio", () => {
  const properties = { preserveRatio: true, targetAspectRatio: { x: 2, y: 1 } } satisfies Partial<EllipseNodeData>;
  const node = new EllipseNode({ id: "synthetic-ellipse", name: "Ellipse", type: NodeType.Ellipse, ...properties });

  expect(node.definition).toMatchObject(properties);
});
