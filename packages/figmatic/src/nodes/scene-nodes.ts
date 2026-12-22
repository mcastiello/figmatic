import type {
  ConnectorNodeData,
  EmbedNodeData,
  LinkUnfurlNodeData,
  ShapeWithTextNodeData,
  StickyNodeData,
  TableCellNodeData,
  TableNodeData,
  TextPathNodeData,
  TransformGroupNodeData,
  WidgetNodeData,
} from "../types";
import { FigmaNode } from "./node";

export class ConnectorNode extends FigmaNode<ConnectorNodeData> {}

export class EmbedNode extends FigmaNode<EmbedNodeData> {}

export class LinkUnfurlNode extends FigmaNode<LinkUnfurlNodeData> {}

export class ShapeWithTextNode extends FigmaNode<ShapeWithTextNodeData> {}

export class StickyNode extends FigmaNode<StickyNodeData> {}

export class TableNode extends FigmaNode<TableNodeData> {}

export class TableCellNode extends FigmaNode<TableCellNodeData> {}

export class TextPathNode extends FigmaNode<TextPathNodeData> {}

export class TransformGroupNode extends FigmaNode<TransformGroupNodeData> {}

export class WidgetNode extends FigmaNode<WidgetNodeData> {}
