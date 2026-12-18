export enum NodeType {
  BooleanOperation = "BOOLEAN_OPERATION",
  Canvas = "CANVAS",
  Component = "COMPONENT",
  ComponentSet = "COMPONENT_SET",
  Connector = "CONNECTOR",
  Document = "DOCUMENT",
  Ellipse = "ELLIPSE",
  Embed = "EMBED",
  Frame = "FRAME",
  Generic = "NODE",
  Group = "GROUP",
  Instance = "INSTANCE",
  Line = "LINE",
  LinkUnfurl = "LINK_UNFURL",
  Rectangle = "RECTANGLE",
  RegularPolygon = "REGULAR_POLYGON",
  Section = "SECTION",
  ShapeWithText = "SHAPE_WITH_TEXT",
  Slice = "SLICE",
  Star = "STAR",
  Sticky = "STICKY",
  Table = "TABLE",
  TableCell = "TABLE_CELL",
  Text = "TEXT",
  TextPath = "TEXT_PATH",
  TransformGroup = "TRANSFORM_GROUP",
  Vector = "VECTOR",
  WashiTape = "WASHI_TAPE",
  Widget = "WIDGET",
}

export enum PropertyTypes {
  VariableAlias = "VARIABLE_ALIAS",
}

export enum ConstraintType {
  Scale = "SCALE",
  Width = "WIDTH",
  Height = "HEIGHT",
}

export enum PaintType {
  Solid = "SOLID",
  GradientLinear = "GRADIENT_LINEAR",
  GradientRadial = "GRADIENT_RADIAL",
  GradientAngular = "GRADIENT_ANGULAR",
  GradientDiamond = "GRADIENT_DIAMOND",
  Image = "IMAGE",
  Emoji = "EMOJI",
  Video = "VIDEO",
  Pattern = "PATTERN",
}

export enum BlendMode {
  PassThrough = "PASS_THROUGH",
  Normal = "NORMAL",
  Darken = "DARKEN",
  Multiply = "MULTIPLY",
  LinearBurn = "LINEAR_BURN",
  ColorBurn = "COLOR_BURN",
  Lighten = "LIGHTEN",
  Screen = "SCREEN",
  LinearDodge = "LINEAR_DODGE",
  ColorDodge = "COLOR_DODGE",
  Overlay = "OVERLAY",
  SoftLight = "SOFT_LIGHT",
  HardLight = "HARD_LIGHT",
  Difference = "DIFFERENCE",
  Exclusion = "EXCLUSION",
  Hue = "HUE",
  Saturation = "SATURATION",
  Color = "COLOR",
  Luminosity = "LUMINOSITY",
}

export enum ScaleMode {
  Fill = "FILL",
  Fit = "FIT",
  Tile = "TILE",
  Stretch = "STRETCH",
}

export enum StrokeAlign {
  Inside = "INSIDE",
  Outside = "OUTSIDE",
  Center = "CENTER",
}

export enum VerticalLayoutConstraint {
  Top = "TOP", // Node is laid out relative to top of the containing frame
  Bottom = "BOTTOM", // Node is laid out relative to bottom of the containing frame
  Center = "CENTER", // Node is vertically centered relative to containing frame
  TopBottom = "TOP_BOTTOM", //Both top and bottom of node are constrained relative to containing frame (node stretches with frame)
  Scale = "SCALE", // Node scales vertically with containing frame
}

export enum HorizontalLayoutConstrain {
  Left = "LEFT", // Node is laid out relative to left of the containing frame
  Right = "RIGHT", // Node is laid out relative to right of the containing frame
  Center = "CENTER", // Node is horizontally centered relative to containing frame
  LeftRight = "LEFT_RIGHT", // Both left and right of node are constrained relative to containing frame (node stretches with frame)
  Scale = "SCALE", // Node scales horizontally with containing frame
}

export enum LayoutAlign {
  Inherit = "INHERIT",
  Stretch = "STRETCH",
  Min = "MIN",
  Center = "CENTER",
  Max = "MAX",
}

