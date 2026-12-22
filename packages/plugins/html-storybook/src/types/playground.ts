import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";

export type Playground = NonNullable<HtmlComponentDescription["playground"]>;

export type SerializedGroup = {
  variants: Record<string, { arg: string; options: Record<string, string[]> }>;
  texts: Record<string, string | null>;
  toggles?: Record<string, { arg: string; value: string }>;
};
export type PlaygroundControls = {
  args: Record<string, string | boolean>;
  argTypes: Record<string, object>;
  groups: Record<string, SerializedGroup>;
};
