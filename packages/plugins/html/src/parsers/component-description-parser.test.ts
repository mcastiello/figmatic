import { LayoutSizing, NodeType, type ComponentNode, type TextNode } from "@mcastiello/figmatic";
import { ComponentRegistry } from "../component-registry";
import type { ComponentSource } from "../types";
import { ComponentDescriptionParser } from "./component-description-parser";

test("describes the editable text and authored fill dimensions of the mounted component", () => {
  const caption = {
    id: "caption",
    type: NodeType.Text,
    name: "Caption",
    content: "Try it now",
    children: [],
    definition: {},
  } as unknown as TextNode;
  const variant = {
    id: "panel",
    type: NodeType.Component,
    name: "Promo Panel",
    children: [caption],
    definition: { size: { x: 320, y: 80 }, layoutSizingHorizontal: LayoutSizing.Fill },
  } as unknown as ComponentNode;
  const source: ComponentSource = {
    definition: { name: "Promo Panel", nodeId: variant.id, description: "", variants: [] },
    variantNodes: [variant],
  };
  const registry = new ComponentRegistry(undefined, undefined, "example");
  const description = new ComponentDescriptionParser(registry, () => undefined).parse(source);

  expect(description.className).toBe("PromoPanel");
  expect(description.playground?.root).toBe(description.tagName);
  expect(description.variants).toEqual([
    {
      name: "Default",
      selections: {},
      texts: [
        { id: expect.any(String), attribute: "data-caption", label: "Caption", value: "Try it now", target: "text" },
      ],
      size: { width: 320, height: 80 },
      fillSize: { width: 320, height: undefined },
    },
  ]);
  expect(description.playground?.components[description.tagName].variants[0].texts).toEqual(
    description.variants[0].texts,
  );
});

test("uses resting text and input values in CSS-state visuals", () => {
  const text = (id: string, name: string, content: string): TextNode =>
    ({ id, name, content, type: NodeType.Text, children: [], definition: {} }) as unknown as TextNode;
  const row = (id: string, name: string, label: string, value: string): ComponentNode =>
    ({
      id,
      name,
      type: NodeType.Component,
      children: [text(id + "-label", "Label", label), text(id + "-value", "Input text", value)],
      definition: {},
    }) as unknown as ComponentNode;
  const variants = [
    row("regular", "Mode=Regular, State=Default", "Resting caption", "Resting entry"),
    row("hover", "Mode=Regular, State=Hover", "Hover caption", "Hover entry"),
    row("compact", "Mode=Compact, State=Default", "Compact caption", "Compact entry"),
    row("wide-hover", "Mode=Wide, State=Hover", "Wide hover caption", "Wide hover entry"),
  ];
  const source: ComponentSource = {
    definition: {
      name: "Field",
      nodeId: "field-set",
      description: "Input",
      variants: variants.map(({ id, name }) => ({ nodeId: id, name: name ?? "", description: "" })),
    },
    variantNodes: variants,
  };
  const registry = new ComponentRegistry(undefined, undefined, "example");
  const description = new ComponentDescriptionParser(registry, () => undefined).parse(source);
  const [resting, hover, compact, wide] = description.variants;

  expect(hover.selections).toEqual(resting.selections);
  expect(hover.visual).toBe(1);
  expect(hover.texts).toEqual(resting.texts);
  expect(resting.texts.map(({ target, value }) => [target, value])).toEqual([
    ["text", "Resting caption"],
    ["value", "Resting entry"],
  ]);
  expect(compact.texts.map(({ value }) => value)).toEqual(["Compact caption", "Compact entry"]);
  expect(wide.texts.map(({ value }) => value)).toEqual(["", ""]);

  const playground = description.playground?.components[description.tagName].variants;
  expect(playground?.[1]).toMatchObject({
    cssState: true,
    texts: [
      { target: "text", value: "" },
      { target: "value", value: "" },
    ],
  });
  expect(playground?.[3]).toMatchObject({
    selections: { Mode: ["Wide"] },
    cssState: true,
    texts: [
      { target: "text", value: "" },
      { target: "value", value: "" },
    ],
  });
});
