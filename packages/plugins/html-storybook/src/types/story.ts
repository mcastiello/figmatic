import type { NodeType, ParsedComponent } from "@mcastiello/figmatic";
import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";
import type { StorybookComponentParser } from "../parsers/storybook-parser";
import type { StoryCode } from "./story-code";

export type ParsedStory = ParsedComponent & {
  name: string;
  code: Record<StoryCode, string[]>;
};

export type StoryNodeType = NodeType.Component | NodeType.ComponentSet;

export type StoryVariant = HtmlComponentDescription["variants"][number];

export type StorybookParsers = {
  [NodeType.Component]: StorybookComponentParser<NodeType.Component>;
  [NodeType.ComponentSet]: StorybookComponentParser<NodeType.ComponentSet>;
};
