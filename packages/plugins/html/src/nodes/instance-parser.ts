import {
  Figmatic,
  isTypedNode,
  NodesCollection,
  NodeType,
  type FigmaNode,
  type InstanceNode,
  type ParsedComponent,
  FigmaticSeverity,
} from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import type {
  PaintProperty,
  InstanceVariantBinding,
  InstanceTag,
  ComponentTarget,
  ParsedNodeLookup,
  InstanceOverride,
  InstanceStyleRule,
  StyleTokenReferences,
  TemplateElement,
} from "../types";
import { getNodeRules } from "../utils";
import { escapeHtml, formatVariantAttributeValue } from "../utils/variant-attribute";
import type { ComponentRegistry } from "../component-registry";
import { identifier, nodeSuffix, uniqueNames } from "../utils/export-names";
import { readHtmlCode, writeHtmlCode } from "../utils/html-code";
import { resolveImageFills } from "../utils/image-fills";
import { InstanceStyleParser } from "../parsers/instance-style-parser";
import { NodeParser } from "./node-parser";
import { templateAttributeKey } from "../utils/source-template";
import { instanceModeRules, tokenModes } from "../utils/tokens";
import { parseVariantLabel, parseVariantValue } from "../utils/variant-values";

type InstanceCode = {
  componentId?: string;
  variantLabel: string;
  variantProperties: readonly (readonly [string, string])[];
};

type InstanceDescription = {
  target: ComponentTarget | undefined;
  tag: string;
  selections: Map<string, string[]>;
  ownerId: string;
  choices: ReturnType<ComponentRegistry["componentChoices"]>;
};

type InstancePlacement = {
  styles: Record<string, string>;
  visible: boolean;
  insideSnapshot: boolean;
  renderChild: (child: FigmaNode) => TemplateElement | undefined;
};

type InstanceMarkup = InstanceTag & {
  resolved: boolean;
  target: ComponentTarget | undefined;
  variantBindings: Map<string, InstanceVariantBinding>;
};

type InstanceStyleContext = {
  getParsedNode: ParsedNodeLookup;
  tokenThemeCollection?: string;
  hasGraphic: (id: string) => boolean;
  hasGraphicRoot: (id: string) => boolean;
};

type InstanceStyleOptions = InstanceStyleContext & { delegatedFill: boolean };

export class InstanceParser extends NodeParser<NodeType.Instance> {
  /**
   * Parses a placed instance and records the Figma metadata needed to resolve its component.
   * @param {InstanceNode} node Placed Figma instance.
   * @returns {Promise<ParsedComponent>} Parsed attributes, styles, and instance metadata.
   */
  override async parse(node: InstanceNode): Promise<ParsedComponent> {
    const parsed = await super.parse(node);
    const attributes = { ...parsed.markup.attributes, "data-figma-instance": node.name || node.id };
    const modes = tokenModes(node.definition.explicitVariableModes);
    parsed.markup.attributes = modes ? { ...attributes, "data-figma-modes": modes } : attributes;
    writeHtmlCode(parsed, HtmlCode.Instance, this.readSource(node));
    this.log(`Instance Node ${node.name} parsed`, FigmaticSeverity.Debug, parsed);
    return parsed;
  }

  /**
   * Renders a component reference or its fallback Figma snapshot.
   * @param {InstanceNode} node Placed Figma instance.
   * @param {TemplateElement} layer Parsed instance layer.
   * @param {InstanceTag} description Resolved tag and instance attributes.
   * @param {InstancePlacement} placement Layout and fallback renderer.
   * @returns {TemplateElement} Instance element ready for template composition.
   */
  static renderInstance(
    node: InstanceNode,
    layer: TemplateElement,
    description: InstanceTag,
    placement: InstancePlacement,
  ): TemplateElement {
    const attributes = { ...layer.attributes, ...description.attributes };
    const instanceNodeId = placement.insideSnapshot ? undefined : node.id;
    if (description.resolved === false && node.overrides?.length) {
      return {
        ...layer,
        tag: "div",
        placementKey: description.tag,
        attributes: { ...attributes, "data-figma-instance-snapshot": "" },
        styles: {
          ...getNodeRules(node, false, true),
          ...placement.styles,
          ...(!placement.visible ? { display: "none" } : {}),
        },
        content: "",
        children: node.overrides.map((child) => placement.renderChild(child)).filter((child) => child !== undefined),
        instanceNodeId,
      };
    }
    Object.assign(layer.styles, this.instanceSizing(layer.styles, placement.styles));
    return { ...layer, tag: description.tag, attributes, content: "", instanceNodeId };
  }

