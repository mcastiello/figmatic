import { HtmlCode } from "../types";
import { Figmatic, isTypedNode, NodesCollection, NodeType, PaintType, type ParsedNode } from "@mcastiello/figmatic";
import { ComponentRegistry } from "../component-registry";
import { readHtmlCode, writeHtmlCode } from "../utils/html-code";
import { InstanceParser } from "./instance-parser";
import { templateAttributeKey } from "../utils/source-template";

test("composes instance metadata into a registered tag, paint overrides, and nondefault enum attributes", async () => {
  const swatch = {
    id: "swatch",
    name: "Color Swatch",
    type: NodeType.Frame,
    fills: [{ type: PaintType.Solid, color: { r: 1, g: 0, b: 0, a: 1 } }],
  };
  const quiet = { id: "card-default", name: "Tone=Default", type: NodeType.Component, children: [swatch] };
  const loud = {
    id: "card-loud",
    name: "Tone=Loud & Clear",
    type: NodeType.Component,
    children: [{ ...swatch, id: "loud-swatch" }],
  };
  const placed = {
    id: "placed",
    name: "Preview Card",
    type: NodeType.Instance,
    componentId: quiet.id,
    componentProperties: {
      Tone: { type: "VARIANT", value: "Loud & Clear; Hover" },
      Caption: { type: "TEXT", value: "Caption override" },
    },
    explicitVariableModes: { palette: "dark" },
    children: [
      { ...swatch, id: "Iplaced;swatch", fills: [{ type: PaintType.Solid, color: { r: 0, g: 1, b: 0, a: 1 } }] },
    ],
    overrides: [{ id: "Iplaced;swatch", overriddenFields: ["fills"] }],
  };
  const components = [quiet, loud].map(({ id, name }) => [
    id,
    { name, key: id, description: "", componentSetId: "card" },
  ]);
  const fixture = {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "page",
          type: NodeType.Canvas,
          name: "Components",
          children: [
            { id: "card", name: "Tone Card", type: NodeType.ComponentSet, children: [quiet, loud] },
            placed,
            { id: "default", name: "Default Card", type: NodeType.Instance, componentId: quiet.id },
          ],
        },
      ],
    },
    components: Object.fromEntries(components),
    componentSets: { card: { name: "Tone Card", key: "card", description: "" } },
  };
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: jest.fn(async (url: string) =>
      url.includes("/variables/") ? { ok: false } : { ok: true, json: async () => fixture },
    ),
  });
  try {
    await Figmatic.load("instance-parser-fixture", "test-token", ["Components"]);
    const parser = new InstanceParser();
    const node = NodesCollection.get(placed.id);
    const defaultNode = NodesCollection.get("default");
    if (!isTypedNode(node, NodeType.Instance) || !isTypedNode(defaultNode, NodeType.Instance)) {
      throw new Error("Missing instance fixtures");
    }
    const parsed = await parser.parse(node);
    const getParsedNode = (id: string) => (id === node.id ? ({ definition: parsed } as ParsedNode) : undefined);
    expect(parsed.markup).toEqual({
      tag: "div",
      attributes: {
        class: parsed.styles.name,
        "data-figma-instance": "Preview Card",
        "data-figma-modes": "palette-dark",
      },
    });
    expect(readHtmlCode(parsed, HtmlCode.Instance)).toEqual({
      componentId: "card-default",
      variantLabel: "Tone=Default",
      variantProperties: [["Tone", "Loud & Clear; Hover"]],
    });

    const registry = new ComponentRegistry();
    const target = registry.get("card");
    expect(parser.describe(node, registry, getParsedNode)).toMatchObject({
      ownerId: "card",
      target,
      selections: new Map([["Tone", ["Loud & Clear"]]]),
    });
    const markup = parser.compose(node, registry, getParsedNode);
    expect(markup).toEqual({
      tag: "figmatic-tone-card",
      resolved: true,
      target,
      attributes: {
        "data-figma-instance": "Preview Card",
        "data-figma-paint-color-swatch-background": "#00ff00",
        "data-figma-variant-tone": "Loud & Clear",
        "data-figma-modes": "palette-dark",
      },
      variantBindings: new Map([
        [
          templateAttributeKey("figmatic-tone-card", "data-figma-variant-tone", "Loud &amp; Clear"),
          { child: target, enumName: "ToneCardToneValue", members: new Map([["Loud & Clear", "LoudClear"]]) },
        ],
      ]),
    });
    expect(parser.compose(node, registry, () => undefined)).toEqual(markup);
    expect(parser.compose(defaultNode, registry, getParsedNode).attributes).toEqual({
      "data-figma-instance": "Default Card",
    });
    writeHtmlCode(parsed, HtmlCode.Instance, {
      componentId: quiet.id,
      variantLabel: quiet.name,
      variantProperties: [],
    });
    expect(parser.compose(node, registry, getParsedNode).attributes).not.toHaveProperty("data-figma-variant-tone");
  } finally {
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
    Figmatic.clear();
  }
});
