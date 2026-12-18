import type { GetPublishedVariablesResponse, IsLayerTrait, Node as RestNode } from "@figma/rest-api-spec";
import type {
  AxisAlign,
  AxisSizing,
  BlendMode,
  BooleanOperation,
  LayoutAlign,
  LayoutMode,
  LayoutPositioning,
  LayoutSizing,
  LayoutWrap,
  LineType,
  MaskType,
  NodeType,
  OverflowDirection,
  StrokeAlign,
  StrokeCap,
  StrokeJoin,
  TokenStyleTypes,
} from "./enumerators";
import type {
  Annotation,
  ArcData,
  Color,
  Component,
  ComponentSet,
  ComponentProperty,
  ComponentPropertyDefinition,
  ComplexStrokeProperties,
  DevStatus,
  Effect,
  ExportSetting,
  Interaction,
  LayoutConstraint,
  LayoutGrid,
  Overrides,
  Paint,
  PaintOverride,
  Path,
  Rectangle,
  StrokeWeights,
  Style,
  TextStyleOverride,
  Transform,
  TypeStyle,
  Variable,
  VariableAlias,
  VariableCollection,
  Vector,
} from "./properties";

type RestVariableBindings = NonNullable<IsLayerTrait["boundVariables"]>;

export type NodeVariableBindings = Omit<RestVariableBindings, "individualStrokeWeights"> & {
  individualStrokeWeights?: NonNullable<RestVariableBindings["individualStrokeWeights"]> &
    Partial<Record<`BORDER_${Uppercase<keyof StrokeWeights>}_WEIGHT`, VariableAlias>>;
} & Partial<Record<Exclude<TokenStyleTypes, keyof RestVariableBindings>, VariableAlias | VariableAlias[]>>;

export type NodeData = {
  boundVariables: NodeVariableBindings;
  children?: NodeData[];
  componentPropertyReferences: Record<string, string>;
  explicitVariableModes: Record<string, string>;
  id: string;
  name: string;
  rotation: number;
  scrollBehavior?: IsLayerTrait["scrollBehavior"];
  locked?: boolean;
  isFixed?: boolean;
  pluginData?: unknown;
  sharedPluginData?: unknown;
  type: NodeType;
  visible: boolean;
};

export type GenericNodeData<Type extends NodeType = NodeType> = {
  type: Type;
};

type RestPropertyOverrides = {
  background: Paint[];
  fills: Paint[];
  strokes: Paint[];
  fillOverrideTable: Record<string, PaintOverride | null>;
  interactions: Interaction[];
  style: TypeStyle;
};

type MapRestFields<Fields> = {
  [Key in keyof Fields]: Key extends keyof RestPropertyOverrides ? RestPropertyOverrides[Key] : Fields[Key];
};

type RestFields<Type extends NodeType> = Type extends NodeType.Generic
  ? object
  : MapRestFields<Omit<Extract<RestNode, { type: `${Type}` }>, keyof NodeData>>;

type MappedNodeData<Type extends NodeType, Properties extends object = object> = GenericNodeData<Type> &
  Omit<RestFields<Type>, keyof Properties> &
  Properties;

export type RestSceneNodeData<Type extends NodeType> = MappedNodeData<
  Type,
  { complexStrokeProperties?: ComplexStrokeProperties }
>;

export type GenericNode<Type extends NodeType = NodeType> = Omit<NodeData, "type"> & GenericNodeData<Type>;

export type BaseNodeDefinitionData = Partial<Omit<NodeData, "children" | "type" | "id">>;
export type NodeDefinitionData<DataType extends GenericNodeData = GenericNodeData> = BaseNodeDefinitionData &
  Partial<Omit<DataType, "type">>;

export type StyledNodeProperties = {
  effects?: Effect[];
  fills?: Paint[];
  strokes?: Paint[];
  style?: TypeStyle;
};

export type StyledNodeData<DataType extends GenericNodeData = GenericNodeData> = NodeDefinitionData<DataType> &
  StyledNodeProperties & {
    styles: Partial<Record<TokenStyleTypes, string>>;
  };

