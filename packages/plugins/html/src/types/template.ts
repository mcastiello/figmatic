import type { SvgPaintAttribute } from "./instance";

export type TemplateText = {
  label: string;
  value: string;
  target: "text" | "placeholder" | "value";
  nodeId?: string;
};

export type TemplateElement = {
  key: string;
  tag: string;
  attributes: Record<string, string>;
  styles: Record<string, string>;
  content: string;
  children: TemplateElement[];
  text?: TemplateText;
  textRuns?: { content: string; styles: Record<string, string> }[];
  instanceNodeId?: string;
  paintStyleId?: string;
  placeholderStyles?: Record<string, string>;
  svgPaintAttributes?: SvgPaintAttribute[];
};

export type TextControl = TemplateText & TextField & { id: string };

export type InstanceSlot = { id: string; nodeId: string; name: string };

export type StaticTemplateOutput = { html: string; css: string; texts: TextControl[][]; instances: InstanceSlot[][] };

export type TextField = { attribute: string; property: string };
