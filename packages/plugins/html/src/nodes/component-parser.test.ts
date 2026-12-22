import { NodesCollection, NodeType, type ComponentNode, type ComponentSetNode } from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import { readHtmlCode } from "../utils/html-code";
import { ComponentParser } from "./component-parser";

afterEach(() => NodesCollection.clear());

test("preserves authored choices and removes a dimension used only for pseudo states", async () => {
  const componentPropertyDefinitions = {
    Emphasis: { type: "VARIANT", defaultValue: "Strong", variantOptions: ["Subtle", "Strong"] },
    Interaction: { type: "VARIANT", defaultValue: "Default", variantOptions: ["Default", "Hover"] },
  };
  const set = {
    id: "card",
    type: NodeType.ComponentSet,
    name: "Card",
    definition: { componentPropertyDefinitions },
  } as unknown as ComponentSetNode;
  const normal = {
    id: "normal",
    type: NodeType.Component,
    name: "Emphasis=Subtle, Interaction=Default",
    definition: {},
  } as ComponentNode;
  const hovered = {
    id: "hovered",
    type: NodeType.Component,
    name: "Emphasis=Strong, Interaction=Hover",
    definition: {},
  } as ComponentNode;
  NodesCollection.set(set.id, set);
  const parser = new ComponentParser<NodeType.ComponentSet>();
  const parsed = await parser.parse(set);

  expect(readHtmlCode(parsed, HtmlCode.Component)).toEqual({
    label: "Card",
    properties: [
      { type: "Emphasis", options: ["Subtle", "Strong"] },
      { type: "Interaction", options: ["Default", "Hover"] },
    ],
  });
  const choices = parser.readChoices(
    { definition: { name: "Card", nodeId: set.id, description: "", variants: [] }, variantNodes: [normal, hovered] },
    true,
    ";",
    "Default",
    () => undefined,
  );
  expect(choices.dimensions).toEqual(new Map([["Emphasis", new Set(["Subtle", "Strong"])]]));
  expect(choices.defaults).toEqual(new Map([["Emphasis", ["Subtle"]]]));
  expect(choices.variantAttributes).toEqual(new Map([["Emphasis", "data-figma-variant-emphasis"]]));
  expect(choices.rows[1]).toMatchObject({
    values: new Map([["Emphasis", ["Strong"]]]),
    pseudoClasses: ["hover"],
  });
});
