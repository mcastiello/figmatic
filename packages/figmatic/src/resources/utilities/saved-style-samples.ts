import {
  type FigmaFile,
  type NodeData,
  type Paint,
  PaintType,
  type Rectangle,
  type SavedStyleSample,
  type StyledNodeData,
  StyleType,
  type VariableAlias,
  type Vector,
} from "../../types";
import { parseColors } from "../parse/color";

type StyleSource = StyledNodeData & {
  absoluteBoundingBox?: Rectangle | null;
  background?: Paint[];
  size?: Vector;
};

type RawStyleSample =
  | { fills: Paint[]; size?: Vector; boundVariables?: { fills: VariableAlias[] } }
  | Pick<Required<StyledNodeData>, "effects">
  | { style: Omit<NonNullable<StyledNodeData["style"]>, "fills" | "hyperlink"> };

export type SavedStyleSamples = ReadonlyMap<string, readonly SavedStyleSample[]>;

function paintSample(
  node: StyleSource,
  paints: Paint[] | undefined,
  aliases: VariableAlias[] | undefined,
): RawStyleSample | undefined {
  const fills: Paint[] = [];
  const boundFills: VariableAlias[] = [];
  for (const [index, paint] of (paints ?? []).entries()) {
    // Pattern paints refer to a source layer in the document.
    if (paint.type === PaintType.Pattern) continue;
    const alias = aliases?.[index];
    if (alias) boundFills[fills.length] = alias;
    fills.push(paint);
  }
  if (!fills.length) return;

  const sample: RawStyleSample = { fills };
  if (boundFills.length) sample.boundVariables = { fills: boundFills };
  if (fills.some(({ type }) => type.startsWith("GRADIENT_"))) {
    const x = node.size?.x || node.absoluteBoundingBox?.width;
    const y = node.size?.y || node.absoluteBoundingBox?.height;
    if (x && y) sample.size = { x, y };
  }
  return sample;
}

export function collectSavedStyleSamples(file: FigmaFile): SavedStyleSamples {
  if (!file.styles || !Object.keys(file.styles).length) return new Map();
  const samples = new Map<string, Map<string, SavedStyleSample>>();

  function add(id: string, value: RawStyleSample | undefined): void {
    if (!value) return;
    const serialized = JSON.stringify(value);
    const candidates = samples.get(id) ?? new Map<string, SavedStyleSample>();
    // Clone only distinct values so no sampled resource shares objects with the cached document.
    if (!candidates.has(serialized)) candidates.set(serialized, parseColors(JSON.parse(serialized) as RawStyleSample));
    samples.set(id, candidates);
  }

  function visit(node: NodeData): void {
    const styleNode = node as NodeData & StyleSource;
    const { styles, fills, strokes, background, boundVariables, effects, style } = styleNode;
    if (styles) {
      const fillId = styles.fill ?? styles.fills;
      const strokeId = styles.stroke ?? styles.strokes;
      if (fillId && file.styles[fillId]?.styleType === StyleType.Fill) {
        add(
          fillId,
          paintSample(
            styleNode,
            fills?.length ? fills : background,
            boundVariables?.fills ?? boundVariables?.textRangeFills,
          ),
        );
      }
      if (strokeId && file.styles[strokeId]?.styleType === StyleType.Fill) {
        add(strokeId, paintSample(styleNode, strokes, boundVariables?.strokes));
      }
      if (styles.effect && effects?.length && file.styles[styles.effect]?.styleType === StyleType.Effect) {
        add(styles.effect, { effects });
      }
      if (styles.text && style && file.styles[styles.text]?.styleType === StyleType.Text) {
        const typography = { ...style };
        delete typography.fills;
        delete typography.hyperlink;
        add(styles.text, { style: typography });
      }
    }

    node.children?.forEach(visit);
  }

  visit(file.document);
  return new Map([...samples].map(([id, candidates]) => [id, [...candidates.values()]]));
}
