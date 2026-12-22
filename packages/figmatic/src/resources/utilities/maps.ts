import type { Effect, Paint, StyleRecord, TypeStyle, VariableCollection } from "../../types";
import type { ParsedNode } from "../parse/parsed-node";
import { parseColors, type WithColorValues } from "../parse/color";

type NodeStyle = TypeStyle | Paint | Effect;

class NodeStylesMap extends Map<string, WithColorValues<NodeStyle>> {
  override set(id: string, style: NodeStyle): this {
    return super.set(id, parseColors(style));
  }
}

export const NodeNameMap: Map<string, string[]> = new Map();
export const NodeTokensCollections: Map<string, VariableCollection> = new Map();
export const NodeStyles = new NodeStylesMap();
export const NodeStylesCollection: Map<string, StyleRecord> = new Map();
export const ParsedNodesCollection: Map<string, ParsedNode> = new Map();
export const FontsCollection: Map<string, string> = new Map();