export enum LayoutMode {
  None = "NONE",
  Horizontal = "HORIZONTAL",
  Vertical = "VERTICAL",
  Grid = "GRID",
}

export enum LayoutSizing {
  Fixed = "FIXED",
  Hug = "HUG",
  Fill = "FILL",
}

export enum LayoutWrap {
  NoWrap = "NO_WRAP",
  Wrap = "WRAP",
}

export enum LayoutPositioning {
  Auto = "AUTO",
  Absolute = "ABSOLUTE",
}

export enum LayoutGridPattern {
  Columns = "COLUMNS", // Vertical grid
  Rows = "ROWS", // Horizontal grid
  Grid = "GRID", // Square grid
}

export enum AxisSizing {
  Fixed = "FIXED",
  Auto = "AUTO",
}

export enum AxisAlign {
  Auto = "AUTO",
  Min = "MIN",
  Center = "CENTER",
  Max = "MAX",
  SpaceBetween = "SPACE_BETWEEN",
  Baseline = "BASELINE",
}

export enum OverflowDirection {
  None = "NONE",
  Horizontal = "HORIZONTAL_SCROLLING",
  Vertical = "VERTICAL_SCROLLING",
  Both = "HORIZONTAL_AND_VERTICAL_SCROLLING",
}

export enum EffectType {
  InnerShadow = "INNER_SHADOW",
  DropShadow = "DROP_SHADOW",
  LayerBlur = "LAYER_BLUR",
  BackgroundBlur = "BACKGROUND_BLUR",
  Noise = "NOISE",
  Texture = "TEXTURE",
}

export enum MaskType {
  Alpha = "ALPHA", // the mask node's alpha channel will be used to determine the opacity of each pixel in the masked result.
  Vector = "VECTOR", // if the mask node has visible fill paints, every pixel inside the node's fill regions will be fully visible in the masked result. If the mask has visible stroke paints, every pixel inside the node's stroke regions will be fully visible in the masked result.
  Luminance = "LUMINANCE", // the luminance value of each pixel of the mask node will be used to determine the opacity of that pixel in the masked result.
}

export enum StyleType {
  Fill = "FILL",
  Text = "TEXT",
  Effect = "EFFECT",
  Grid = "GRID",
}

export enum DevStatusType {
  None = "NONE",
  ReadyForDev = "READY_FOR_DEV",
  Completed = "COMPLETED",
}

export enum AnnotationProperty {
  Width = "width",
  Height = "height",
  MaxWidth = "maxWidth",
  MinWidth = "minWidth",
  MaxHeight = "maxHeight",
  MinHeight = "minHeight",
  Fills = "fills",
  Strokes = "strokes",
  Effects = "effects",
  StrokeWeight = "strokeWeight",
  CornerRadius = "cornerRadius",
  TextStyleId = "textStyleId",
  TextAlignHorizontal = "textAlignHorizontal",
  FontFamily = "fontFamily",
  FontStyle = "fontStyle",
  FontSize = "fontSize",
  FontWeight = "fontWeight",
  LineHeight = "lineHeight",
  LetterSpacing = "letterSpacing",
  ItemSpacing = "itemSpacing",
  Padding = "padding",
  LayoutMode = "layoutMode",
  AlignItems = "alignItems",
  Opacity = "opacity",
  MainComponent = "mainComponent",
}

export enum StrokeCap {
  None = "NONE",
  Round = "ROUND",
  Square = "SQUARE",
  LineArrow = "LINE_ARROW",
  TriangleArrow = "TRIANGLE_ARROW",
  DiamondFilled = "DIAMOND_FILLED",
  CircleFilled = "CIRCLE_FILLED",
  TriangleFilled = "TRIANGLE_FILLED",
  WashiTape1 = "WASHI_TAPE_1",
  WashiTape2 = "WASHI_TAPE_2",
  WashiTape3 = "WASHI_TAPE_3",
  WashiTape4 = "WASHI_TAPE_4",
  WashiTape5 = "WASHI_TAPE_5",
  WashiTape6 = "WASHI_TAPE_6",
}

