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