  /**
   * Identifies the host paint property that controls a source layer.
   * @param {string} layer Source layer ID.
   * @param {ParsedNodeLookup} getParsedNode Lookup for a parsed Figma node.
   * @returns {PaintProperty} The CSS paint property.
   */
  static paintProperty(layer: string, getParsedNode: ParsedNodeLookup): PaintProperty {
    const svg = getParsedNode(layer)?.definition.code?.[HtmlCode.Vector]?.[0];
    return isTypedNode(NodesCollection.get(layer), NodeType.Text) || svg?.includes('"key":"fill-')
      ? "color"
      : "background";
  }

  /**
   * Resolves the component target and variant selections for a placed instance.
   * @param {InstanceNode} node Placed Figma instance.
   * @param {ComponentRegistry} registry Targets and variant configuration for this export.
   * @param {ParsedNodeLookup} getParsedNode Lookup for a parsed Figma node.
   * @returns {InstanceDescription} Target, tag, and selections to use in the export.
   */
  describe(node: InstanceNode, registry: ComponentRegistry, getParsedNode: ParsedNodeLookup): InstanceDescription {
    const parsed = getParsedNode(node.id)?.definition;
    const source = readHtmlCode<InstanceCode>(parsed, HtmlCode.Instance) ?? this.readSource(node);
    const id = source.componentId ?? node.id;
    const ownerId = registry.owner(id);
    const target = registry.get(ownerId);
    const choices = target?.isSet ? registry.componentChoices(ownerId) : undefined;
    const selections = new Map<string, string[]>();
    if (choices) {
      for (const [type, values] of parseVariantLabel(source.variantLabel, registry.variantSeparator).values) {
        if (choices.dimensions.has(type)) selections.set(type, values);
      }
      for (const [type, value] of source.variantProperties) {
        if (!choices.dimensions.has(type)) continue;
        const { values } = parseVariantValue(value, registry.variantSeparator);
        if (values.length) selections.set(type, values);
        else selections.delete(type);
      }
    }
    const tag = target?.tag ?? registry.tag(`external-${nodeSuffix(id)}`);
    return { target, tag, selections, ownerId, choices };
  }

  /**
   * Builds the placed instance tag, attribute values, and enum references.
   * @param {InstanceNode} node Placed Figma instance.
   * @param {ComponentRegistry} registry Targets, variant configuration, and paints for this export.
   * @param {ParsedNodeLookup} getParsedNode Lookup for a parsed Figma node.
   * @returns {InstanceMarkup} Markup and enum bindings for the enclosing component.
   */
  compose(node: InstanceNode, registry: ComponentRegistry, getParsedNode: ParsedNodeLookup): InstanceMarkup {
    const parsedAttributes = getParsedNode(node.id)?.definition.markup.attributes;
    const instance = this.describe(node, registry, getParsedNode);
    const attributes: Record<string, string> = {
      "data-figma-instance": parsedAttributes?.["data-figma-instance"] ?? (node.name || node.id),
    };
    if (instance.target) this.#addPaintAttributes(node.id, instance.target, registry, getParsedNode, attributes);
    const variantBindings = this.#addVariantAttributes(instance, attributes);

    const modes = parsedAttributes?.["data-figma-modes"] ?? tokenModes(node.definition.explicitVariableModes);
    if (modes) attributes["data-figma-modes"] = modes;
    return {
      tag: instance.tag,
      attributes,
      resolved: Boolean(instance.target),
      target: instance.target,
      variantBindings,
    };
  }