export enum StrokeJoin {
  Bevel = "BEVEL",
  Miter = "MITER",
  Round = "ROUND",
}

export enum BooleanOperation {
  Exclude = "EXCLUDE",
  Intersect = "INTERSECT",
  Subtract = "SUBTRACT",
  Union = "UNION",
}

export enum TextCase {
  Lower = "LOWER",
  Original = "ORIGINAL",
  SmallCaps = "SMALL_CAPS",
  SmallCapsForced = "SMALL_CAPS_FORCED",
  Title = "TITLE",
  Upper = "UPPER",
}

export enum TextDecoration {
  None = "NONE",
  Strikethrough = "STRIKETHROUGH",
  Underline = "UNDERLINE",
}

export enum TextAutoResize {
  Height = "HEIGHT",
  None = "NONE",
  Truncate = "TRUNCATE",
  WidthHeight = "WIDTH_AND_HEIGHT",
}

export enum TextTruncation {
  Disabled = "DISABLED",
  Enabled = "ENABLED",
  Ending = "ENDING",
}

export enum TextAlignHorizontal {
  Left = "LEFT",
  Right = "RIGHT",
  Center = "CENTER",
  Justified = "JUSTIFIED",
}

export enum TextAlignVertical {
  Top = "TOP",
  Center = "CENTER",
  Bottom = "BOTTOM",
}

export enum HyperlinkType {
  Url = "URL",
  Node = "NODE",
}

export enum LineHeightUnit {
  Pixels = "PIXELS",
  FontSize = "FONT_SIZE_%",
  Intrinsic = "INTRINSIC_%",
}

export enum FontWeight {
  Bold = "BOLD",
  Normal = "NORMAL",
}

export enum FontStyle {
  Italic = "ITALIC",
  Normal = "NORMAL",
}

export enum LineType {
  Ordered = "ORDERED", // Text is an ordered list (numbered)
  Unordered = "UNORDERED", // Text is an unordered list (bulleted)
  None = "NONE", // Text is plain text and not part of any list
}

export enum ComponentPropertyType {
  Boolean = "BOOLEAN",
  InstanceSwap = "INSTANCE_SWAP",
  Slot = "SLOT",
  Text = "TEXT",
  Variant = "VARIANT",
}

export enum VariableType {
  Boolean = "BOOLEAN",
  Float = "FLOAT",
  String = "STRING",
  Color = "COLOR",
}

export enum VariableScope {
  AllFills = "ALL_FILLS",
  AllScopes = "ALL_SCOPES",
  ColorOpacity = "COLOR_OPACITY",
  CornerRadius = "CORNER_RADIUS",
  EffectColor = "EFFECT_COLOR",
  EffectFloat = "EFFECT_FLOAT",
  FontFamily = "FONT_FAMILY",
  FontSize = "FONT_SIZE",
  FontStyle = "FONT_STYLE",
  FontVariations = "FONT_VARIATIONS",
  FontWeight = "FONT_WEIGHT",
  FrameFill = "FRAME_FILL",
  Gap = "GAP",
  LetterSpacing = "LETTER_SPACING",
  LineHeight = "LINE_HEIGHT",
  Opacity = "OPACITY",
  ParagraphIndent = "PARAGRAPH_INDENT",
  ParagraphSpacing = "PARAGRAPH_SPACING",
  ShapeFill = "SHAPE_FILL",
  StrokeColor = "STROKE_COLOR",
  StrokeFloat = "STROKE_FLOAT",
  TextContent = "TEXT_CONTENT",
  TextFill = "TEXT_FILL",
  WidthHeight = "WIDTH_HEIGHT",
}

export enum ExportFormat {
  JPG = "jpg",
  PDF = "pdf",
  PNG = "png",
  SVG = "svg",
}

export enum TokenStyleTypes {
  Fill = "fill",
  Fills = "fills",
  Stroke = "stroke",
  Strokes = "strokes",
  Effect = "effect",
  Text = "text",
}
