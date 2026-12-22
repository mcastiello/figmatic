import type { FigmaComponent, FigmaNode, NodeType, ParsedNode } from "@mcastiello/figmatic";
import type { ComponentParser } from "../nodes/component-parser";
import type { InstanceParser } from "../nodes/instance-parser";

export type ComponentTarget = {
  id: string;
  name: string;
  module: string;
  tag: string;
  className: string;
  isSet: boolean;
  pageName?: string;
  displayName?: string;
};

export type ComponentSource = {
  definition: Pick<FigmaComponent["definition"], "nodeId" | "name" | "description" | "variants">;
  variantNodes: FigmaNode[];
};

export type ParsedNodeLookup = (id: string) => ParsedNode | undefined;

export type PreparedComponent = ReturnType<ComponentParser["prepare"]>;

export type VariantChoices = ReturnType<ComponentParser["readChoices"]>;

export type HtmlAssemblyParsers = {
  [NodeType.Component]: ComponentParser<NodeType.Component>;
  [NodeType.ComponentSet]: ComponentParser<NodeType.ComponentSet>;
  [NodeType.Instance]: InstanceParser;
};

export type HtmlExportOptions = {
  /** The package.json import relative to each generated component module. */
  packageJsonImport?: string;
  /** Prefix for generated custom-element tags. Defaults to "figmatic". */
  tagPrefix?: string;
  /** Name or ID of the Figma variable collection that supplies theme names. */
  tokenThemeCollection?: string;
  /** Literal separator between simultaneous Figma variant values. Defaults to ";". */
  variantSeparator?: string;
  /** Preferred initial value of each variant type. Defaults to "Default". */
  defaultVariant?: string;
};
