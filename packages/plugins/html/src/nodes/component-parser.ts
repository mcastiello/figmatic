import {
  isTypedNode,
  NodesCollection,
  NodeType,
  type FigmaNode,
  type InstanceNode,
  type NodesMap,
  type ParsedComponent,
  FigmaticSeverity,
} from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import type {
  HtmlComponentDescription,
  ComponentSource,
  ComponentTarget,
  ParsedNodeLookup,
  InstanceVariantBinding,
} from "../types";
import { ComponentDescriptionParser } from "../parsers/component-description-parser";
import { ComponentModuleParser } from "../parsers/component-module-parser";
import type { ComponentRegistry } from "../component-registry";
import { kebabCase, nodeSuffix, uniqueAttributeNames } from "../utils/export-names";
import { readHtmlCode, writeHtmlCode } from "../utils/html-code";
import { NodeParser } from "./node-parser";
import { StaticTemplateParser } from "../parsers/static-template-parser";
import { TemplateParser } from "../parsers/template-parser";
import { planVariants } from "../utils/variant-plan";
import { parseVariantLabel, parseVariantValue } from "../utils/variant-values";

type ComponentNodeType = NodeType.Component | NodeType.ComponentSet;

type ComponentMetadata = {
  label: string;
  properties: { type: string; options: string[] }[];
};

type InstanceReferences = {
  children: Map<string, Set<ComponentTarget | undefined>>;
  snapshotImports: Set<ComponentTarget>;
  instanceVariants: Map<string, InstanceVariantBinding>;
  instanceTags: Set<string>;
};

/**
 * Parses component nodes and builds their shared variant templates after document names are allocated.
 */
export class ComponentParser<Type extends ComponentNodeType = NodeType.Component> extends NodeParser<Type> {
  readonly #moduleParser = new ComponentModuleParser();

  /**
   * Keeps the roots that can have their own variant template.
   * @param {readonly (FigmaNode | undefined)[]} nodes Candidate nodes.
   * @returns {FigmaNode[]} Candidate component roots.
   */
  static variantRoots(nodes: readonly (FigmaNode | undefined)[]): FigmaNode[] {
    return nodes.filter((node): node is FigmaNode => node !== undefined && node.type !== NodeType.ComponentSet);
  }

  /**
   * Produces the source fragments consumed by the fixed module template.
   * @param {ComponentSource} source Component definition with its variant nodes.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for layer parser output.
   * @param {string | undefined} packageJsonImport Optional package manifest path.
   * @returns {ParsedComponent} Parsed component module.
   */
  parseModule(
    source: ComponentSource,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
    packageJsonImport?: string,
  ): ParsedComponent {
    const prepared = registry.prepare(source, getParsedNode);
    return this.#moduleParser.parse(source.definition.name, prepared, registry, getParsedNode, packageJsonImport);
  }

  /**
   * Describes the mounted template for a companion Storybook export.
   * @param {ComponentSource} source Component definition with its variant nodes.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for layer parser output.
   * @returns {HtmlComponentDescription} Story metadata from the component parser.
   */
  describe(
    source: ComponentSource,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
  ): HtmlComponentDescription {
    return new ComponentDescriptionParser(registry, getParsedNode).parse(source);
  }

