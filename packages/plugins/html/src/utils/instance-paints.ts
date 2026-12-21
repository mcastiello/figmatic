import { NodesCollection, NodeType, type StyledNodeData, type WithColorValues } from "@mcastiello/figmatic";
import type { InstancePaint } from "../types";
import { getPaintStyle, getSolidPaintColor } from "./styles";

/**
 * Reads explicit instance fill overrides and resolves their CSS paint values.
 * @returns {ReadonlyMap<string, InstancePaint[]>} Paint overrides indexed by placed instance ID.
 */
export function collectInstancePaints(): ReadonlyMap<string, InstancePaint[]> {
  const paints = new Map<string, InstancePaint[]>();
  for (const instance of NodesCollection.getByType(NodeType.Instance)) {
    const component = instance.component;
    if (!component) continue;

    const prefix = `I${instance.id};`;
    const overrides: InstancePaint[] = [];
    for (const { id, overriddenFields } of instance.definition.overrides ?? []) {
      if (!id.startsWith(prefix) || !overriddenFields.includes("fills")) continue;
      const layer = id.slice(prefix.length);
      if (layer.includes(";") || !NodesCollection.get(layer)?.isDescendant(component.id)) continue;

      const node = NodesCollection.get(id);
      if (!node) continue;
      const { fills, boundVariables } = node.definition as WithColorValues<StyledNodeData>;
      if (!Array.isArray(fills)) continue;
      if (fills.every(({ visible }) => visible === false)) {
        overrides.push({ layer, background: "none", color: "transparent" });
        continue;
      }

      const background = getPaintStyle(node, "fills")?.value;
      const color = getSolidPaintColor(fills, boundVariables?.fills ?? boundVariables?.textRangeFills);
      if (background || color) {
        overrides.push({ layer, ...(background ? { background } : {}), ...(color ? { color } : {}) });
      }
    }
    if (overrides.length) paints.set(instance.id, overrides);
  }
  return paints;
}
