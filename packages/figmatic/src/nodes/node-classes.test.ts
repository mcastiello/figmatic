import { NodesCollection } from "../resources";
import {
  BooleanOperation,
  ConstraintType,
  LayoutMode,
  NodeType,
  StrokeCap,
  StrokeJoin,
  type ExportSetting,
  type NodesMap,
} from "../types";
import {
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
} from ".";
import { FigmaNode } from "./node";

type NodeCases = {
  [Type in Exclude<keyof NodesMap, NodeType.Generic>]: {
    Node: new (data: Record<string, unknown>) => NodesMap[Type];
    definition: NodesMap[Type]["definition"];
    defaults?: NodesMap[Type]["definition"];
    graphic?: boolean;
    childType?: NodeType;
  };
};

const exportSettings = [
  { format: "SVG", suffix: "", constraint: { type: ConstraintType.Scale, value: 1 } },
] satisfies ExportSetting[];

const cases: NodeCases = {
  [NodeType.BooleanOperation]: {
    Node: BooleanOperationNode,
    definition: { booleanOperation: BooleanOperation.Subtract },
    defaults: { strokeCap: StrokeCap.None },
    graphic: true,
  },
  [NodeType.Canvas]: {
    Node: CanvasNode,
    definition: { flowStartingPoints: [{ name: "Start", nodeId: "first-frame" }], prototypeStartNodeID: null },
    defaults: { exportSettings: [] },
  },
  [NodeType.Component]: {
    Node: ComponentNode,
    definition: { componentPropertyDefinitions: { ShowLabel: { type: "BOOLEAN", defaultValue: false } } },
    defaults: { layoutMode: LayoutMode.None },
  },
  [NodeType.ComponentSet]: {
    Node: ComponentSetNode,
    definition: {
      componentPropertyDefinitions: { State: { type: "VARIANT", defaultValue: "On", variantOptions: ["On", "Off"] } },
    },
    defaults: { strokesIncludedInLayout: false },
  },
  [NodeType.Connector]: {
    Node: ConnectorNode,
    definition: {
      connectorStart: { position: { x: 1, y: 2 } },
      connectorEnd: { endpointNodeId: "destination", magnet: "LEFT" },
      connectorLineType: "ELBOWED",
    },
  },
  [NodeType.Document]: { Node: DocumentNode, definition: {}, childType: NodeType.Canvas },
  [NodeType.Ellipse]: {
    Node: EllipseNode,
    definition: { arcData: { startingAngle: 0, endingAngle: Math.PI, innerRadius: 0.25 } },
    defaults: { strokeJoin: StrokeJoin.Miter },
    graphic: true,
  },
  [NodeType.Embed]: { Node: EmbedNode, definition: { exportSettings }, graphic: true },
  [NodeType.Frame]: {
    Node: FrameNode,
    definition: { layoutMode: LayoutMode.Horizontal, clipsContent: false, itemSpacing: 12 },
    defaults: { paddingLeft: 0 },
  },
  [NodeType.Group]: { Node: GroupNode, definition: { locked: true }, defaults: { isMaskOutline: false } },
  [NodeType.Instance]: {
    Node: InstanceNode,
    definition: {
      componentId: "main-component",
      componentProperties: { ShowLabel: { type: "BOOLEAN", value: false } },
    },
    defaults: { exposedInstances: [], isExposedInstance: false },
  },
  [NodeType.Line]: {
    Node: LineNode,
    definition: { strokeWeight: 0, strokeCap: StrokeCap.Round },
    defaults: { opacity: 1 },
    graphic: true,
  },
  [NodeType.LinkUnfurl]: {
    Node: LinkUnfurlNode,
    definition: { exportSettings: [], pluginData: { preview: { expanded: false } } },
    graphic: false,
  },
  [NodeType.Rectangle]: {
    Node: RectangleNode,
    definition: { rectangleCornerRadii: [0, 4, 8, 12] },
    defaults: { strokeJoin: StrokeJoin.Miter },
    graphic: true,
  },
  [NodeType.RegularPolygon]: {
    Node: RegularPolygonNode,
    definition: { cornerSmoothing: 0.5 },
    defaults: { preserveRatio: false },
    graphic: true,
  },
  [NodeType.Section]: {
    Node: SectionNode,
    definition: { sectionContentsHidden: true },
    defaults: { fills: [], strokes: [] },
  },
  [NodeType.ShapeWithText]: { Node: ShapeWithTextNode, definition: { shapeType: "DIAMOND", characters: "Decision" } },
  [NodeType.Slice]: { Node: SliceNode, definition: { absoluteRenderBounds: null }, graphic: true },
  [NodeType.Star]: {
    Node: StarNode,
    definition: { strokeDashes: [4, 2, 1, 2] },
    defaults: { strokeMiterAngle: 28.96 },
    graphic: true,
  },
  [NodeType.Sticky]: { Node: StickyNode, definition: { authorVisible: false, characters: "Follow up" } },
  [NodeType.TableCell]: { Node: TableCellNode, definition: { characters: "Item 1" } },
  [NodeType.Table]: { Node: TableNode, definition: { strokeWeight: 1 }, childType: NodeType.TableCell },
  [NodeType.Text]: {
    Node: TextNode,
    definition: { characters: "", lineIndentations: [0] },
    defaults: { layoutGrow: 0 },
  },
  [NodeType.TextPath]: { Node: TextPathNode, definition: { characters: "Curve", characterStyleOverrides: [0, 2] } },
  [NodeType.TransformGroup]: {
    Node: TransformGroupNode,
    definition: { rotation: -30, clipsContent: true },
    childType: NodeType.Frame,
  },
  [NodeType.Vector]: {
    Node: VectorNode,
    definition: { fillOverrideTable: { 3: null } },
    defaults: { strokeCap: StrokeCap.None },
    graphic: true,
  },
  [NodeType.WashiTape]: {
    Node: WashiTapeNode,
    definition: { strokeCap: StrokeCap.WashiTape3 },
    defaults: { strokeJoin: StrokeJoin.Miter },
    graphic: true,
  },
  [NodeType.Widget]: { Node: WidgetNode, definition: {}, childType: NodeType.Sticky },
};

