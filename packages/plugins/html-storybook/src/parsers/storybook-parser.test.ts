import { NodeType, type ParsedComponent } from "@mcastiello/figmatic";
import { createHtmlParsers } from "@mcastiello/figmatic-html-plugin";
import { ComponentNode } from "../../../../figmatic/src/nodes/component";
import { StoryCode } from "../types";
import { StorybookComponentParser } from "./storybook-parser";

test("delegates the Figma node to the matching layout parser and prepares story code from the component description", async () => {
  const component = new ComponentNode({ id: "card", type: NodeType.Component, name: "Card" });
  const structuralParser = createHtmlParsers()[NodeType.Component];
  const layout: ParsedComponent = { markup: { tag: "article" }, styles: { name: "card", rules: { display: "flex" } } };
  const parseLayout = jest.spyOn(structuralParser, "parse").mockResolvedValue(layout);
  const parser = new StorybookComponentParser<NodeType.Component>(structuralParser);

  await expect(parser.parse(component)).resolves.toBe(layout);
  expect(parseLayout).toHaveBeenCalledWith(component);

  const story = parser.prepare({
    name: "Card",
    module: "cards/card.ts",
    className: "Card",
    tagName: "figmatic-card",
    variants: [],
  });
  expect(story.name).toBe("cards/card.stories.js");
  expect(story.code[StoryCode.Metadata].join("\n")).toContain('id: "figmatic-card"');
  expect(story.code[StoryCode.Visuals]).toContain("export const VisualDefault = {");
});
