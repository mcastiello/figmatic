import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";

export type Playground = NonNullable<HtmlComponentDescription["playground"]>;

export type SerializedGroup = {
  variants: Record<string, { arg: string; options: Record<string, string[]> }>;
  texts: Record<string, string | null>;
};
export type PlaygroundControls = {
  args: Record<string, string>;
  argTypes: Record<string, object>;
  groups: Record<string, SerializedGroup>;
};
