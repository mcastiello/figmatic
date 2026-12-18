import { NodeType, type ExportPlugin } from "@mcastiello/figmatic";
import { NodeParser } from "./nodes/node-parser";
import { HtmlProcessor, type HtmlExportOptions } from "./nodes/processor";
import { TextParser } from "./nodes/text-parser";
import { VectorParser } from "./nodes/vector-parser";

export { HtmlProcessor };
export type { HtmlExportOptions };
export type { HtmlComponentDescription } from "./nodes/component-generator";

const parsers: ExportPlugin["parsers"] = {
  [NodeType.BooleanOperation]: new VectorParser<NodeType.BooleanOperation>(),
  [NodeType.Canvas]: new NodeParser<NodeType.Canvas>(),
  [NodeType.ComponentSet]: new NodeParser<NodeType.ComponentSet>(),
  [NodeType.Component]: new NodeParser<NodeType.Component>(),
  [NodeType.Connector]: new NodeParser<NodeType.Connector>(),
  [NodeType.Document]: new NodeParser<NodeType.Document>(),
  [NodeType.Ellipse]: new VectorParser<NodeType.Ellipse>(),
  [NodeType.Embed]: new NodeParser<NodeType.Embed>(),
  [NodeType.Frame]: new NodeParser<NodeType.Frame>(),
  [NodeType.Group]: new NodeParser<NodeType.Group>(),
  [NodeType.Instance]: new NodeParser<NodeType.Instance>(),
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
};

export function createHtmlPlugin(options?: HtmlExportOptions): ExportPlugin {
  return { parsers, processor: new HtmlProcessor(options) };
}

export const HtmlPlugin = createHtmlPlugin();