  /**
   * Records the Figma label and authored variant property definitions.
   * @param {Node} node Component or component set from the document.
   * @returns {Promise<ParsedComponent>} Node markup, styles, and component metadata.
   */
  override async parse<Node extends NodesMap[Type]>(node: Node): Promise<ParsedComponent> {
    const parsed = await super.parse(node);
    writeHtmlCode(parsed, HtmlCode.Component, this.#metadata(node));
    this.log(`Component Node ${node.name} parsed`, FigmaticSeverity.Debug, parsed);
    return parsed;
  }

  /**
   * Builds the variant dimensions, selections, and defaults for an exported component.
   * @param {ComponentSource} source Component definition and its variant nodes.
   * @param {boolean} isSet Whether the component owns a set of variants.
   * @param {string} separator Separator used within an authored variant value.
   * @param {string} defaultName Preferred default variant value.
   * @param {ParsedNodeLookup} getParsedNode Lookup for parser output.
   * @returns {import("../types").VariantChoices} Variant rows, dimensions, defaults, and attribute names.
   */
  readChoices(
    source: ComponentSource,
    isSet: boolean,
    separator: string,
    defaultName: string,
    getParsedNode: ParsedNodeLookup,
  ) {
    const dimensions = new Map<string, Set<string>>();
    const pseudoOnlyTypes = new Set<string>();
    const set = NodesCollection.get(source.definition.nodeId);

    if (isSet && set) {
      this.#collectDeclaredTypes(this.#parsedMetadata(set, getParsedNode), dimensions, pseudoOnlyTypes, separator);
    }

    const rows = ComponentParser.variantRoots(source.variantNodes).map((node) => {
      const label = isSet ? this.#parsedMetadata(node, getParsedNode).label : "";
      const variant = parseVariantLabel(label, separator);
      this.#collectVariantTypes(variant, dimensions, pseudoOnlyTypes);
      return { node, ...variant };
    });

    this.#removePseudoOnlyTypes(rows, dimensions, pseudoOnlyTypes, defaultName);
    const defaults = new Map(
      Array.from(dimensions, ([type, values]) => [
        type,
        [values.has(defaultName) ? defaultName : values.values().next().value!],
      ]),
    );
    const variantAttributes = uniqueAttributeNames(
      Array.from(dimensions.keys(), (type) => [type, `data-figma-variant-${kebabCase(type) || "type"}`]),
    );
    return { rows, dimensions, defaults, variantAttributes };
  }

  /**
   * Composes the layer templates and shared variant CSS for a component.
   * @param {ComponentSource} source Figma component definition and variant nodes.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for layer parser output.
   * @returns {import("../types").PreparedComponent} Shared template, variant plan, and instance references.
   */
  prepare(source: ComponentSource, registry: ComponentRegistry, getParsedNode: ParsedNodeLookup) {
    const { nodeId, name, description, variants } = source.definition;
    const target =
      registry.get(nodeId) ?? registry.target(nodeId, name, `component-${nodeSuffix(nodeId)}`, variants.length > 0);
    const { rows, dimensions, defaults, variantAttributes } = registry.variantChoices(source, target.isSet);
    const references: InstanceReferences = {
      children: new Map(),
      snapshotImports: new Set(),
      instanceVariants: new Map(),
      instanceTags: new Set(),
    };
    const nativeInput = this.#mentionsInput(description);
    const nativeInputVariants = new Set(
      variants.filter((variant) => this.#mentionsInput(variant.description)).map(({ nodeId }) => nodeId),
    );

    const templates = rows.map((row) => ({
      ...row,
      element: TemplateParser.parse(
        row.node,
        getParsedNode,
        (instance, insideSnapshot) =>
          this.#recordInstance(instance, !!insideSnapshot, references, registry, getParsedNode),
        {
          input: nativeInput || nativeInputVariants.has(row.node.id),
          styleTokens: registry.styleTokens,
          instancePaintLayers: registry.instancePaintLayers,
          instanceStyleLayers: registry.instanceStyleLayers,
          graphics: registry.graphics,
        },
      ),
    }));
    const plan = planVariants(templates, defaults);
    const selectors = plan.selectors && this.#visualSelectors(plan.selectors);
    const template = StaticTemplateParser.parse(
      target.tag,
      templates.map(({ element }) => element),
      selectors,
    );
    return {
      target,
      templates,
      template,
      plan,
      selectors,
      dimensions,
      defaults: plan.defaults,
      ...references,
      variantAttributes,
    };
  }

  /**
   * Reads component metadata from a node.
   * @param {FigmaNode} node Source layer.
   * @returns {ComponentMetadata} Label and authored variant properties.
   */
  #metadata(node: FigmaNode): ComponentMetadata {
    const properties = isTypedNode(node, NodeType.ComponentSet)
      ? Object.entries(node.definition.componentPropertyDefinitions ?? {}).flatMap(([type, definition]) =>
          definition.type === "VARIANT" ? [{ type, options: definition.variantOptions ?? [] }] : [],
        )
      : [];
    return { label: node.name ?? "", properties };
  }

  /**
   * Reads parser metadata for a node, with a fallback for direct registry callers.
   * @param {FigmaNode} node Source layer.
   * @param {ParsedNodeLookup} getParsedNode Lookup for parser output.
   * @returns {ComponentMetadata} Metadata for the component node.
   */
  #parsedMetadata(node: FigmaNode, getParsedNode: ParsedNodeLookup): ComponentMetadata {
    return (
      readHtmlCode<ComponentMetadata>(getParsedNode(node.id)?.definition, HtmlCode.Component) ?? this.#metadata(node)
    );
  }

