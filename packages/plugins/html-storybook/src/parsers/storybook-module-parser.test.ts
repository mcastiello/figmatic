import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";
import { StoryCode } from "../types";
import { prepareStorybook, StorybookModuleParser } from "./storybook-module-parser";

const description: HtmlComponentDescription = {
  name: "Toolbar",
  pageName: "Navigation",
  displayName: "Toolbar (v1)",
  module: "navigation\\toolbar-v1.ts",
  className: "Toolbar",
  tagName: "figmatic-toolbar-v1",
  background: { "background-color": "var(--canvas)" },
  backgroundModes: "dark",
  variants: [],
};

test("prepares keyed source sections for the module location, background, and fallback variant", () => {
  const parsed = new StorybookModuleParser().parse(description);

  expect(parsed.name).toBe("navigation/toolbar-v1.stories.js");
  expect(parsed.code[StoryCode.Imports]).toContain('import { Toolbar as $Component } from "./toolbar-v1.js";');
  expect(parsed.code[StoryCode.Metadata].join("\n")).toContain('title: "Navigation/Toolbar (v1)"');
  expect(parsed.code[StoryCode.Background].join("\n")).toContain('const $backgroundModes = "dark";');
  expect(parsed.code[StoryCode.Playground]).toContain("  render: withBackground(renderPlayground),");
  expect(parsed.code[StoryCode.Visuals]).toContain("  render: withBackground(renderVisual(0)),");
  expect(prepareStorybook(description)).toEqual(parsed);
});
