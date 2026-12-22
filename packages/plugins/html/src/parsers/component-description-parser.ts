import {
  isTypedNode,
  LayoutSizing,
  NodesCollection,
  NodeType,
  type FigmaNode,
  type InstanceNode,
} from "@mcastiello/figmatic";
import type {
  EditableText,
  StoryInstance,
  StoryComponent,
  HtmlComponentDescription,
  ComponentSource,
  ParsedNodeLookup,
  PreparedComponent,
  InstanceSlot,
} from "../types";
import { getPaintStyle } from "../utils/styles";
import { matchVariantIndex } from "../utils/variant-selection";
import type { ComponentRegistry } from "../component-registry";
import { resolveImageFills } from "../utils/image-fills";
import { instanceStyleCss } from "../utils/instance-style-css";
import { styleTokenReference } from "../utils/style-tokens";
import { NodeParser } from "../nodes/node-parser";
import { tokenModes } from "../utils/tokens";

type TextContext = {
  slots: string[];
  names: string[];
  visited: ReadonlySet<string>;
  parentInstance?: InstanceNode;
};

/**
 * Reads story metadata from the same parsed template slots that the HTML component mounts.
 */
export class ComponentDescriptionParser {
  /**
   * Creates a description parser for one export.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for node parser output.
   */
  constructor(
    private readonly registry: ComponentRegistry,
    private readonly getParsedNode: ParsedNodeLookup,
  ) {}

  /**
   * Describes a component's authored variants and editable child and text slots.
   * @param {ComponentSource} source Component definition and its variant nodes.
   * @returns {HtmlComponentDescription} Metadata consumed by Storybook.
   */
  parse(source: ComponentSource): HtmlComponentDescription {
    const component = this.registry.prepare(source, this.getParsedNode);
    const { target } = component;
    const pseudoClasses = [...new Set(component.templates.flatMap((variant) => variant.pseudoClasses))];
    const stories = new Map<string, StoryComponent>();
    this.#describePlayground(component, stories);
    const visualCss = this.#visualCss(component);
    return {
      name: source.definition.name,
      ...(target.pageName ? { pageName: target.pageName } : {}),
      playground: { root: target.tag, components: Object.fromEntries(stories) },
      ...(target.displayName ? { displayName: target.displayName } : {}),
      module: target.module,
      className: target.className,
      tagName: target.tag,
      ...(pseudoClasses.length ? { pseudoClasses } : {}),
      variantAttributes: Object.fromEntries(component.variantAttributes),
      ...(visualCss ? { visualCss } : {}),
      ...this.#describeSetBackground(source.definition.nodeId),
      variants: component.templates.map((variant, index) => this.#describeVariant(component, variant, index)),
    };
  }

  /**
   * Renders extra selectors for authored CSS states in Visuals stories.
   * @param {PreparedComponent} component Parsed component template and variant conditions.
   * @returns {string | undefined} Override stylesheet used only by Storybook.
   */
  #visualCss(component: PreparedComponent): string | undefined {
    if (!component.visualSelectors) return;
    const css = instanceStyleCss(
      "__FIGMATIC_STORY_HOST__",
      component.template.visualCss ?? "",
      component.templates.map(({ element }) => element),
      this.registry.instanceStyles,
      component.template.instances,
      component.visualSelectors,
      "__FIGMATIC_STORY_TAG__",
    );
    return resolveImageFills(css, this.registry.imageFills);
  }

  /**
   * Describes a component set's background and inherited variable modes.
   * @param {string} nodeId Figma component set ID.
   * @returns {Pick<HtmlComponentDescription, "background" | "backgroundModes">} Authored story background.
   */
  #describeSetBackground(nodeId: string): Pick<HtmlComponentDescription, "background" | "backgroundModes"> {
    const set = NodesCollection.get(nodeId);
    if (!isTypedNode(set, NodeType.ComponentSet) || !NodeParser.isRenderable(set)) return {};
    const paint = getPaintStyle(set, "fills");
    if (!paint) return {};

