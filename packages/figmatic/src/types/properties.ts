import type {
  BasePaint,
  Component as FigmaComponent,
  DevStatusTrait,
  Effect,
  GradientPaint as FigmaGradientPaint,
  Interaction as FigmaInteraction,
  LocalVariable,
  LocalVariableCollection,
  Paint as FigmaPaint,
  PaintOverride as FigmaPaintOverride,
  Style,
  TextPathTypeStyle as FigmaTextPathTypeStyle,
  TypeStyle as FigmaTypeStyle,
  VariableAlias,
  Vector,
} from "@figma/rest-api-spec";
import type { AnnotationProperty, ExportFormat, PropertyTypes, TextTruncation } from "./enumerators";
import type { WithColorValues } from "../resources/parse/color";

export type {
  ArcData,
  BasePaint,
  ColorStop,
  ComponentProperty,
  ComponentPropertyDefinition,
  ComponentSet,
  ConnectorEndpoint,
  ConnectorLineType,
  ConnectorTextBackground,
  Constraint,
  DocumentationLink,
  Effect,
  ExportSetting,
  FlowStartingPoint,
  Hyperlink,
  ImageFilters,
  InstanceSwapPreferredValue,
  ImagePaint,
  LayoutConstraint,
  LayoutGrid,
  Measurement,
  Overrides,
  PatternPaint,
  Path,
  PrototypeDevice,
  PublishedVariable,
  PublishedVariableCollection,
  Rectangle,
  RGB as RGBColor,
  RGBA as Color,
  ShapeType,
  SlotContentId,
  SlotSettings,
  SolidPaint,
  StrokeWeights,
  Style,
  Transform,
  VariableAlias,
  VariableCodeSyntax,
  VariableComposedColor,
  VariableValue,
  Vector,
} from "@figma/rest-api-spec";

export type Component = Omit<FigmaComponent, "documentationLinks" | "remote"> &
  Partial<Pick<FigmaComponent, "documentationLinks" | "remote">>;

export type StyleRecord = Style & {
  id: string;
};

export type StyleData = StyleRecord & {
  data: WithColorValues<Paint | Effect | TypeStyle>;
};

export type GenericPropertyData<Type extends PropertyTypes> = {
  type: Type;
};

export type GradientPaint = FigmaGradientPaint & {
  interpolationHueMethod?: string;
};

export type Paint = Exclude<FigmaPaint, FigmaGradientPaint> | GradientPaint | (BasePaint & { type: "EMOJI" | "VIDEO" });

export type SavedStyleSample = WithColorValues<
  | { fills: Paint[]; size?: Vector; boundVariables?: { fills: VariableAlias[] } }
  | { effects: Effect[] }
  | { style: Omit<TypeStyle, "fills" | "hyperlink"> }
>;

export type PaintOverride = Omit<FigmaPaintOverride, "fills"> & { fills?: Paint[] };

export type DevStatus = NonNullable<DevStatusTrait["devStatus"]>;

export type Annotation = {
  label: string;
  properties: { type: `${AnnotationProperty}` }[];
};

export type Interaction = Omit<FigmaInteraction, "actions"> & {
  actions?: (NonNullable<FigmaInteraction["actions"]>[number] | null)[];
};

export type BasicStrokeProperties = {
  strokeType: "BASIC";
};

export type DynamicStrokeProperties = {
  strokeType: "DYNAMIC";
  frequency: number;
  wiggle: number;
  smoothen: number;
};

type BaseBrushStrokeProperties = {
  strokeType: "BRUSH";
  brushNodeId: string;
  brushName: string;
};

export type ScatterBrushStrokeProperties = BaseBrushStrokeProperties & {
  brushType: "SCATTER";
  gap: number;
  wiggle: number;
  rotation: number;
  sizeJitter: number;
  angularJitter: number;
};

export type StretchBrushStrokeProperties = BaseBrushStrokeProperties & {
  brushType: "STRETCH";
  direction: "FORWARD" | "REVERSE";
};

export type BrushStrokeProperties = ScatterBrushStrokeProperties | StretchBrushStrokeProperties;

export type ComplexStrokeProperties = BasicStrokeProperties | DynamicStrokeProperties | BrushStrokeProperties;

export type VariableWidthPoint = {
  segment: number;
  position: number;
  width: number;
};

export type TypeStyle = Omit<FigmaTypeStyle, "fills" | "textTruncation"> & {
  fills?: Paint[];
  textTruncation?: FigmaTypeStyle["textTruncation"] | TextTruncation.Enabled;
};

export type TextStyleOverride = TypeStyle & {
  inheritTextStyleId?: string | null;
};

export type TextPathTypeStyle = Omit<FigmaTextPathTypeStyle, "fills"> & { fills?: Paint[] };

export type Variable = Omit<LocalVariable, "remote" | "hiddenFromPublishing" | "codeSyntax"> &
  Partial<Pick<LocalVariable, "remote" | "hiddenFromPublishing" | "codeSyntax">>;

export type VariableMode = LocalVariableCollection["modes"][number];

export type VariableCollection = Omit<LocalVariableCollection, "remote" | "hiddenFromPublishing"> &
  Partial<Pick<LocalVariableCollection, "remote" | "hiddenFromPublishing">> & {
    inheritedVariableIds?: string[];
    localVariableIds?: string[];
  };

export interface GraphicExportOptions {
  /** Include Figma data-node-id attributes in rendered SVGs. */
  svgIncludeNodeId?: boolean;
}

export type DownloadedGraphics<Format extends ExportFormat = ExportFormat.SVG> = Record<
  string,
  Format extends ExportFormat.SVG ? string : ArrayBuffer
>;
