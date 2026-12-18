import type {
  BooleanOperationNode,
  CanvasNode,
  ComponentNode,
  ComponentSetNode,
  ConnectorNode,
  DocumentNode,
  EllipseNode,
  EmbedNode,
  FrameNode,
  GroupNode,
  InstanceNode,
  LineNode,
  LinkUnfurlNode,
  RectangleNode,
  RegularPolygonNode,
  SectionNode,
  ShapeWithTextNode,
  SliceNode,
  StarNode,
  StickyNode,
  TableCellNode,
  TableNode,
  TextNode,
  TextPathNode,
  TransformGroupNode,
  UnknownNode,
  VectorNode,
  WashiTapeNode,
  WidgetNode,
} from "../nodes";
import type { NodeType } from "./enumerators";
import type {
  BooleanOperationNodeData,
  CanvasNodeData,
  ComponentNodeData,
  ComponentSetNodeData,
  ConnectorNodeData,
  DocumentNodeData,
  EllipseNodeData,
  EmbedNodeData,
  FrameNodeData,
  GenericNodeData,
  GroupNodeData,
  InstanceNodeData,
  LineNodeData,
  LinkUnfurlNodeData,
  RectangleNodeData,
  RegularPolygonNodeData,
  SectionNodeData,
  ShapeWithTextNodeData,
  SliceNodeData,
  StarNodeData,
  StickyNodeData,
  TableCellNodeData,
  TableNodeData,
  TextNodeData,
  TextPathNodeData,
  TransformGroupNodeData,
  VectorNodeData,
  WashiTapeNodeData,
  WidgetNodeData,
} from "./nodes";

export type NodesMap = {
  [NodeType.BooleanOperation]: BooleanOperationNode;
  [NodeType.Canvas]: CanvasNode;
  [NodeType.ComponentSet]: ComponentSetNode;
  [NodeType.Component]: ComponentNode;
  [NodeType.Connector]: ConnectorNode;
  [NodeType.Document]: DocumentNode;
  [NodeType.Ellipse]: EllipseNode;
  [NodeType.Embed]: EmbedNode;
  [NodeType.Frame]: FrameNode;
  [NodeType.Generic]: UnknownNode;
  [NodeType.Group]: GroupNode;
  [NodeType.Instance]: InstanceNode;
  [NodeType.Line]: LineNode;
  [NodeType.LinkUnfurl]: LinkUnfurlNode;
  [NodeType.Rectangle]: RectangleNode;
  [NodeType.RegularPolygon]: RegularPolygonNode;
  [NodeType.Section]: SectionNode;
  [NodeType.ShapeWithText]: ShapeWithTextNode;
  [NodeType.Slice]: SliceNode;
  [NodeType.Star]: StarNode;
  [NodeType.Sticky]: StickyNode;
  [NodeType.TableCell]: TableCellNode;
  [NodeType.Table]: TableNode;
  [NodeType.Text]: TextNode;
  [NodeType.TextPath]: TextPathNode;
  [NodeType.TransformGroup]: TransformGroupNode;
  [NodeType.Vector]: VectorNode;
  [NodeType.WashiTape]: WashiTapeNode;
  [NodeType.Widget]: WidgetNode;
};

export type NodesDataMap = {
  [NodeType.BooleanOperation]: BooleanOperationNodeData;
  [NodeType.Canvas]: CanvasNodeData;
  [NodeType.ComponentSet]: ComponentSetNodeData;
  [NodeType.Component]: ComponentNodeData;
  [NodeType.Connector]: ConnectorNodeData;
  [NodeType.Document]: DocumentNodeData;
  [NodeType.Ellipse]: EllipseNodeData;
  [NodeType.Embed]: EmbedNodeData;
  [NodeType.Frame]: FrameNodeData;
  [NodeType.Generic]: GenericNodeData<NodeType.Generic>;
  [NodeType.Group]: GroupNodeData;
  [NodeType.Instance]: InstanceNodeData;
  [NodeType.Line]: LineNodeData;
  [NodeType.LinkUnfurl]: LinkUnfurlNodeData;
  [NodeType.Rectangle]: RectangleNodeData;
  [NodeType.RegularPolygon]: RegularPolygonNodeData;
  [NodeType.Section]: SectionNodeData;
  [NodeType.ShapeWithText]: ShapeWithTextNodeData;
  [NodeType.Slice]: SliceNodeData;
  [NodeType.Star]: StarNodeData;
  [NodeType.Sticky]: StickyNodeData;
  [NodeType.TableCell]: TableCellNodeData;
  [NodeType.Table]: TableNodeData;
  [NodeType.Text]: TextNodeData;
  [NodeType.TextPath]: TextPathNodeData;
  [NodeType.TransformGroup]: TransformGroupNodeData;
  [NodeType.Vector]: VectorNodeData;
  [NodeType.WashiTape]: WashiTapeNodeData;
  [NodeType.Widget]: WidgetNodeData;
};