export type DocumentNodeData = GenericNodeData<NodeType.Document>;

export type ExportableNode = {
  exportSettings: ExportSetting[];
};

export type CanvasNodeData = MappedNodeData<
  NodeType.Canvas,
  ExportableNode & {
    backgroundColor: Color;
  }
>;

export type FrameNodeData<Type extends NodeType = NodeType.Frame> = MappedNodeData<
  Type,
  ExportableNode & {
    absoluteBoundingBox: Rectangle | null;
    absoluteRenderBounds: Rectangle | null;
    annotations: Annotation[];
    blendMode: BlendMode;
    clipsContent: boolean;
    complexStrokeProperties?: ComplexStrokeProperties;
    constraints: LayoutConstraint;
    cornerRadius: number;
    cornerSmoothing: number;
    counterAxisAlignContent: AxisAlign;
    counterAxisAlignItems: AxisAlign;
    counterAxisSizingMode: AxisSizing;
    counterAxisSpacing: number;
    devStatus: DevStatus;
    effects: Effect[];
    fills: Paint[];
    isMask: boolean;
    isMaskOutline: boolean;
    itemReverseZIndex: boolean;
    itemSpacing: number;
    layoutAlign: LayoutAlign;
    layoutGrids: LayoutGrid[];
    layoutMode: LayoutMode;
    layoutPositioning: LayoutPositioning;
    layoutSizingHorizontal: LayoutSizing;
    layoutSizingVertical: LayoutSizing;
    layoutWrap: LayoutWrap;
    locked: boolean;
    maskType: MaskType;
    maxHeight: number;
    maxWidth: number;
    minHeight: number;
    minWidth: number;
    opacity: number;
    overflowDirection: OverflowDirection;
    paddingBottom: number;
    paddingLeft: number;
    paddingRight: number;
    paddingTop: number;
    preserveRatio: boolean;
    primaryAxisAlignItems: AxisAlign;
    primaryAxisSizingMode: AxisSizing;
    rectangleCornerRadii: [number, number, number, number];
    relativeTransform: Transform;
    size: Vector;
    strokeAlign: StrokeAlign;
    strokeDashes: number[];
    strokeWeight: number;
    strokes: Paint[];
    strokesIncludedInLayout: boolean;
    styles: Partial<Record<TokenStyleTypes, string>>;
    targetAspectRatio: Vector;
  }
>;

export type GroupNodeData = FrameNodeData<NodeType.Group>;

export type SectionNodeData = MappedNodeData<
  NodeType.Section,
  {
    absoluteBoundingBox: Rectangle | null;
    absoluteRenderBounds: Rectangle | null;
    devStatus: DevStatus;
    fills: Paint[];
    sectionContentsHidden: boolean;
    strokeAlign: StrokeAlign;
    strokeWeight: number;
    strokes: Paint[];
  }
>;

export type VectorNodeData<Type extends NodeType = NodeType.Vector> = MappedNodeData<
  Type,
  ExportableNode & {
    absoluteBoundingBox: Rectangle | null;
    absoluteRenderBounds: Rectangle | null;
    annotations: Annotation[];
    blendMode: BlendMode;
    complexStrokeProperties?: ComplexStrokeProperties;
    constraints: LayoutConstraint;
    effects: Effect[];
    fillGeometry: Path[];
    fillOverrideTableMap: Record<number, PaintOverride>;
    fillOverrideTable?: Record<string, PaintOverride | null>;
    fills: Paint[];
    individualStrokeWeights: StrokeWeights;
    isMask: boolean;
    layoutAlign: LayoutAlign;
    layoutGrow: number;
    locked: boolean;
    opacity: number;
    preserveRatio: boolean;
    relativeTransform: Transform;
    size: Vector;
    strokeAlign: StrokeAlign;
    strokeCap: StrokeCap;
    strokeDashes: number[];
    strokeGeometry: Path[];
    strokeJoin: StrokeJoin;
    strokeMiterAngle: number;
    strokeWeight: number;
    strokes: Paint[];
    styles: Partial<Record<TokenStyleTypes, string>>;
  }
