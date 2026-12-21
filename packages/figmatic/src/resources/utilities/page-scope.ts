import { NodeType, type FigmaFile, type NodeData } from "../../types";
import type { WithColorValues } from "../parse/color";

type FileData = WithColorValues<FigmaFile>;
type PageNode = WithColorValues<NodeData>;

export function matchesPageName(name: unknown, filters?: readonly (string | RegExp)[]): boolean {
  return (
    !filters?.length ||
    (typeof name === "string" &&
      filters.some((filter) =>
        typeof filter === "string" ? filter.toLowerCase() === name.toLowerCase() : name.search(filter) !== -1,
      ))
  );
}

export function scopeFileToPages(file: FileData, filters?: readonly (string | RegExp)[]): FileData {
  if (!filters?.length) return file;

  const included = new Set<string>();
  const excluded = new Set<string>();
  const references = new Set<string>();

  function visit(node: PageNode, selected: boolean): void {
    if (node.type === NodeType.Component || node.type === NodeType.ComponentSet) {
      (selected ? included : excluded).add(node.id);
    }
    if (selected && node.type === NodeType.Instance && "componentId" in node && typeof node.componentId === "string") {
      references.add(node.componentId);
    }
    node.children?.forEach((child) => visit(child, selected));
  }

  const children = (file.document.children ?? []).filter((page) => {
    const selected = page.type !== NodeType.Canvas || matchesPageName(page.name, filters);
    visit(page, selected);
    return selected;
  });

  // Keep metadata for external components referenced by selected instances.
  const components = Object.fromEntries(
    Object.entries(file.components ?? {}).filter(
      ([id, component]) => included.has(id) || (component.remote === true && references.has(id) && !excluded.has(id)),
    ),
  );
  const setIds = new Set(Object.values(components).map(({ componentSetId }) => componentSetId));
  const componentSets = Object.fromEntries(
    Object.entries(file.componentSets ?? {}).filter(
      ([id]) => included.has(id) || (setIds.has(id) && !excluded.has(id)),
    ),
  );
  return { ...file, document: { ...file.document, children }, components, componentSets };
}
