import { Figmatic, isTypedNode, NodesCollection, NodeType, type FigmaNode } from "@mcastiello/figmatic";
import type {
  ComponentTarget,
  ComponentSource,
  ParsedNodeLookup,
  PreparedComponent,
  VariantChoices,
  HtmlAssemblyParsers,
  PaintProperty,
  InstanceStyleRule,
  TemplateElement,
} from "./types";
import { ComponentParser } from "./nodes/component-parser";
import {
  exportPathSegment,
  identifier,
  kebabCase,
  nodeSuffix,
  normalizeTagPrefix,
  uniqueAttributeNames,
} from "./utils/export-names";
import { collectInstanceOverrides } from "./utils/instance-overrides";
import { collectInstancePaints } from "./utils/instance-paints";
import { InstanceParser } from "./nodes/instance-parser";
import { NodeParser } from "./nodes/node-parser";

type LoadedFile = NonNullable<typeof Figmatic.fileData>;
type ComponentEntry = Pick<ComponentTarget, "id" | "name" | "isSet">;

const reservedClassNames = new Set([
  "CustomElementConstructor",
  "FigmaticComponent",
  "HTMLElement",
  "HTMLTemplateElement",
  "InstanceType",
  "Readonly",
  "Record",
  "ReturnType",
]);

/**
 * Tracks document-wide names, sources, overrides, and preparation caches for one export.
 */