afterEach(() => NodesCollection.clear());

test.each(Object.entries(cases).map(([type, entry]) => ({ type, className: entry.Node.name, ...entry })))(
  "$className maps its exported fields",
  ({ type, Node, definition, defaults, graphic, childType }) => {
    const nodeId = "node";
    const child = childType ? new FigmaNode({ id: "child", type: childType }, nodeId) : undefined;
    const node = new Node({
      id: nodeId,
      name: "Example node",
      visible: false,
      type,
      ...definition,
      ...(child && { children: [{ id: child.id }] }),
    });

    expect(node.id).toBe(nodeId);
    expect(node.type).toBe(type);
    expect(node.definition).toMatchObject({ name: "Example node", visible: false, ...defaults, ...definition });

    if (graphic !== undefined) expect(node.isGraphicNode).toBe(graphic);
    if (child) {
      NodesCollection.set(node.id, node);
      NodesCollection.set(child.id, child);
      expect(node.children).toEqual([child]);
      expect(child.parent).toBe(node);
    }
  },
);

test("FigmaNode recognizes export settings on a non-graphic node type", () => {
  const node = new FigmaNode({ id: "frame", type: NodeType.Frame, exportSettings });

  expect(node.isGraphicNode).toBe(true);
  expect(node.definition).toMatchObject({ exportSettings, visible: true, rotation: 0 });
});

test("UnknownNode exposes its original discriminator and extra fields", () => {
  const input = { id: "future", type: "FUTURE_LAYER", addedProperty: { revision: 3 } };
  const node = new UnknownNode(input);

  expect(node.type).toBe(NodeType.Generic);
  expect(node.originalType).toBe("FUTURE_LAYER");
  expect(node.definition.addedProperty).toEqual({ revision: 3 });
  expect(input.type).toBe("FUTURE_LAYER");
});
