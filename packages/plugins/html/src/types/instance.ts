import type { FigmaNode } from "@mcastiello/figmatic";
import type { ComponentTarget } from "./component";
import type { CssRules } from "./styles";

export type PaintProperty = "background" | "color";

export type InstanceVariantBinding = {
  child: ComponentTarget;
  enumName: string;
  members: ReadonlyMap<string, string>;
};

export type InstanceTag = {
  tag: string;
  attributes: Record<string, string>;
  resolved?: boolean;
};

export type SvgPaintProperty = "fill" | "stroke";

export type SvgPaintAttribute = {
  layer: string;
  attribute: string;
  property: SvgPaintProperty;
  sourceId: string;
};

export type InstanceStyleDelta = { rules: CssRules; part?: string; svgSource?: string };

export type InstanceStyleRule = {
  path: readonly string[];
  declarations: readonly string[];
  part?: string;
  svgSource?: string;
  modeGuard?: string;
};

export type InstanceOverride = {
  source: FigmaNode;
  override: FigmaNode;
  path: readonly string[];
  fields: readonly string[];
  root?: boolean;
};

export type InstancePaint = {
  layer: string;
  background?: string;
  color?: string;
};