  /**
   * Collects variant values declared on a component set.
   * @param {ComponentMetadata} metadata Authored variant property definitions.
   * @param {Map<string, Set<string>>} dimensions Collected dimensions.
   * @param {Set<string>} pseudoOnlyTypes Dimensions with CSS-only values.
   * @param {string} separator Separator used within an authored variant value.
   * @returns {void}
   */
  #collectDeclaredTypes(
    metadata: ComponentMetadata,
    dimensions: Map<string, Set<string>>,
    pseudoOnlyTypes: Set<string>,
    separator: string,
  ): void {
    for (const { type, options } of metadata.properties) {
      const values = new Set<string>();
      for (const option of options) {
        const { values: selected, pseudoClasses } = parseVariantValue(option, separator);
        selected.forEach((value) => values.add(value));
        if (!selected.length && pseudoClasses.length) pseudoOnlyTypes.add(type);
      }
      if (values.size) dimensions.set(type, values);
    }
  }

  /**
   * Adds authored selections and pseudo-only dimensions from one variant label.
   * @param {ReturnType<typeof parseVariantLabel>} variant Parsed variant label.
   * @param {Map<string, Set<string>>} dimensions Collected dimensions.
   * @param {Set<string>} pseudoOnlyTypes Dimensions with CSS-only values.
   * @returns {void}
   */
  #collectVariantTypes(
    variant: ReturnType<typeof parseVariantLabel>,
    dimensions: Map<string, Set<string>>,
    pseudoOnlyTypes: Set<string>,
  ): void {
    variant.pseudoOnlyDimensions.forEach((type) => pseudoOnlyTypes.add(type));
    for (const [type, selections] of variant.values) {
      const values = dimensions.get(type) ?? new Set<string>();
      selections.forEach((selection) => values.add(selection));
      dimensions.set(type, values);
    }
  }

  /**
   * Drops variant dimensions whose only selectable value is the default.
   * @param {readonly ReturnType<typeof parseVariantLabel>[]} rows Parsed component variants.
   * @param {Map<string, Set<string>>} dimensions Collected dimensions.
   * @param {ReadonlySet<string>} pseudoOnlyTypes Dimensions with CSS-only values.
   * @param {string} defaultName Preferred default value.
   * @returns {void}
   */
  #removePseudoOnlyTypes(
    rows: readonly ReturnType<typeof parseVariantLabel>[],
    dimensions: Map<string, Set<string>>,
    pseudoOnlyTypes: ReadonlySet<string>,
    defaultName: string,
  ): void {
    for (const type of pseudoOnlyTypes) {
      const values = dimensions.get(type);
      if (values?.size === 1 && values.has(defaultName)) dimensions.delete(type);
    }
    for (const { values } of rows) {
      for (const type of values.keys()) {
        if (!dimensions.has(type)) values.delete(type);
      }
    }
  }

  /**
   * Checks whether a Figma description opts in to native input markup.
   * @param {string | undefined} description Authored component description.
   * @returns {boolean} Whether the variant uses a native input.
   */
  #mentionsInput(description?: string): boolean {
    return /\binput\b/i.test(description ?? "");
  }

  /**
   * Collects references from rendered instance markup for the module parser.
   * @param {InstanceNode} node Instance placed in the component.
   * @param {boolean} insideSnapshot Whether the instance is inside a fallback snapshot.
   * @param {InstanceReferences} references Accumulated child and enum references.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for layer parser output.
   * @returns {ReturnType<ComponentRegistry["instanceParser"]["compose"]>} Parsed instance markup and references.
   */
  #recordInstance(
    node: InstanceNode,
    insideSnapshot: boolean,
    references: InstanceReferences,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
  ): ReturnType<ComponentRegistry["instanceParser"]["compose"]> {
    const instance = registry.instanceParser.compose(node, registry, getParsedNode);
    const name = instance.attributes["data-figma-instance"];
    if (instance.target || !node.overrides?.length) references.instanceTags.add(instance.tag);

    if (insideSnapshot) {
      if (instance.target) references.snapshotImports.add(instance.target);
    } else {
      const children = references.children.get(name) ?? new Set<ComponentTarget | undefined>();
      children.add(instance.target);
      references.children.set(name, children);
    }
    for (const [key, binding] of instance.variantBindings) references.instanceVariants.set(key, binding);
    return instance;
  }

  /**
   * Allows visual stories to select authored CSS states without pointer or focus events.
   * @param {readonly (readonly string[])[]} variants Live CSS selector conditions per variant.
   * @returns {string[][]} CSS selector conditions with visual story alternatives.
   */
  #visualSelectors(variants: readonly (readonly string[])[]): string[][] {
    return variants.map((conditions, index) => [
      `[data-figma-visual="${index}"]`,
      ...conditions.map((condition) => `${condition}:not([data-figma-visual])`),
    ]);
  }
}
