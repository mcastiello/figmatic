import type { SvgPaintAttribute } from "./instance";

export type TemplateText = {
  label: string;
  value: string;
  target: "text" | "placeholder" | "value";
  nodeId?: string;
};

export type TextRun = { length: number; styles: Record<string, string> };

export type TemplateElement = {
  key: string;
  name?: string;
  placementKey?: string;
  tag: string;
  attributes: Record<string, string>;
  styles: Record<string, string>;
  content: string;
  children: TemplateElement[];
  text?: TemplateText;
  placeholderText?: TemplateText;
  textRuns?: TextRun[];
  instanceNodeId?: string;
  paintStyleId?: string;
  placeholderStyles?: Record<string, string>;
  placeholderShownStyles?: Record<string, string>;
  svgPaintAttributes?: SvgPaintAttribute[];
};

export type TextControl = TemplateText & TextField & { id: string; runs?: readonly TextRun[] };

export type InstanceSlot = { id: string; nodeId: string; name: string };

export type InstanceAttributes = { tag: string; attributes: Readonly<Record<string, string>> };
export type VariantStateSelector = { baseline: number; index: number; selector: string };

export type StaticTemplateOutput = {
  html: string;
  css: string;
  visualCss?: string;
  texts: TextControl[][];
  instances: InstanceSlot[][];
  hasInput?: true;
  tracksVariantState?: true;
  instanceAttributes?: Readonly<Record<number, Readonly<Record<string, InstanceAttributes>>>>;
};

export type TextField = { attribute: string; property: string };