export class ComponentRegistry {
  /**
   * Allocates a unique page folder.
   * @param {string} base Preferred folder name.
   * @param {string} id Figma page ID.
   * @param {Set<string>} used Already allocated folder names.
   * @param {string} suffix Fallback collision suffix.
   * @returns {string} Allocated folder name.
   */
  #uniqueStem(base: string, id: string, used: Set<string>, suffix: string): string {
    let stem = base;
    if (used.has(stem)) {
      stem += `-${nodeSuffix(id)}`;
      while (used.has(stem)) stem += `-${suffix}`;
    }
    used.add(stem);
    return stem;
  }

  /**
   * Finds the page that contains the given node.
   * @param {FigmaNode | undefined} node Figma node.
   * @returns {FigmaNode | undefined} Containing page.
   */
  #pageOf(node: FigmaNode | undefined): FigmaNode | undefined {
    for (let ancestor = node; ancestor; ancestor = ancestor.parent) {
      if (isTypedNode(ancestor, NodeType.Canvas)) return ancestor;
    }
  }

  readonly #getParsedNode: ParsedNodeLookup;
  readonly #file = Figmatic.fileData;
  readonly #targets = new Map<string, ComponentTarget>();
  readonly #owners = new Map<string, string>();
  readonly #members = new Map<string, string[]>();
  readonly #prepared = new Map<string, PreparedComponent>();
  readonly #variantChoices = new Map<string, VariantChoices>();
  readonly #references = new Map<string, Set<string>>();
  readonly #renderableReferences = new Map<string, Set<string>>();
  readonly #liveComponents = new Map<string, boolean>();
  readonly #pageFolders = new Map<string, string>();
  readonly #paintLayerNames = new Map<string, ReadonlyMap<string, string>>();

  readonly variantSeparator: string;
  readonly defaultVariant: string;
  readonly tagPrefix: string;
  readonly styleTokens = new Map<string, ReadonlyMap<string, string>>();
  readonly graphics = new Map<string, TemplateElement>();
  readonly graphicFillAttributes = new Map<string, Set<string>>();
  imageFills: ReadonlyMap<string, string> = new Map();
  readonly instanceStyles = new Map<string, InstanceStyleRule[]>();
  readonly instanceStyleLayers = new Set<string>();
  readonly instancePaints = collectInstancePaints();
  readonly instancePaintLayers = new Set(
    Array.from(this.instancePaints.values()).flatMap((paints) => paints.map(({ layer }) => layer)),
  );

  /**
   * Indexes the exportable components and their shared names.
   * @param {string | undefined} variantSeparator Separator for Figma variant values.
   * @param {string | undefined} defaultVariant Preferred baseline variant.
   * @param {string | undefined} tagPrefix Prefix for generated custom element tags.
   * @param {ParsedNodeLookup} getParsedNode Lookup for node parser output.
   * @param {HtmlAssemblyParsers} parsers Active plugin parsers for component and instance assembly.
   */
  constructor(
    variantSeparator?: string,
    defaultVariant?: string,
    tagPrefix?: string,
    getParsedNode: ParsedNodeLookup = () => undefined,
    private readonly parsers: HtmlAssemblyParsers = {
      [NodeType.Component]: new ComponentParser<NodeType.Component>(),
      [NodeType.ComponentSet]: new ComponentParser<NodeType.ComponentSet>(),
      [NodeType.Instance]: new InstanceParser(),
    },
  ) {
    this.#getParsedNode = getParsedNode;
    this.variantSeparator = variantSeparator?.trim() ? variantSeparator : ";";
    this.defaultVariant = defaultVariant?.trim() || "Default";
    this.tagPrefix = normalizeTagPrefix(tagPrefix);
    const file = this.#file;
    if (!file) return;

    this.#indexPageFolders();
    this.#indexComponentTargets(file);
    this.#indexPaintLayerNames();
  }

  /**
   * Gets the active plugin's parser for placed component instances.
   * @returns {InstanceParser} Parser that owns instance markup and overrides.
   */
  get instanceParser(): InstanceParser {
    return this.parsers[NodeType.Instance];
  }

  /**
   * Gets the parser used to assemble a component module.
   * @param {ComponentSource} source Component or component set being exported.
   * @returns {ComponentParser<NodeType.Component> | ComponentParser<NodeType.ComponentSet>} Active component parser.
   */
  parserFor(source: ComponentSource): HtmlAssemblyParsers[NodeType.Component | NodeType.ComponentSet] {
    const { nodeId, variants } = source.definition;
    const isSet = this.get(nodeId)?.isSet ?? variants.length > 0;
    return this.parsers[isSet ? NodeType.ComponentSet : NodeType.Component];
  }

  /**
   * Reserves a unique output folder for each Figma page.
   * @returns {void}
   */
  #indexPageFolders(): void {
    const usedFolders = new Set<string>();
    for (const page of NodesCollection.getByType(NodeType.Canvas)) {
      const base = exportPathSegment(page.name ?? "") || "page";
      this.#pageFolders.set(page.id, this.#uniqueStem(base, page.id, usedFolders, "page"));
    }
  }

  /**
   * Records component membership and collects standalone components and component sets in document order.
   * @param {LoadedFile} file Active Figma file.
   * @returns {ComponentEntry[]} Source identities eligible for export.
   */
  #indexComponentMembership(file: LoadedFile): ComponentEntry[] {
    const entries: ComponentEntry[] = [];
    for (const [id, component] of Object.entries(file.components ?? {})) {
      const setId = component.componentSetId;
      if (setId) {
        this.#owners.set(id, setId);
        const members = this.#members.get(setId) ?? [];
        members.push(id);
        this.#members.set(setId, members);
      } else {
        entries.push({ id, name: component.name, isSet: false });
      }
    }
    for (const [id, set] of Object.entries(file.componentSets ?? {})) {
      entries.push({ id, name: set.name, isSet: true });
    }
    return entries;
  }

  /**
   * Allocates stable export names for all renderable component identities.
   * @param {LoadedFile} file Active Figma file.
   * @returns {void}
   */
  #indexComponentTargets(file: LoadedFile): void {
    const exportable = this.#indexComponentMembership(file)
      .filter(({ id }) => this.#variantNodes(id).some(NodeParser.isRenderable))
      .map((entry) => ({ ...entry, base: exportPathSegment(entry.name) || "component" }));
    // Reserve authored names such as "Icon-v1" before assigning duplicate suffixes.
    const reservedStems = new Set(exportable.map(({ base }) => base));
    const nextVersions = new Map<string, number>();
    for (const { id, name, isSet, base } of exportable) {
      let version = nextVersions.get(base) ?? 0;
      let stem = base;
      if (version) {
        while (reservedStems.has(`${base}-v${version}`)) version++;
        stem = `${base}-v${version}`;
        reservedStems.add(stem);
      }
      nextVersions.set(base, version + 1);

      const target = this.target(id, name, stem, isSet);
      if (version) target.displayName = `${name} (v${version})`;
      this.#targets.set(id, target);
    }
  }

  /**
   * Allocates shared reactive paint names for each component and its overridden layers.
   * @returns {void}
   */
  #indexPaintLayerNames(): void {
    const layersByOwner = new Map<string, Set<string>>();
    for (const [instanceId, paints] of this.instancePaints) {
      const instance = NodesCollection.get(instanceId);
      const source = isTypedNode(instance, NodeType.Instance) ? instance.component : undefined;
      if (!source) continue;
      const ownerId = this.owner(source.id);
      if (!this.get(ownerId)) continue;

      const layers = layersByOwner.get(ownerId) ?? new Set<string>();
      for (const { layer } of paints) layers.add(layer);
      layersByOwner.set(ownerId, layers);
    }
    for (const [ownerId, layers] of layersByOwner) {
      const bases = Array.from(layers)
        .sort()
        .map((layerId) => [layerId, kebabCase(NodesCollection.get(layerId)?.name ?? "") || "layer"] as const);
      this.#paintLayerNames.set(ownerId, uniqueAttributeNames(bases));
    }
  }

  /**
   * Indexes generated SVG parts by the source layer referenced by instance style rules.
   * @returns {Map<string, TemplateElement[]>} Graphic parts for each source layer.
   */
  #indexGraphicParts(): Map<string, TemplateElement[]> {
    const partsBySource = new Map<string, TemplateElement[]>();
    const visit = (element: TemplateElement): void => {
      const sourceId = element.svgPaintAttributes?.[0]?.sourceId;
      if (sourceId !== undefined) {
        const parts = partsBySource.get(sourceId) ?? [];
        parts.push(element);
        partsBySource.set(sourceId, parts);
      }
      element.children.forEach(visit);
    };
    this.graphics.forEach(visit);
    return partsBySource;
  }

  /**
   * Indexes styles for overrides registered on particular instance placements.
   * @param {ParsedNodeLookup} getParsedNode Lookup for node parser output.
   * @param {string | undefined} tokenThemeCollection Theme collection name or ID.
   * @returns {void}
   */
  prepareInstanceStyles(getParsedNode: ParsedNodeLookup, tokenThemeCollection?: string): void {
    const graphicParts = this.#indexGraphicParts();
    const context = {
      getParsedNode,
      tokenThemeCollection,
      hasGraphic: (nodeId: string) => this.graphics.has(nodeId) || graphicParts.has(nodeId),
      hasGraphicRoot: (nodeId: string) => this.graphics.has(nodeId),
    };
    for (const [instanceId, overrides] of collectInstanceOverrides()) {
      const instance = NodesCollection.get(instanceId);
      if (!isTypedNode(instance, NodeType.Instance)) continue;
      const component = instance.component;
      if (!component || !this.get(this.owner(component.id))) continue;

      const rules = this.instanceParser.styleRules(instance, overrides, this, context);
      if (!rules.length) continue;
      this.instanceStyles.set(instanceId, rules);
      for (const { path, svgSource } of rules) {
        for (const segment of path) this.instanceStyleLayers.add(segment);
        if (svgSource === undefined) continue;
        for (const part of graphicParts.get(svgSource) ?? []) {
          part.attributes["data-figma-style-svg-id"] = svgSource;
        }
      }
    }
  }

  /**
   * Finds the allocated paint override attribute for a component layer.
   * @param {string} target Owning component ID.
   * @param {string} layer Source layer ID.
   * @param {PaintProperty} property CSS paint property.
   * @returns {string | undefined} Generated attribute name.
   */
  paintAttribute(target: string, layer: string, property: PaintProperty): string | undefined {
    const name = this.#paintLayerNames.get(target)?.get(layer);
    return name && `data-figma-paint-${name}-${property}`;
  }

  /**
   * Prefixes a generated element tag stem.
   * @param {string} stem Allocated tag stem.
   * @returns {string} Base custom element tag.
   */
  tag(stem: string): string {
    return `${this.tagPrefix}-${stem}`;
  }

  /**
   * Creates the module and tag identity for an exported component.
   * @param {string} id Figma component ID.
   * @param {string} name Authored component name.
   * @param {string} stem Unique module name stem.
   * @param {boolean} isSet Whether the identity belongs to a component set.
   * @returns {ComponentTarget} Component export identity.
   */
  target(id: string, name: string, stem: string, isSet: boolean): ComponentTarget {
    const page = this.#pageOf(NodesCollection.get(id)) ?? this.#pageOf(this.#variantNodes(id)[0]);
    const folder = this.#pageFolders.get(page?.id ?? "");
    const module = folder ? `${folder}/${stem}.ts` : `${stem}.ts`;
    const classIdentifier = identifier(name);
    const className = reservedClassNames.has(classIdentifier) ? `${classIdentifier}2` : classIdentifier;
    return { id, name, module, tag: this.tag(stem), className, isSet, pageName: page?.name };
  }

  /**
   * Resolves a component variant to its exported owner.
   * @param {string} id Figma component or variant ID.
   * @returns {string} Exported owner ID.
   */
  owner(id: string): string {
    return this.#owners.get(id) ?? id;
  }

  /**
   * Looks up an exported component identity.
   * @param {string} id Exported owner ID.
   * @returns {ComponentTarget | undefined} Identity of the exported component.
   */
  get(id: string): ComponentTarget | undefined {
    return this.#targets.get(id);
  }

  /**
   * Finds the renderable root candidates for an owner.
   * @param {string} id Exported owner ID.
   * @returns {FigmaNode[]} Registered source variant nodes.
   */
  #variantNodes(id: string): FigmaNode[] {
    return ComponentParser.variantRoots((this.#members.get(id) ?? [id]).map((nodeId) => NodesCollection.get(nodeId)));
  }

  /**
   * Looks up the component source and its registered variants.
   * @param {string} id Exported owner ID.
   * @returns {ComponentSource | undefined} Source for component preparation.
   */
  source(id: string): ComponentSource | undefined {
    const target = this.get(id);
    const metadata = target?.isSet ? this.#file?.componentSets?.[id] : this.#file?.components?.[id];
    if (!metadata || !target) return;
    const variants = (this.#members.get(id) ?? []).flatMap((nodeId) => {
      const variant = this.#file?.components?.[nodeId];
      return variant ? [{ nodeId, name: variant.name, description: variant.description }] : [];
    });
    return {
      definition: { nodeId: id, name: metadata.name, description: metadata.description, variants },
      variantNodes: this.#variantNodes(id),
    };
  }

  /**
   * Finds direct child component dependencies.
   * @param {string} id Exported owner ID.
   * @param {boolean} renderableOnly Whether to follow only layers the template can render.
   * @returns {Set<string>} Child component IDs.
   */
  #dependencies(id: string, renderableOnly = false): Set<string> {
    const cache = renderableOnly ? this.#renderableReferences : this.#references;
    const cached = cache.get(id);
    if (cached) return cached;

    const references = new Set<string>();
    const visit = (node: FigmaNode): void => {
      if (renderableOnly && !NodeParser.isRenderable(node)) return;
      if (isTypedNode(node, NodeType.Instance)) {
        const target = node.definition.componentId;
        if (target) references.add(this.owner(target));
        if (!target || !this.get(this.owner(target))) node.overrides?.forEach(visit);
        return;
      }
      node.children.forEach(visit);
    };
    this.source(id)?.variantNodes.forEach(visit);
    cache.set(id, references);
    return references;
  }

  /**
   * Checks whether a graphic export would flatten localizable text or interactive descendants.
   * @param {FigmaNode} node The layer being considered for a graphic export.
   * @param {boolean} [followInstances] Whether to check referenced components.
   * @returns {boolean} Whether the layer requires live markup.
   */
  requiresLiveMarkup(node: FigmaNode, followInstances = true): boolean {
    if (!NodeParser.isRenderable(node)) return false;
    if (isTypedNode(node, NodeType.Text)) return true;
    if (!isTypedNode(node, NodeType.Instance)) {
      return node.children.some((child) => this.requiresLiveMarkup(child, followInstances));
    }

    const componentId = node.definition.componentId;
    const owner = componentId && this.owner(componentId);
    if (followInstances && owner && this.get(owner) && this.#requiresLiveComponent(owner)) return true;
    return node.overrides?.some((child) => this.requiresLiveMarkup(child, followInstances)) ?? false;
  }

  /**
   * Searches the renderable component graph for localizable text and interactive variants.
   * @param {string} owner The resolved component or set ID.
   * @returns {boolean} Whether this component or a reachable component requires live markup.
   */
  #requiresLiveComponent(owner: string): boolean {
    const cached = this.#liveComponents.get(owner);
    if (cached !== undefined) return cached;

    const reachable = new Set([owner]);
    for (const id of reachable) {
      const known = this.#liveComponents.get(id);
      if (known === false) continue;
      if (
        known ||
        this.#hasInteractiveVariants(id) ||
        this.source(id)?.variantNodes.some((node) => this.requiresLiveMarkup(node, false))
      ) {
        this.#liveComponents.set(id, true);
        this.#liveComponents.set(owner, true);
        return true;
      }

      for (const dependency of this.#dependencies(id, true)) reachable.add(dependency);
    }

    for (const id of reachable) this.#liveComponents.set(id, false);
    return false;
  }

  /**
   * Checks the CSS states parsed with the active export's variant separator.
   * @param {string} id The resolved component or set ID.
   * @returns {boolean} Whether a visible variant has a CSS pseudo class.
   */
  #hasInteractiveVariants(id: string): boolean {
    if (!this.get(id)?.isSet) return false;
    const choices = this.componentChoices(id);
    return (
      choices?.rows.some(({ node, pseudoClasses }) => pseudoClasses.length > 0 && NodeParser.isRenderable(node)) ??
      false
    );
  }

  /**
   * Checks whether a child can be read during template initialization.
   * @param {ComponentTarget} parent Component that declares the template.
   * @param {ComponentTarget} child Referenced component.
   * @returns {boolean} Whether the import avoids a cycle.
   */
  canInterpolate(parent: ComponentTarget, child: ComponentTarget): boolean {
    // A circular import can leave the child's class uninitialized when this template is evaluated.
    const pending = new Set([child.id]);
    for (const id of pending) {
      if (id === parent.id) return false;
      for (const dependency of this.#dependencies(id)) pending.add(dependency);
    }
    return true;
  }

  /**
   * Reads or caches the parser's variant model for a component.
   * @param {ComponentSource} component Source node and its variant metadata.
   * @param {boolean} isSet Whether the source is a component set.
   * @returns {VariantChoices} Parsed variant choices.
   */
  variantChoices(component: ComponentSource, isSet: boolean): VariantChoices {
    const id = component.definition.nodeId;
    const cached = this.#variantChoices.get(id);
    if (cached) return cached;
    const parser = this.parsers[isSet ? NodeType.ComponentSet : NodeType.Component];
    const choices = parser.readChoices(
      component,
      isSet,
      this.variantSeparator,
      this.defaultVariant,
      this.#getParsedNode,
    );
    this.#variantChoices.set(id, choices);
    return choices;
  }

  /**
   * Looks up variant choices for a referenced component set.
   * @param {string} id Component set ID.
   * @returns {VariantChoices | undefined} Choices for the component set.
   */
  componentChoices(id: string): VariantChoices | undefined {
    const cached = this.#variantChoices.get(id);
    if (cached) return cached;
    const source = this.source(id);
    return source && this.variantChoices(source, true);
  }

  /**
   * Produces and caches the shared component template model.
   * @param {ComponentSource} component Source node and its variants.
   * @param {ParsedNodeLookup} getParsedNode Lookup for node parser output.
   * @returns {PreparedComponent} Prepared component model.
   */
  prepare(component: ComponentSource, getParsedNode: ParsedNodeLookup): PreparedComponent {
    const id = component.definition.nodeId;
    const cached = this.#prepared.get(id);
    if (cached) return cached;
    const prepared = this.parserFor(component).prepare(component, this, getParsedNode);
    this.#prepared.set(id, prepared);
    return prepared;
  }
}
