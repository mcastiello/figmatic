import {
  ColorValue,
  Figmatic,
  NodeType,
  NodesCollection,
  type ParsedNode,
  type VectorNode,
} from "@mcastiello/figmatic";
import { HtmlPlugin } from "..";
import { StaticTemplateParser } from "../parsers/static-template-parser";
import { TemplateParser } from "../parsers/template-parser";
import { VectorParser } from "./vector-parser";

describe("vector geometry export", () => {
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");

  afterEach(() => {
    Figmatic.clear();
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
  });

  test("exports region fills and stroke outlines as scaled SVG paths", async () => {
    const fillPath = "M 0 0 H 12 V 8 Z";
    const strokePath = "M -1 -1 H 13 V 9 Z";
    const file = {
      document: {
        id: "document",
        type: "DOCUMENT",
        children: [
          {
            id: "page",
            type: "CANVAS",
            children: [
              {
                id: "shape",
                name: "Path Sample",
                type: "COMPONENT",
                children: [
                  {
                    id: "vector",
                    type: "VECTOR",
                    size: { x: 12, y: 8 },
                    fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }],
                    strokes: [{ type: "SOLID", color: { r: 1, g: 0, b: 0, a: 1 } }],
                    fillGeometry: [{ path: fillPath, windingRule: "EVENODD", overrideID: 1 }],
                    strokeGeometry: [{ path: strokePath, windingRule: "NONZERO" }],
                    fillOverrideTable: { 1: { fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 1, a: 1 } }] } },
                  },
                ],
              },
            ],
          },
        ],
      },
      components: { shape: { name: "Path Sample", description: "" } },
    };
    const fetch = jest.fn().mockImplementation(async (url: string) => ({
      ok: !url.includes("/variables/"),
      json: async () => file,
    }));
    Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetch });
    await Figmatic.load("synthetic-vectors", "test-token", undefined, { geometry: "paths" });
    expect(NodesCollection.getByType(NodeType.Vector)).toHaveLength(1);
    Figmatic.registerExportPlugin(HtmlPlugin);
    const output = (await Figmatic.generateExport())["page/path-sample.ts"];
    expect(output).toContain('viewBox="0 0 12 8"');
    expect(output).toContain('preserveAspectRatio="none"');
    expect(output).toContain(`d="${fillPath}"`);
    expect(output).toContain(`d="${strokePath}"`);
    expect(output).toContain("fill: #0000ff;\n    fill-rule: evenodd;");
    expect(output).toContain("fill: #ff0000;\n    fill-rule: nonzero;");
    expect(output).toContain(
      "position: absolute;\n    inset: 0;\n    overflow: visible;\n    width: 100%;\n    height: 100%;",
    );
    expect(output).not.toContain(' style="');
  });

  test("shares vector geometry across variants with different path fills", async () => {
    const path = "M 0 0 H 12 V 8 Z";
    const parser = new VectorParser<NodeType.Vector>();
    const createVariant = async (id: string, color: ColorValue) => {
      const vector = {
        id,
        name: "Icon",
        type: NodeType.Vector,
        children: [],
        definition: {
          size: { x: 12, y: 8 },
          fills: [{ type: "SOLID", color }],
          fillGeometry: [{ path, windingRule: "NONZERO" }],
        },
      } as unknown as VectorNode;
      const definition = await parser.parse(vector);
      return TemplateParser.parse(vector, () => ({ definition }) as ParsedNode, jest.fn());
    };
    const variants = await Promise.all([
      createVariant("first", new ColorValue({ r: 1, g: 0, b: 0 })),
      createVariant("second", new ColorValue({ r: 0, g: 0, b: 1 })),
    ]);
    const { html, css } = StaticTemplateParser.parse("example-icon", variants);

    expect(html.match(/<svg /g)).toHaveLength(1);
    expect(html.match(/<path /g)).toHaveLength(1);
    expect(html).toContain(`d="${path}"`);
    expect(html).not.toContain(" style=");
    expect(css).toContain("fill: #ff0000;");
    expect(css).toContain("fill: #0000ff;");
  });
});