>;

export type BooleanOperationNodeData = Omit<VectorNodeData<NodeType.BooleanOperation>, "booleanOperation"> & {
  booleanOperation: BooleanOperation;
};

export type StarNodeData = VectorNodeData<NodeType.Star>;

export type LineNodeData = VectorNodeData<NodeType.Line>;

export type EllipseNodeData = VectorNodeData<NodeType.Ellipse> & {
  arcData: ArcData;
  targetAspectRatio?: Vector;
};

export type RegularPolygonNodeData = VectorNodeData<NodeType.RegularPolygon>;

export type RectangleNodeData = VectorNodeData<NodeType.Rectangle> & {
  cornerRadius: number;
  cornerSmoothing: number;
  rectangleCornerRadii: [number, number, number, number];
};

export type WashiTapeNodeData = VectorNodeData<NodeType.WashiTape>;

type TextNodeProperties = {
  characters: string;
  style: TypeStyle;
  characterStyleOverrides: number[];
  styleOverrideTable: Record<number, TextStyleOverride>;
  lineTypes: LineType[];
  lineIndentations: number[];
};

export type TextNodeData = Omit<VectorNodeData<NodeType.Text>, "fillOverrideTableMap" | keyof TextNodeProperties> &
  TextNodeProperties;

export type SliceNodeData = GenericNodeData<NodeType.Slice> &
  ExportableNode & {
    absoluteBoundingBox: Rectangle | null;
    absoluteRenderBounds: Rectangle | null;
    relativeTransform: Transform;
    size: Vector;
  };

export type ComponentNodeData = FrameNodeData<NodeType.Component> & {
  componentPropertyDefinitions: Record<string, ComponentPropertyDefinition>;
};

export type ComponentSetNodeData = FrameNodeData<NodeType.ComponentSet> & {
  componentPropertyDefinitions: Record<string, ComponentPropertyDefinition>;
};

export type InstanceNodeData = FrameNodeData<NodeType.Instance> & {
  componentId: string;
  isExposedInstance: boolean;
  exposedInstances: string[];
  componentProperties: Record<string, ComponentProperty>;
  overrides: Overrides[];
  uniformScaleFactor?: number;
};

export type ConnectorNodeData = RestSceneNodeData<NodeType.Connector>;
export type EmbedNodeData = RestSceneNodeData<NodeType.Embed>;
export type LinkUnfurlNodeData = RestSceneNodeData<NodeType.LinkUnfurl>;
export type ShapeWithTextNodeData = RestSceneNodeData<NodeType.ShapeWithText>;
export type StickyNodeData = RestSceneNodeData<NodeType.Sticky>;
export type TableNodeData = RestSceneNodeData<NodeType.Table>;
export type TableCellNodeData = RestSceneNodeData<NodeType.TableCell>;
export type TextPathNodeData = RestSceneNodeData<NodeType.TextPath>;
export type TransformGroupNodeData = RestSceneNodeData<NodeType.TransformGroup>;
export type WidgetNodeData = RestSceneNodeData<NodeType.Widget>;

export type Branch = {
  key: string;
  name: string;
  thumbnail_url: string;
  last_modified: string;
  link_access: string;
};

export interface FigmaLoadOptions {
  geometry?: "paths";
}

export type FigmaFile = {
  name: string;
  role: string;
  schemaVersion: number;
  lastModified: string;
  editorType: string;
  thumbnailUrl?: string;
  version: string;
  document: GenericNode<NodeType.Document>;
  components: Record<string, Component>;
  componentSets: Record<string, ComponentSet>;
  styles: Record<string, Style>;
  linkAccess?: string;
  mainFileKey?: string;
  branches?: Branch[];
};

export type VariablesFile = {
  status?: number;
  error?: boolean;
  meta: {
    variables: Record<string, Variable>;
    variableCollections: Record<string, VariableCollection>;
  };
};

export type PublishedVariablesFile = GetPublishedVariablesResponse;

export type ExportFile = {
  err: string | null;
  status?: number;
  images: Record<string, string | null>;
};
