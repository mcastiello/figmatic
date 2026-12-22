import { NodeType, type ExportPlugin } from "@mcastiello/figmatic";
import type { HtmlExportOptions } from "./types";
import { NodeParser } from "./nodes/node-parser";
import { ComponentParser } from "./nodes/component-parser";
import { InstanceParser } from "./nodes/instance-parser";
import { HtmlProcessor } from "./processor";
import { TextParser } from "./nodes/text-parser";
import { VectorParser } from "./nodes/vector-parser";

export { HtmlProcessor };
export { matchVariantIndex } from "./utils/variant-selection";
export type { HtmlExportOptions };
export type { HtmlComponentDescription } from "./types";
export { getTokenThemes } from "./utils/tokens";
export { getStyleThemes } from "./utils/style-tokens";
export type { StyleTheme } from "./types";
export type { TokenTheme } from "./types";

/**
 * Creates an independent set of HTML structural node parsers for a plugin.
 * @returns {ExportPlugin["parsers"]} Parsers keyed by Figma node type.
 */
export function createHtmlParsers() {
  return {
    [NodeType.BooleanOperation]: new VectorParser<NodeType.BooleanOperation>(),
    [NodeType.Canvas]: new NodeParser<NodeType.Canvas>(),
    [NodeType.ComponentSet]: new ComponentParser<NodeType.ComponentSet>(),
    [NodeType.Component]: new ComponentParser<NodeType.Component>(),
    [NodeType.Connector]: new NodeParser<NodeType.Connector>(),
    [NodeType.Document]: new NodeParser<NodeType.Document>(),
    [NodeType.Ellipse]: new VectorParser<NodeType.Ellipse>(),
    [NodeType.Embed]: new NodeParser<NodeType.Embed>(),
    [NodeType.Frame]: new NodeParser<NodeType.Frame>(),
    [NodeType.Group]: new NodeParser<NodeType.Group>(),
    [NodeType.Instance]: new InstanceParser(),
    [NodeType.Line]: new VectorParser<NodeType.Line>(),
    [NodeType.LinkUnfurl]: new NodeParser<NodeType.LinkUnfurl>(),
    [NodeType.Rectangle]: new VectorParser<NodeType.Rectangle>(),
    [NodeType.RegularPolygon]: new VectorParser<NodeType.RegularPolygon>(),
    [NodeType.Section]: new NodeParser<NodeType.Section>(),
    [NodeType.ShapeWithText]: new NodeParser<NodeType.ShapeWithText>(),
    [NodeType.Slice]: new NodeParser<NodeType.Slice>(),
    [NodeType.Star]: new VectorParser<NodeType.Star>(),
    [NodeType.Sticky]: new NodeParser<NodeType.Sticky>(),
    [NodeType.Table]: new NodeParser<NodeType.Table>(),
    [NodeType.TableCell]: new NodeParser<NodeType.TableCell>(),
    [NodeType.Text]: new TextParser(),
    [NodeType.TextPath]: new NodeParser<NodeType.TextPath>(),
    [NodeType.TransformGroup]: new NodeParser<NodeType.TransformGroup>(),
    [NodeType.Vector]: new VectorParser<NodeType.Vector>(),
    [NodeType.WashiTape]: new NodeParser<NodeType.WashiTape>(),
    [NodeType.Widget]: new NodeParser<NodeType.Widget>(),
  } satisfies ExportPlugin["parsers"];
}

/**
 * Configures the HTML plugin with its node parsers and output processor.
 * @param {HtmlExportOptions | undefined} options Export settings.
 * @returns {ExportPlugin} HTML export plugin.
 */
export function createHtmlPlugin(options?: HtmlExportOptions): ExportPlugin {
  const parsers = createHtmlParsers();
  return {
    parsers,
    processor: new HtmlProcessor(options, parsers),
  };
}

export const HtmlPlugin = createHtmlPlugin();