    const { styles } = set.definition;
    const value = styleTokenReference(
      this.registry.styleTokens,
      styles?.fill ?? styles?.fills,
      "background",
      paint.value,
    );
    const rules = value === paint.value ? paint.rules : { background: value };
    const background = Object.fromEntries(
      Object.entries(rules).map(([property, value]) => [property, resolveImageFills(value, this.registry.imageFills)]),
    );
    const backgroundModes = this.#declaredModes(set);
    return { background, ...(backgroundModes ? { backgroundModes } : {}) };
  }

  /**
   * Reads the closest explicit variable mode for each collection.
   * @param {FigmaNode | undefined} node Starting layer.
   * @returns {string | undefined} Serialized modes for the story.
   */
  #declaredModes(node: FigmaNode | undefined): string | undefined {
    const modes = new Map<string, string>();
    for (let ancestor = node; ancestor; ancestor = ancestor.parent) {
      for (const [collection, mode] of Object.entries(ancestor.definition.explicitVariableModes ?? {})) {
        if (!modes.has(collection)) modes.set(collection, mode);
      }
    }
    return tokenModes(Object.fromEntries(modes));
  }

  /**
   * Resolves the parsed source and authored selections for a mounted instance.
   * @param {string} nodeId Figma instance ID from the rendered slot.
   * @returns {object | undefined} Mounted instance, parsed child template, and authored selections.
   */
  #child(nodeId: string) {
    const instance = NodesCollection.get(nodeId);
    if (!isTypedNode(instance, NodeType.Instance)) return;
    const { ownerId, selections } = this.registry.instanceParser.describe(instance, this.registry, this.getParsedNode);
    const source = this.registry.source(ownerId);
    if (!source) return;
    return { instance, component: this.registry.prepare(source, this.getParsedNode), selections };
  }

  /**
   * Collects Playground metadata recursively through mounted instance slots.
   * @param {PreparedComponent} prepared Parsed component model.
   * @param {Map<string, StoryComponent>} stories Descriptions collected by tag.
   * @returns {void}
   */
  #describePlayground(prepared: PreparedComponent, stories: Map<string, StoryComponent>): void {
    const key = prepared.target.tag;
    if (stories.has(key)) return;
    const variants: StoryComponent["variants"] = [];
    stories.set(key, {
      defaults: Object.fromEntries(prepared.defaults),
      choices: Object.fromEntries(Array.from(prepared.dimensions, ([type, values]) => [type, [...values]])),
      variantAttributes: Object.fromEntries(prepared.variantAttributes),
      ...(prepared.template.tracksVariantState ? { interactive: true } : {}),
      variants,
    });
    prepared.template.instances.forEach((slots, index) => {
      const instances = this.#describePlaygroundSlots(slots, stories);
      const cssState = prepared.templates[index].pseudoClasses.length > 0;
      const texts = prepared.template.texts[index].map(({ id, attribute, label, value, target, runs }) => ({
        id,
        attribute,
        label,
        value: cssState ? "" : value,
        target,
        ...(runs && !cssState ? { runs } : {}),
      }));
      const selections = prepared.plan.options[index];
      const authoredSelections = Object.fromEntries(prepared.templates[index].values);
      variants.push({
        ...(selections ? { selections, authoredSelections } : {}),
        ...(cssState ? { cssState: true } : {}),
        texts,
        instances,
      });
    });
  }

  /**
   * Describes the mounted child occurrences for one variant.
   * @param {readonly InstanceSlot[]} slots Rendered instance slots in template order.
   * @param {Map<string, StoryComponent>} stories Descriptions collected by tag.
   * @returns {StoryInstance[]} Child occurrence metadata.
   */
  #describePlaygroundSlots(slots: readonly InstanceSlot[], stories: Map<string, StoryComponent>): StoryInstance[] {
    const occurrenceByName = new Map<string, number>();
    return slots.flatMap(({ id, name, nodeId }) => {
      const occurrence = (occurrenceByName.get(name) ?? 0) + 1;
      occurrenceByName.set(name, occurrence);
      const child = this.#child(nodeId);
      if (!child) return [];
      this.#describePlayground(child.component, stories);
      return [
        {
          slot: id,
          name,
          occurrence,
          component: child.component.target.tag,
          selections: Object.fromEntries(child.selections),
        },
      ];
    });
  }

  /**
   * Describes one authored variant as a Visuals story.
   * @param {PreparedComponent} component Parsed component model.
   * @param {PreparedComponent["templates"][number]} variant Parsed template variant.
   * @param {number} index Index of the rendered variant.
   * @returns {HtmlComponentDescription["variants"][number]} Authored story metadata.
   */
  #describeVariant(
    component: PreparedComponent,
    variant: PreparedComponent["templates"][number],
    index: number,
  ): HtmlComponentDescription["variants"][number] {
    const { node, values } = variant;
    const modes = this.#declaredModes(node.parent);
    const dimensions = this.#authoredDimensions(node);
    const restingRow = component.plan.storyBaselines[index];
    const selections = component.plan.options[restingRow] ?? Object.fromEntries([...component.defaults, ...values]);
    return {
      name: component.target.isSet && node.name ? node.name : "Default",
      selections: Object.fromEntries(Object.entries(selections).map(([type, values]) => [type, [...values]])),
      texts: this.#collectTexts(component, restingRow >= 0 ? restingRow : index, {
        slots: [],
        names: [],
        visited: new Set(),
      }),
      ...(modes ? { modes } : {}),
      ...(component.plan.interactive ? { visual: index } : {}),
      ...dimensions,
    };
  }

  /**
   * Reads the authored component dimensions used for story capture.
   * @param {FigmaNode} node Source variant node.
   * @returns {Pick<HtmlComponentDescription["variants"][number], "size" | "fillSize">} Authored and fill-axis dimensions.
   */
  #authoredDimensions(node: FigmaNode): Pick<HtmlComponentDescription["variants"][number], "size" | "fillSize"> {
    if (!isTypedNode(node, NodeType.Component)) return {};
    const { absoluteBoundingBox, layoutSizingHorizontal, layoutSizingVertical, size } = node.definition;
    const width = size?.x ?? absoluteBoundingBox?.width;
    const height = size?.y ?? absoluteBoundingBox?.height;
    if (width === undefined && height === undefined) return {};
    const fillSize = {
      width: layoutSizingHorizontal === LayoutSizing.Fill ? width : undefined,
      height: layoutSizingVertical === LayoutSizing.Fill ? height : undefined,
    };
    return {
      size: { width, height },
      ...(fillSize.width !== undefined || fillSize.height !== undefined ? { fillSize } : {}),
    };
  }

  /**
   * Collects text slots and the applied text overrides for a mounted variant.
   * @param {PreparedComponent} prepared Parsed component model.
   * @param {number} variant Resting variant index.
   * @param {TextContext} context Instance path and parent occurrence.
   * @returns {EditableText[]} Text bindings in template order.
   */
  #collectTexts(prepared: PreparedComponent, variant: number, context: TextContext): EditableText[] {
    const key = `${prepared.target.tag}:${variant}`;
    if (context.visited.has(key)) return [];
    const visited = new Set(context.visited).add(key);
    const overrides = this.#instanceOverrides(context.parentInstance);
    const cssState = !!prepared.templates[variant]?.pseudoClasses.length;
    const texts = (prepared.template.texts[variant] ?? []).map(
      ({ id, attribute, label, value, target, nodeId, runs }) => {
        const authored = cssState ? "" : this.#textValue(nodeId, value, context.parentInstance, overrides);
        return {
          id,
          attribute,
          label: [...context.names, label].join(" / "),
          value: authored,
          target,
          ...(runs && !cssState && authored === value ? { runs } : {}),
          ...(context.slots.length ? { instances: context.slots } : {}),
        };
      },
    );
    for (const { id, nodeId, name } of prepared.template.instances[variant] ?? []) {
      const child = this.#child(nodeId);
      if (!child) continue;
      const selected = new Map([...child.component.defaults, ...child.selections]);
      const index = matchVariantIndex(child.component.plan.options, selected);
      const override = overrides.get(nodeId);
      texts.push(
        ...this.#collectTexts(child.component, index, {
          slots: [...context.slots, id],
          names: [...context.names, name],
          visited,
          parentInstance: cssState ? undefined : isTypedNode(override, NodeType.Instance) ? override : child.instance,
        }),
      );
    }
    return texts;
  }

  /**
   * Indexes override nodes by their source layer identifiers within an occurrence.
   * @param {InstanceNode | undefined} instance Placed component instance.
   * @returns {Map<string, FigmaNode>} Overrides for the occurrence.
   */
  #instanceOverrides(instance?: InstanceNode): Map<string, FigmaNode> {
    const overrides = new Map<string, FigmaNode>();
    for (const node of instance?.overrides ?? []) this.#indexOverride(node, overrides);
    return overrides;
  }

  /**
   * Adds one override subtree to an occurrence-local index.
   * @param {FigmaNode} node Snapshot override node.
   * @param {Map<string, FigmaNode>} overrides Mutable override index.
   * @returns {void}
   */
  #indexOverride(node: FigmaNode, overrides: Map<string, FigmaNode>): void {
    const sourceId = node.id.split(";").at(-1) ?? node.id;
    overrides.set(sourceId, node);
    node.children.forEach((child) => this.#indexOverride(child, overrides));
  }

  /**
   * Reads an exposed text property or text snapshot for an occurrence.
   * @param {string | undefined} nodeId Source text node ID.
   * @param {string} fallback Authored text without the override.
   * @param {InstanceNode | undefined} instance Placed instance.
   * @param {ReadonlyMap<string, FigmaNode>} overrides Snapshot overrides by source.
   * @returns {string} Authored text for the occurrence.
   */
  #textValue(
    nodeId: string | undefined,
    fallback: string,
    instance: InstanceNode | undefined,
    overrides: ReadonlyMap<string, FigmaNode>,
  ): string {
    if (!nodeId || !instance) return fallback;
    const layer = NodesCollection.get(nodeId);
    const propertyRef = layer?.definition.componentPropertyReferences?.characters;
    const property = propertyRef ? instance.definition.componentProperties?.[propertyRef] : undefined;
    if (property?.type === "TEXT" && typeof property.value === "string") return property.value;
    const override = overrides.get(nodeId);
    return isTypedNode(override, NodeType.Text) ? override.content : fallback;
  }
}
