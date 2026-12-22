import { isTypedNode, NodesCollection, NodeType, type FigmaNode, type InstanceNode } from "@mcastiello/figmatic";
import type { InstanceOverride } from "../types";

type OverrideGroups = Map<string, Map<string, InstanceOverride>>;

/**
 * Checks for a layer within the owner?s tree and before the next instance boundary.
 * @param {FigmaNode} layer Candidate source or snapshot layer.
 * @param {FigmaNode} owner Component or placement that owns the tree.
 * @returns {boolean} Whether the layer belongs to that owner.
 */
function isOwnedLayer(layer: FigmaNode, owner: FigmaNode): boolean {
  for (let ancestor = layer.parent; ancestor; ancestor = ancestor.parent) {
    if (ancestor.id === owner.id) return true;
    if (isTypedNode(ancestor, NodeType.Instance)) return false;
  }
  return false;
}

/**
 * Pairs a source layer with its placement snapshot along a nested Figma path.
 * @param {InstanceNode} instance Placement that contains the snapshot.
 * @param {readonly string[]} path Source IDs relative to the placement.
 * @returns {Pick<InstanceOverride, "source" | "override"> | undefined} Matching layers when the whole path can be resolved.
 */
function resolveLayer(
  instance: InstanceNode,
  path: readonly string[],
): Pick<InstanceOverride, "source" | "override"> | undefined {
  let sourceOwner = instance.component;
  let snapshotOwner = instance;
  let id = instance.id.startsWith("I") ? instance.id : `I${instance.id}`;
  for (const [index, layer] of path.entries()) {
    if (!sourceOwner) return;
    id += `;${layer}`;
    const source = NodesCollection.get(layer);
    const override = NodesCollection.get(id);
    if (!source || !override || !isOwnedLayer(source, sourceOwner) || !isOwnedLayer(override, snapshotOwner)) return;
    if (index === path.length - 1) return { source, override };
    if (!isTypedNode(source, NodeType.Instance) || !isTypedNode(override, NodeType.Instance)) return;
    // The placed nested instance can use a swapped component.
    sourceOwner = override.component;
    snapshotOwner = override;
  }
}

/**
 * Merges overridden fields for repeated paths within the same placement.
 * @param {OverrideGroups} groups Overrides indexed by placement and source path.
 * @param {string} owner Placed instance ID.
 * @param {InstanceOverride} entry Source, snapshot, and overridden fields.
 * @returns {void}
 */
function addOverride(groups: OverrideGroups, owner: string, entry: InstanceOverride): void {
  if (!entry.fields.length) return;
  const overrides = groups.get(owner) ?? new Map<string, InstanceOverride>();
  const key = JSON.stringify(entry.path);
  const existing = overrides.get(key);
  overrides.set(key, existing ? { ...existing, fields: [...new Set([...existing.fields, ...entry.fields])] } : entry);
  groups.set(owner, overrides);
}

/**
 * Collects placement overrides from Figma records and resolved snapshot data.
 * @returns {ReadonlyMap<string, InstanceOverride[]>} Matched overrides indexed by placed instance ID.
 */
export function collectInstanceOverrides(): ReadonlyMap<string, InstanceOverride[]> {
  const groups: OverrideGroups = new Map();
  for (const instance of NodesCollection.getByType(NodeType.Instance)) {
    const source = instance.component;
    if (!source) continue;

    const instanceModes = Object.entries(instance.definition.explicitVariableModes ?? {});
    const sourceModes = source.definition.explicitVariableModes;
    if (
      instanceModes.some(
        ([collection, mode]) => sourceModes?.[collection] !== undefined && sourceModes[collection] !== mode,
      )
    ) {
      addOverride(groups, instance.id, {
        source,
        override: instance,
        path: [source.id],
        fields: ["explicitVariableModes"],
        root: true,
      });
    }

    const prefix = instance.id.startsWith("I") ? `${instance.id};` : `I${instance.id};`;
    for (const { id, overriddenFields: fields } of instance.definition.overrides ?? []) {
      if (id === instance.id) {
        addOverride(groups, id, { source, override: instance, path: [source.id], fields, root: true });
      } else if (id.startsWith(prefix)) {
        const path = id.slice(prefix.length).split(";");
        const nodes = resolveLayer(instance, path);
        if (nodes) addOverride(groups, instance.id, { ...nodes, path, fields });
      }
    }
  }

  // A snapshot can carry an explicit mode or resolved property without an override record.
  for (const snapshot of NodesCollection.values()) {
    const boundary = snapshot.id.lastIndexOf(";");
    if (boundary < 0 || !snapshot.id.startsWith("I")) continue;
    const sourceId = snapshot.id.slice(boundary + 1);
    const visibleProperty = NodesCollection.get(sourceId)?.definition.componentPropertyReferences?.visible;
    const modes = Object.entries(snapshot.definition.explicitVariableModes ?? {});
    if (!modes.length && !visibleProperty) continue;

    const host = snapshot.id.slice(0, boundary);
    const instance = NodesCollection.get(host.includes(";") ? host : host.slice(1));
    if (!isTypedNode(instance, NodeType.Instance)) continue;
    const path = [sourceId];
    const nodes = resolveLayer(instance, path);
    if (!nodes) continue;

    const fields: string[] = [];
    const sourceModes = nodes.source.definition.explicitVariableModes;
    if (modes.some(([collection, mode]) => sourceModes?.[collection] !== mode)) fields.push("explicitVariableModes");

    const visibility = visibleProperty ? instance.definition.componentProperties?.[visibleProperty] : undefined;
    if (
      visibility?.type === "BOOLEAN" &&
      typeof visibility.value === "boolean" &&
      (nodes.source.definition.visible !== false) !== (nodes.override.definition.visible !== false)
    ) {
      fields.push("visible");
    }
    addOverride(groups, instance.id, { ...nodes, path, fields });
  }

  return new Map(Array.from(groups, ([id, entries]) => [id, [...entries.values()]]));
}