  /**
   * Adds reactive overrides for the source component's fills.
   * @param {string} instanceId Placed Figma instance ID.
   * @param {ComponentTarget} target Referenced component.
   * @param {ComponentRegistry} registry Source paints and tokens.
   * @param {ParsedNodeLookup} getParsedNode Lookup for parsed layer metadata.
   * @param {Record<string, string>} attributes Markup attributes to update.
   * @returns {void}
   */
  #addPaintAttributes(
    instanceId: string,
    target: ComponentTarget,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
    attributes: Record<string, string>,
  ): void {
    for (const paint of registry.instancePaints.get(instanceId) ?? []) {
      const graphicAttributes = registry.graphicFillAttributes.get(paint.layer);
      if (graphicAttributes?.size && paint.color !== undefined) {
        for (const attribute of graphicAttributes) attributes[attribute] = paint.color;
        continue;
      }
      const property = InstanceParser.paintProperty(paint.layer, getParsedNode);
      const attribute = registry.paintAttribute(target.id, paint.layer, property);
      const value = paint[property];
      if (attribute && value !== undefined) attributes[attribute] = resolveImageFills(value, registry.imageFills);
    }
  }

  /**
   * Adds authored variant overrides and records the referenced enum members.
   * @param {InstanceDescription} instance Target component and its selected values.
   * @param {Record<string, string>} attributes Markup attributes to update.
   * @returns {Map<string, InstanceVariantBinding>} Enum bindings keyed by template attribute.
   */
  #addVariantAttributes(
    { choices, selections, target }: InstanceDescription,
    attributes: Record<string, string>,
  ): Map<string, InstanceVariantBinding> {
    const bindings = new Map<string, InstanceVariantBinding>();
    if (!target || !choices || !selections.size) return bindings;

    const typeNames = uniqueNames(choices.dimensions.keys());
    for (const [type, values] of selections) {
      const attribute = choices.variantAttributes.get(type);
      const defaults = choices.defaults.get(type);
      const usesDefault =
        values.length === defaults?.length && values.every((value, index) => value === defaults[index]);
      if (!attribute || !values.length || usesDefault) continue;

      const value = values.map(formatVariantAttributeValue).join(",");
      attributes[attribute] = value;
      const enumMembers = uniqueNames(choices.dimensions.get(type) ?? []);
      if (!values.every((selected) => enumMembers.has(selected))) continue;
      bindings.set(templateAttributeKey(target.tag, attribute, escapeHtml(value)), {
        child: target,
        enumName: identifier(target.name) + typeNames.get(type) + "Value",
        members: new Map(values.map((selected) => [selected, enumMembers.get(selected)!])),
      });
    }
    return bindings;
  }

  /**
   * Compares a placement with its source and prepares CSS for its overridden layers.
   * @param {InstanceNode} node Placed Figma instance.
   * @param {readonly InstanceOverride[]} overrides Matched source and snapshot layers in Figma order.
   * @param {ComponentRegistry} registry Delegated paints and style tokens for this export.
   * @param {InstanceStyleContext} context Parsed layers, graphics, and mode context.
   * @returns {InstanceStyleRule[]} CSS rules in cascade order.
   */
  styleRules(
    node: InstanceNode,
    overrides: readonly InstanceOverride[],
    registry: ComponentRegistry,
    context: InstanceStyleContext,
  ): InstanceStyleRule[] {
    const explicitModeOverrides = new Set(
      (node.definition.overrides ?? []).flatMap(({ id, overriddenFields }) =>
        overriddenFields.includes("explicitVariableModes") ? [id] : [],
      ),
    );
    return overrides
      .flatMap((entry) => {
        const delegatedFill = this.#hasDelegatedFill(node.id, entry, registry, context.getParsedNode);
        const options = { ...context, delegatedFill };
        return this.#styleTargets(entry).flatMap((target) =>
          this.#styleRulesForTarget(node.id, target, registry.styleTokens, options, explicitModeOverrides),
        );
      })
      .filter(({ declarations }) => declarations.length > 0);
  }

  /**
   * Checks whether a reactive instance attribute already supplies this layer’s fill.
   * @param {string} instanceId Placed Figma instance ID.
   * @param {InstanceOverride} entry Matched source and snapshot layer.
   * @param {ComponentRegistry} registry Authored paints and graphic fill attributes.
   * @param {ParsedNodeLookup} getParsedNode Lookup for parser output.
   * @returns {boolean} Whether the fill should be omitted from the CSS overrides.
   */
  #hasDelegatedFill(
    instanceId: string,
    entry: InstanceOverride,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
  ): boolean {
    if (entry.root || entry.path.length !== 1) return false;
    const sourceId = entry.source.id;
    const property = registry.graphicFillAttributes.has(sourceId)
      ? "color"
      : InstanceParser.paintProperty(sourceId, getParsedNode);
    return (registry.instancePaints.get(instanceId) ?? []).some(
      (paint) => paint.layer === sourceId && paint[property] !== undefined,
    );
  }

  /**
   * Includes the referenced component root when an override still uses the same nested component.
   * @param {InstanceOverride} entry Matched source and snapshot layer.
   * @returns {InstanceOverride[]} Placement and optional inner component root.
   */
  #styleTargets(entry: InstanceOverride): InstanceOverride[] {
    if (
      entry.root ||
      !isTypedNode(entry.source, NodeType.Instance) ||
      !isTypedNode(entry.override, NodeType.Instance)
    ) {
      return [entry];
    }
    const component = entry.source.component;
    if (!component || component.id !== entry.override.component?.id) return [entry];
    return [entry, { ...entry, root: true, source: component, path: [...entry.path, component.id] }];
  }

  /**
   * Produces layer, child placement, and token mode rules for one override target.
   * @param {string} instanceId Placed Figma instance ID.
   * @param {InstanceOverride} target Matched source and snapshot layer.
   * @param {StyleTokenReferences} styleTokens Saved styles for the export.
   * @param {InstanceStyleOptions} options Graphic and delegated fill context.
   * @param {ReadonlySet<string>} explicitModeOverrides Snapshot layers whose mode overrides replace source modes.
   * @returns {InstanceStyleRule[]} Rules for this source path.
   */
  #styleRulesForTarget(
    instanceId: string,
    target: InstanceOverride,
    styleTokens: StyleTokenReferences,
    options: InstanceStyleOptions,
    explicitModeOverrides: ReadonlySet<string>,
  ): InstanceStyleRule[] {
    const path = [instanceId, ...target.path];
    const rules: InstanceStyleRule[] = InstanceStyleParser.layerDeltas(
      target,
      options.getParsedNode,
      styleTokens,
      options,
    ).map(({ rules: styles, part, svgSource }) => ({
      path,
      declarations: this.#cssDeclarations(styles),
      part,
      svgSource,
    }));
    const sourceId = target.source.id;
    if (!options.hasGraphic(sourceId)) {
      for (const { layer, rules: styles } of InstanceStyleParser.childPlacementDeltas(target)) {
        rules.push({ path: [...path.slice(0, -1), layer], declarations: this.#cssDeclarations(styles) });
      }
    }

    const sourceModes = target.source.definition.explicitVariableModes;
    if (target.root && !Object.keys(sourceModes ?? {}).length) return rules;
    const placedModes = target.override.definition.explicitVariableModes;
    const modes = explicitModeOverrides.has(target.override.id) ? placedModes : { ...sourceModes, ...placedModes };
    const svgSource = !options.hasGraphicRoot(sourceId) && options.hasGraphic(sourceId) ? sourceId : undefined;
    for (const { declarations, guard } of instanceModeRules(sourceModes, modes, options.tokenThemeCollection)) {
      rules.push({ path, declarations, modeGuard: guard, svgSource });
    }
    return rules;
  }

  /**
   * Formats ordered style values as CSS declarations.
   * @param {Readonly<Record<string, string>>} styles CSS properties and values.
   * @returns {string[]} CSS declarations in property order.
   */
  #cssDeclarations(styles: Readonly<Record<string, string>>): string[] {
    return Object.entries(styles).map(([property, value]) => `${property}: ${value};`);
  }

  /**
   * Captures the raw component source before the export registry is available.
   * @param {InstanceNode} node Placed Figma instance.
   * @returns {InstanceCode} Source component ID and raw variant data.
   */
  private readSource(node: InstanceNode): InstanceCode {
    const { componentId, componentProperties } = node.definition;
    const variantLabel = node.component?.name ?? Figmatic.fileData?.components?.[componentId ?? node.id]?.name ?? "";
    const variantProperties = Object.entries(componentProperties ?? {}).flatMap(([type, property]) =>
      property.type === "VARIANT" && typeof property.value === "string" ? [[type, property.value] as const] : [],
    );
    return { componentId, variantLabel, variantProperties };
  }
}
