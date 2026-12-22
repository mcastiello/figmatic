import type {
  TextControl,
  InstanceSlot,
  InstanceAttributes,
  StaticTemplateOutput,
  CssRules,
  TemplateElement,
  TextField,
  VariantStateSelector,
} from "../types";
import { escapeHtml } from "../utils/variant-attribute";
import { variantClass } from "../utils/variant-selection";
import { textFieldName } from "../utils/text-fields";

type SiblingRows = Map<number, { key: string; layer: TemplateElement }[]>;
type Slot = { key: string; elements: Map<number, TemplateElement>; positions?: Map<number, number> };
type PropertyVariants = Map<string, Map<string, number[]>>;
type RuleGroup = { selected?: number[]; rules: Map<string, string> };

const sourceMarkers = new Set([
  "data-figma-style-id",
  "data-figma-style-svg-id",
  "data-figma-style-part",
  "data-figma-layer",
  "data-figma-modes",
  "data-figma-fill",
]);
const svgGeometry = new Set([
  "d",
  "viewBox",
  "preserveAspectRatio",
  "fill",
  "stroke",
  "fill-rule",
  "clip-rule",
  "fill-opacity",
  "stroke-opacity",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
]);

class Stylesheet {
  readonly #rules = new Map<
    string,
    { name: string; selector?: string; visualSelector?: string; declarations: string }
  >();

  /**
   * Tracks shared rules and variant visibility for one component.
   * @param {readonly number[]} variants All variant indices.
   * @param {readonly (readonly string[])[] | undefined} selectors Natural selectors for each variant.
   * @param {readonly (readonly string[])[] | undefined} visualSelectors Storybook-only selectors for each variant.
   */
  constructor(
    private readonly variants: readonly number[],
    private readonly selectors?: readonly (readonly string[])[],
    private readonly visualSelectors?: readonly (readonly string[])[],
  ) {}

  /**
   * Finds the scope prefix that selects the active variants.
   * @param {readonly number[] | undefined} active Indices where the declaration applies.
   * @returns {string | undefined} Selector prefix, or undefined when no variant is selectable.
   */
  #selector(active?: readonly number[]): string | undefined {
    if (!active || active.length === this.variants.length) return "";
    const selectors = this.selectors;
    if (selectors) {
      return this.#condition(active, selectors);
    }

    const allActive = new Set(active);
    const exclude = active.length > this.variants.length / 2;
    const indices = exclude ? this.variants.filter((index) => !allActive.has(index)) : active;
    const classes = indices.map((index) => `.${variantClass(index)}`).join(", ");
    if (exclude) return `:scope:not(${classes}) `;
    return classes.includes(",") ? `:scope:is(${classes}) ` : `:scope${classes} `;
  }

  /**
   * Builds a scope condition from the selectors of the active rows.
   * @param {readonly number[]} active Indices where a rule is active.
   * @param {readonly (readonly string[])[]} selectors Conditions grouped by authored row.
   * @returns {string | undefined} The qualified scope selector, if any row is selectable.
   */
  #condition(active: readonly number[], selectors: readonly (readonly string[])[]): string | undefined {
    const suffixes = [...new Set(active.flatMap((index) => selectors[index] ?? []))];
    if (!suffixes.length) return;
    if (suffixes.includes("")) return ":scope ";
    const condition = suffixes.length === 1 ? suffixes[0] : `:is(${suffixes.join(", ")})`;
    return `:scope${condition} `;
  }

  /**
   * Reuses or allocates a class for a block of CSS declarations.
   * @param {ReadonlyMap<string, string>} rules CSS properties in precedence order.
   * @param {readonly number[] | undefined} active Indices where the declarations apply.
   * @param {string} pseudo Optional pseudo-element suffix.
   * @returns {string | undefined} Class name when there are declarations to emit.
   */
  rule(rules: ReadonlyMap<string, string>, active?: readonly number[], pseudo = ""): string | undefined {
    if (!rules.size) return;
    const condition = this.#selector(active);
    const visualCondition =
      active && active.length < this.variants.length && this.visualSelectors
        ? this.#condition(active, this.visualSelectors)
        : undefined;
    if (condition === undefined && visualCondition === undefined) return;
    const declarations = Array.from(rules, ([property, value]) => /* language=CSS */ `    ${property}: ${value};`).join(
      "\n",
    );
    const key = JSON.stringify([condition, visualCondition, pseudo, declarations]);
    let rule = this.#rules.get(key);
    if (!rule) {
      const name = `f${this.#rules.size.toString(36)}`;
      const layer = "." + name + pseudo;
      rule = {
        name,
        ...(condition === undefined ? {} : { selector: condition + layer }),
        ...(visualCondition === undefined ? {} : { visualSelector: visualCondition + layer }),
        declarations,
      };
      this.#rules.set(key, rule);
    }
    return rule.name;
  }

  /**
   * Indexes layer values and the variants that share each value.
   * @param {ReadonlyMap<number, CssRules>} rules CSS declarations for each variant.
   * @returns {PropertyVariants} Variant indices grouped by property and value.
   */
  #propertyVariants(rules: ReadonlyMap<number, CssRules>): PropertyVariants {
    const properties: PropertyVariants = new Map();
    for (const [index, declarations] of rules) {
      for (const [property, value] of Object.entries(declarations)) {
        const values = properties.get(property) ?? new Map<string, number[]>();
        const selected = values.get(value) ?? [];
        selected.push(index);
        values.set(value, selected);
        properties.set(property, values);
      }
    }
    return properties;
  }

  /**
   * Groups CSS declarations that apply to the same variants of a layer.
   * @param {PropertyVariants} properties Values grouped by property and active variant.
   * @param {number} presentVariantCount Number of variants that contain the layer.
   * @returns {Map<string, RuleGroup>} Declaration groups in stylesheet order.
   */
  #groupDeclarations(properties: PropertyVariants, presentVariantCount: number): Map<string, RuleGroup> {
    const groups = new Map<string, RuleGroup>();
    for (const [property, values] of properties) {
      for (const [value, indices] of values) {
        const selected = indices.length === presentVariantCount ? undefined : indices;
        const key = selected?.join(",") ?? "";
        const group = groups.get(key) ?? { selected, rules: new Map() };
        group.rules.set(property, value);
        groups.set(key, group);
      }
    }
    return groups;
  }

  /**
   * Appends layer classes for declarations shared among variants.
   * @param {Map<number, CssRules>} rules CSS declarations for each variant.
   * @param {string[]} classes Class names already assigned to the layer.
   * @param {string} pseudo Optional pseudo-element suffix.
   * @returns {void}
   */
  elementStyles(rules: Map<number, CssRules>, classes: string[], pseudo = ""): void {
    // Keep an invariant declaration on the layer itself. Combine differences that share a variant selector.
    const groups = this.#groupDeclarations(this.#propertyVariants(rules), rules.size);
    for (const { selected, rules } of groups.values()) {
      const name = this.rule(rules, selected, pseudo);
      if (name) classes.push(name);
    }
  }

  /**
   * Registers a visibility class for variants that lack the layer.
   * @param {readonly number[]} active Indices where the layer is present.
   * @returns {string | undefined} Visibility class when there are inactive variants.
   */
  hideOutside(active: readonly number[]): string | undefined {
    const present = new Set(active);
    const inactive = this.variants.filter((index) => !present.has(index));
    if (inactive.length) return this.rule(new Map([["display", "none !important"]]), inactive);
  }

  /**
   * Groups identical declarations and scopes the stylesheet to the component.
   * @param {string} tag Component custom element tag.
   * @param {boolean} hasInstanceSnapshots Whether the template contains fallback instance snapshots.
   * @param {boolean} [visual] Whether to serialize the Storybook-only rules.
   * @param {ReadonlyMap<number, readonly string[]>} [activeStates] Styles that change runtime-managed layers.
   * @returns {string} Scoped component CSS.
   */
  serialize(
    tag: string,
    hasInstanceSnapshots: boolean,
    visual = false,
    activeStates?: ReadonlyMap<number, readonly string[]>,
  ): string {
    const groups = new Map<string, string[]>();
    if (activeStates?.size) {
      groups.set("    --figmatic-active-variant: initial;", [":scope"]);
      for (const [index, selectors] of activeStates) {
        groups.set(
          "    --figmatic-active-variant: " + index + ";",
          selectors.map((selector) => ":scope" + selector),
        );
      }
    }
    for (const rule of this.#rules.values()) {
      const selector = visual ? rule.visualSelector : rule.selector;
      if (!selector) continue;
      const selectors = groups.get(rule.declarations) ?? [];
      selectors.push(selector);
      groups.set(rule.declarations, selectors);
    }
    if (!groups.size) return "";
    const css = Array.from(
      groups,
      ([declarations, selectors]) => /* language=CSS */ `  ${selectors.join(",\n  ")} {\n${declarations}\n  }`,
    ).join("\n");
    const instanceBoundary = hasInstanceSnapshots
      ? "[data-figma-instance]:not([data-figma-instance-snapshot])"
      : "[data-figma-instance]";
    return /* language=CSS */ `@scope (${tag}) to (:scope ${instanceBoundary} > *) {\n${css}\n}`;
  }
}

export class StaticTemplateParser {
  /**
   * Returns the layer's rendered attributes in stable order.
   * @param {TemplateElement} element Candidate template layer.
   * @returns {[string, string][]} Stable attribute names and values.
   */
  #stableAttributes(element: TemplateElement): [string, string][] {
    return Object.entries(element.attributes)
      .filter(([name]) => !["class", "style", "data-figma-text", "data-figma-instance-id"].includes(name))
      .sort(([left], [right]) => left.localeCompare(right));
  }

  /**
   * Checks whether a layer represents a mounted component placement.
   *
   * @param {TemplateElement} element Candidate template layer.
   * @returns {boolean} Whether the element is a live instance with a source placement.
   */
  #isLiveInstance(element: TemplateElement): boolean {
    return (
      element.instanceNodeId !== undefined &&
      element.attributes["data-figma-instance"] !== undefined &&
      element.attributes["data-figma-instance-snapshot"] === undefined
    );
  }

  /**
   * Checks whether a slot attribute can change with the selected variant.
   *
   * @param {TemplateElement} element Candidate template layer.
   * @param {string} name Attribute name.
   * @returns {boolean} Whether the active variant supplies the value.
   */
  #isLayerOverride(element: TemplateElement, name: string): boolean {
    if (sourceMarkers.has(name)) return true;
    if (this.#isLiveInstance(element)) {
      return (
        ["data-figma-variants", "data-figma-paints"].includes(name) ||
        ["data-figma-variant-", "data-figma-paint-", "data-figma-svg-"].some((prefix) => name.startsWith(prefix))
      );
    }
    const vector =
      (element.tag === "svg" && element.key === "svg") ||
      (element.tag === "path" && /^(fill|stroke)-\d+-\d+$/.test(element.key));
    return vector && svgGeometry.has(name);
  }

  /**
   * Finds the attributes that distinguish sibling slots.
   *
   * @param {TemplateElement} element Candidate template layer.
   * @returns {[string, string][]} Stable slot identity attributes.
   */
  #slotAttributes(element: TemplateElement): [string, string][] {
    return this.#stableAttributes(element).filter(([name]) => !this.#isLayerOverride(element, name));
  }

  /**
   * Identifies layers used by the editable component API.
   *
   * @param {TemplateElement} element Candidate template layer.
   * @returns {boolean} Whether the element is the value, placeholder, or label.
   */
  #isInputPart(element: TemplateElement): boolean {
    return ["data-figma-input", "data-figma-input-field", "data-figma-placeholder", "data-figma-input-label"].some(
      (name) => name in element.attributes,
    );
  }

  /**
   * Gives each authored sibling a name and a local occurrence within its parent.
   *
   * @param {ReadonlyMap<number, readonly TemplateElement[]>} variants Sibling layers for every row.
   * @param {boolean} root Whether the candidate layers are variant roots.
   * @returns {SiblingRows} Structural slot keys and their authored layer data.
   */
  #siblingRows(variants: ReadonlyMap<number, readonly TemplateElement[]>, root: boolean): SiblingRows {
    const rows: SiblingRows = new Map();
    for (const [variant, elements] of variants) {
      const occurrences = new Map<string, number>();
      rows.set(
        variant,
        elements.map((layer) => {
          const signature = JSON.stringify([
            root ? "" : layer.name || layer.key,
            layer.tag,
            layer.placementKey,
            this.#slotAttributes(layer),
            layer.text ? undefined : layer.content || undefined,
            layer.text?.label,
            layer.text?.target,
          ]);
          const occurrence = occurrences.get(signature) ?? 0;
          occurrences.set(signature, occurrence + 1);
          return { key: JSON.stringify([signature, occurrence]), layer };
        }),
      );
    }
    return rows;
  }

  /**
   * Aligns equivalent siblings and preserves the order authored in each variant.
   *
   * @param {Map<number, TemplateElement[]>} variants Sibling layers for each variant.
   * @param {boolean} root Whether the candidate layers are variant roots.
   * @param {boolean} flex Whether CSS order can reproduce differences in sibling order.
   * @returns {Slot[]} Shared template slots in render order.
   */
  #mergeSiblings(variants: Map<number, TemplateElement[]>, root = false, flex = false): Slot[] {
    const rows = this.#siblingRows(variants, root);
    const slots = new Map<string, Slot>();
    for (const [variant, siblings] of rows) {
      for (const [position, { key, layer }] of siblings.entries()) {
        const slot = slots.get(key) ?? { key, elements: new Map(), positions: flex ? new Map() : undefined };
        slot.elements.set(variant, layer);
        slot.positions?.set(variant, position);
        slots.set(key, slot);
      }
    }
    if (slots.size < 2 || rows.size < 2) return [...slots.values()];
    if (!flex) return this.#sortSiblings(rows, slots) ?? this.#mergeConflictingSiblings(rows);
    const ordered = [...slots.values()];
    this.#restoreFlexOrder(ordered, variants.keys());
    return ordered;
  }

  /**
   * Orders shared slots against the authored relative order in all variant rows.
   *
   * @param {SiblingRows} rows Authored sibling positions by variant.
   * @param {ReadonlyMap<string, Slot>} slots Shared layers in first-occurrence order.
   * @returns {Slot[] | undefined} An order that satisfies every row, if one exists.
   */
  #sortSiblings(rows: SiblingRows, slots: ReadonlyMap<string, Slot>): Slot[] | undefined {
    const incoming = new Map([...slots.keys()].map((key) => [key, 0]));
    const followers = new Map<string, Set<string>>();
    for (const siblings of rows.values()) {
      for (let position = 1; position < siblings.length; position++) {
        const previous = siblings[position - 1].key;
        const { key } = siblings[position];
        const next = followers.get(previous) ?? new Set<string>();
        if (next.has(key)) continue;
        next.add(key);
        followers.set(previous, next);
        incoming.set(key, incoming.get(key)! + 1);
      }
    }

    const ordered: Slot[] = [];
    while (incoming.size) {
      let available: string | undefined;
      for (const [key, count] of incoming) {
        if (count !== 0) continue;
        available = key;
        break;
      }
      if (available === undefined) return;
      ordered.push(slots.get(available)!);
      incoming.delete(available);
      for (const key of followers.get(available) ?? []) incoming.set(key, incoming.get(key)! - 1);
    }
    return ordered;
  }

  /**
   * Preserves each variant's DOM order when the shared layers have conflicting positions.
   *
   * @param {SiblingRows} rows Authored sibling positions by variant.
   * @returns {Slot[]} Slots with distinct occurrences where the authored order conflicts.
   */
  #mergeConflictingSiblings(rows: SiblingRows): Slot[] {
    const slots: Slot[] = [];
    for (const [variant, siblings] of rows) {
      let cursor = 0;
      for (const { key, layer } of siblings) {
        let index = slots.findIndex((slot, position) => position >= cursor && slot.key === key);
        if (index === -1) {
          index = cursor;
          slots.splice(index, 0, { key, elements: new Map() });
        }
        slots[index].elements.set(variant, layer);
        cursor = index + 1;
      }
    }
    return slots;
  }

  /**
   * Generates CSS order only when the shared markup changes an authored flex order.
   *
   * @param {readonly Slot[]} slots Shared sibling layers in DOM order.
   * @param {Iterable<number>} variants Authored rows using those layers.
   * @returns {void}
   */
  #restoreFlexOrder(slots: readonly Slot[], variants: Iterable<number>): void {
    const reordered = Array.from(variants).some((variant) =>
      slots
        .filter((slot) => slot.elements.has(variant))
        .some((slot, position) => slot.positions?.get(variant) !== position),
    );
    if (!reordered) return;
    for (const slot of slots) {
      for (const [index, layer] of slot.elements) {
        const order = String(slot.positions!.get(index));
        slot.elements.set(index, { ...layer, styles: { ...layer.styles, order } });
      }
    }
  }

  /**
   * Renders escaped attributes and wraps long opening tags at the template indentation.
   * @param {string} tag HTML tag name.
   * @param {Record<string, string>} values Attributes in render order.
   * @param {string | undefined} indent Whitespace before the opening tag.
   * @returns {string} Formatted opening tag.
   */
  #openingTag(tag: string, values: Record<string, string>, indent?: string): string {
    const attributes = Object.entries(values).map(([name, value]) => `${name}="${escapeHtml(value)}"`);
    const inline = /* language=HTML */ `<${[tag, ...attributes].join(" ")}>`;
    if (indent === undefined || !attributes.length || indent.length + inline.length <= 120) return inline;

    return [`<${tag}`, ...attributes.map((attribute) => `${indent}  ${attribute}`), `${indent}>`].join("\n");
  }

  /**
   * Merges variant markup and builds the scoped styles for a component.
   * @param {string} tag Component custom element tag.
   * @param {ReadonlyArray<TemplateElement | undefined>} variants Template roots in variant order.
   * @param {readonly (readonly string[])[] | undefined} selectors Natural selectors for each variant.
   * @param {readonly (readonly string[])[] | undefined} visualSelectors Storybook-only selectors for each variant.
   * @param {readonly VariantStateSelector[]} [stateSelectors] Reachable CSS transitions from ordinary rows.
   * @returns {StaticTemplateOutput} Shared HTML, CSS, text controls, and instance slots.
   */
  static parse(
    tag: string,
    variants: ReadonlyArray<TemplateElement | undefined>,
    selectors?: readonly (readonly string[])[],
    visualSelectors?: readonly (readonly string[])[],
    stateSelectors?: readonly VariantStateSelector[],
  ): StaticTemplateOutput {
    return new StaticTemplateParser(variants, selectors, visualSelectors, stateSelectors).#parse(tag);
  }

  /**
   * Finds a native input owned by the current component.
   *
   * @param {TemplateElement | undefined} element Current template layer.
   * @returns {boolean} Whether the layer contains an owned native input.
   */
  static containsInput(element: TemplateElement | undefined): boolean {
    if (!element || "data-figma-instance" in element.attributes) return false;
    return (
      (element.tag === "input" && "data-figma-input" in element.attributes) ||
      element.children.some(StaticTemplateParser.containsInput)
    );
  }

  readonly #hasInput: boolean;
  readonly #allVariants: number[];
  readonly #stylesheet: Stylesheet;
  readonly #texts: TextControl[][];
  readonly #instances: InstanceSlot[][];
  readonly #runtimeSlots: number[][] | undefined;
  readonly #instanceAttributes: Record<number, Record<string, InstanceAttributes>> = {};
  readonly #fields = new Map<string, TextField>();
  readonly #textAttributes = new Set<string>();
  readonly #textProperties = new Set<string>();
  #markerCount = 0;
  #instanceCount = 0;
  #layerCount = 0;
  #runtimeSlotCount = 0;
  #hasInstanceSnapshots = false;

  /**
   * Prepares shared template state for one component.
   * @param {ReadonlyArray<TemplateElement | undefined>} variants Template roots in variant order.
   * @param {readonly (readonly string[])[] | undefined} selectors Natural selectors for each variant.
   * @param {readonly (readonly string[])[] | undefined} visualSelectors Storybook-only selectors for each variant.
   * @param {readonly VariantStateSelector[]} [stateSelectors] Reachable CSS transitions from ordinary rows.
   */
  constructor(
    private readonly variants: ReadonlyArray<TemplateElement | undefined>,
    selectors?: readonly (readonly string[])[],
    private readonly visualSelectors?: readonly (readonly string[])[],
    private readonly stateSelectors: readonly VariantStateSelector[] = [],
  ) {
    this.#hasInput = variants.some(StaticTemplateParser.containsInput);
    this.#allVariants = variants.map((_, index) => index);
    this.#stylesheet = new Stylesheet(this.#allVariants, selectors, visualSelectors);
    this.#texts = this.#allVariants.map(() => []);
    this.#instances = this.#allVariants.map(() => []);
    this.#runtimeSlots = this.stateSelectors.length ? this.#allVariants.map(() => []) : undefined;
  }

  /**
   * Builds a shared template and its per-variant control metadata.
   * @param {string} tag Component custom element tag.
   * @returns {StaticTemplateOutput} Shared HTML, CSS, text controls, and instance slots.
   */
  #parse(tag: string): StaticTemplateOutput {
    const variants = this.variants.map((variant, index): [number, TemplateElement[]] => [
      index,
      variant ? [variant] : [],
    ]);
    const roots = this.#mergeSiblings(new Map(variants), true);
    const html = roots.map((root) => this.#renderSlot(root, this.#allVariants, [], "")).join("\n");
    const activeStates = this.#activeStates();
    return {
      html,
      css: this.#stylesheet.serialize(tag, this.#hasInstanceSnapshots, false, activeStates),
      ...(this.visualSelectors
        ? { visualCss: this.#stylesheet.serialize("__FIGMATIC_STORY_HOST__", this.#hasInstanceSnapshots, true) }
        : {}),
      texts: this.#texts,
      instances: this.#instances,
      ...(this.#hasInput ? { hasInput: true } : {}),
      ...(activeStates?.size ? { tracksVariantState: true } : {}),
      ...(Object.keys(this.#instanceAttributes).length ? { instanceAttributes: this.#instanceAttributes } : {}),
    };
  }

  /**
   * Finds the CSS transitions that require the runtime to select another variant row.
   *
   * @returns {Map<number, string[]> | undefined} Selectors that change attributes or runtime-managed slots.
   */
  #activeStates(): Map<number, string[]> | undefined {
    if (!this.#runtimeSlots) return;
    const rows = this.#runtimeSlots.map((slots, index) =>
      JSON.stringify([this.#instanceAttributes[index] ?? {}, slots]),
    );
    const activeStates = new Map<number, string[]>();
    for (const { baseline, index, selector } of this.stateSelectors) {
      if (rows[baseline] === rows[index]) continue;
      const selectors = activeStates.get(index) ?? [];
      selectors.push(selector);
      activeStates.set(index, selectors);
    }
    return activeStates;
  }

  /**
   * Records when the runtime-managed child or input part exists in only some rows.
   *
   * @param {Slot["elements"]} elements Candidate layers keyed by variant index.
   * @param {readonly number[]} active Rows that contain this slot.
   * @param {boolean} inputPart Whether the slot belongs to an editor.
   * @returns {void}
   */
  #recordRuntimeSlot(elements: Slot["elements"], active: readonly number[], inputPart: boolean): void {
    const slots = this.#runtimeSlots;
    if (!slots || active.length === this.#allVariants.length) return;
    if (!inputPart && ![...elements.values()].some(({ instanceNodeId }) => instanceNodeId !== undefined)) return;
    const slot = this.#runtimeSlotCount++;
    for (const index of active) slots[index].push(slot);
  }

  /**
   * Gets the text property shared by occurrences at the same structural path.
   *
   * @param {string} label Figma text layer name.
   * @param {readonly string[]} path Logical slot keys from root to the text layer.
   * @returns {TextField} Shared data attribute and public property name.
   */
  #textField(label: string, path: readonly string[]): TextField {
    const key = JSON.stringify(path);
    let field = this.#fields.get(key);
    if (!field) {
      field = textFieldName(label, this.#textAttributes, this.#textProperties, this.#hasInput);
      this.#textAttributes.add(field.attribute);
      this.#textProperties.add(field.property);
      this.#fields.set(key, field);
    }
    return field;
  }

  /**
   * Records the text control behind a rendered slot for all variants that use it.
   *
   * @param {Slot["elements"]} elements Candidate layers keyed by variant index.
   * @param {readonly string[]} path Logical slot keys from root to the text layer.
   * @returns {string | undefined} Text marker shared by those variants.
   */
  #textMarker(elements: Slot["elements"], path: readonly string[]): string | undefined {
    let id: string | undefined;
    for (const [index, layer] of elements) {
      for (const text of [layer.text, layer.placeholderText]) {
        if (!text) continue;
        id ??= "t" + (this.#markerCount++).toString(36);
        const field = this.#textField(text.label, layer.tag === "input" ? [...path, text.target] : path);
        this.#texts[index].push({
          id,
          ...text,
          ...field,
          ...(text === layer.text && layer.textRuns ? { runs: layer.textRuns } : {}),
        });
      }
    }
    return id;
  }

  /**
   * Registers a slot’s CSS and returns its classes in cascade order.
   * @param {Slot["elements"]} elements Candidate layers keyed by variant index.
   * @param {readonly number[]} active Variants that use this slot.
   * @param {readonly number[]} parentVariants Variants that use its parent.
   * @returns {string[]} Classes for the slot.
   */
  #slotClasses(elements: Slot["elements"], active: readonly number[], parentVariants: readonly number[]): string[] {
    const classes: string[] = [];
    this.#stylesheet.elementStyles(new Map(Array.from(elements, ([index, item]) => [index, item.styles])), classes);
    this.#stylesheet.elementStyles(
      new Map(Array.from(elements, ([index, item]) => [index, item.placeholderStyles ?? {}])),
      classes,
      "::placeholder",
    );
    this.#stylesheet.elementStyles(
      new Map(Array.from(elements, ([index, item]) => [index, item.placeholderShownStyles ?? {}])),
      classes,
      ":placeholder-shown",
    );
    if (active.length < parentVariants.length) {
      const visibility = this.#stylesheet.hideOutside(active);
      if (visibility) classes.push(visibility);
    }
    return classes;
  }

  /**
   * Assigns a stable ID to an instance slot and records its active placements.
   * @param {Record<string, string>} attributes Attributes on the instance host.
   * @param {Slot["elements"]} elements Candidate layers keyed by variant index.
   * @param {readonly number[]} active Variants that use this slot.
   * @returns {void}
   */
  #recordInstance(attributes: Record<string, string>, elements: Slot["elements"], active: readonly number[]): void {
    if (attributes["data-figma-instance-snapshot"] !== undefined) this.#hasInstanceSnapshots = true;
    const instanceName = attributes["data-figma-instance"];
    if (instanceName === undefined) return;
    if (active.length < this.#allVariants.length) attributes["data-figma-active"] = active.join(" ");
    const id = `i${(this.#instanceCount++).toString(36)}`;
    attributes["data-figma-instance-id"] = id;

    for (const [index, item] of elements) {
      if (item.instanceNodeId === undefined) continue;
      this.#instances[index].push({ id, nodeId: item.instanceNodeId, name: instanceName });
    }
  }

  /**
   * Gets the runtime slot marker for a shared non-instance layer.
   *
   * @param {Record<string, string>} attributes Attributes on its static host.
   * @returns {string} Stable ID used by its varying attributes.
   */
  #layerMarker(attributes: Record<string, string>): string {
    return (attributes["data-figma-layer-slot"] ??= "l" + (this.#layerCount++).toString(36));
  }

  /**
   * Records authored overrides for shared placements and layers. Omitted entries use the template defaults.
   *
   * @param {Record<string, string>} attributes Attributes on its static host.
   * @param {Slot["elements"]} elements Candidate placements keyed by variant index.
   * @returns {void}
   */
  #recordVariantAttributes(attributes: Record<string, string>, elements: Slot["elements"]): void {
    if (elements.size < 2) return;
    const placements = [...elements.values()];
    const first = placements[0];
    const instance = this.#isLiveInstance(first);
    const names = new Set(placements.flatMap((element) => Object.keys(element.attributes)));
    const varying = [...names].filter(
      (name) =>
        this.#isLayerOverride(first, name) &&
        placements.some((element) => element.attributes[name] !== attributes[name]),
    );
    if (!varying.length) return;
    const id = instance ? attributes["data-figma-instance-id"] : this.#layerMarker(attributes);
    for (const name of varying) delete attributes[name];
    for (const [index, element] of elements) {
      const values = varying.flatMap((name) => {
        const value = element.attributes[name];
        return value === undefined ? [] : [[name, value]];
      });
      if (!values.length) continue;
      const row = (this.#instanceAttributes[index] ??= {});
      row[id] = { tag: element.tag, attributes: Object.fromEntries(values) };
    }
  }

  /**
   * Renders one merged slot and then its children in style allocation order.
   *
   * @param {Slot} slot Shared template slot for this layer.
   * @param {readonly number[]} parentVariants Variants that use the parent slot.
   * @param {readonly string[]} parentPath Logical slots from the root to the parent.
   * @param {string | undefined} indent Whitespace before the opening tag.
   * @returns {string} HTML for the slot and its descendants.
   */
  #renderSlot(
    { key, elements }: Slot,
    parentVariants: readonly number[],
    parentPath: readonly string[],
    indent?: string,
  ): string {
    const element = elements.values().next().value!;
    const active = [...elements.keys()];
    const path = [...parentPath, key];
    const classes = this.#slotClasses(elements, active, parentVariants);
    const attributes = Object.fromEntries(this.#stableAttributes(element));
    if (classes.length) attributes.class = [...new Set(classes)].join(" ");
    this.#recordInstance(attributes, elements, active);
    this.#recordVariantAttributes(attributes, elements);
    const inputPart = this.#isInputPart(element);
    if (inputPart && active.length < this.#allVariants.length) {
      attributes["data-figma-active"] = active.join(" ");
    }
    this.#recordRuntimeSlot(elements, active, inputPart);

    const text = this.#textMarker(elements, path);
    if (text) attributes["data-figma-text"] = text;
    const start = this.#openingTag(element.tag, attributes, indent);
    if (element.tag === "input") return start;
    const end = "</" + element.tag + ">";
    const body = text ? "" : element.content.replace(/^\n(?= *$)/, "&#10;");
    const flex = [...elements.values()].every(
      ({ styles }) => styles.display === "flex" || styles.display === "inline-flex",
    );
    const children = this.#mergeSiblings(
      new Map(Array.from(elements, ([index, item]) => [index, item.children])),
      false,
      flex,
    );

    if (indent === undefined || body || !children.length) {
      const descendants = children.map((child) => this.#renderSlot(child, active, path)).join("");
      return start + body + descendants + end;
    }

    const childIndent = indent + "  ";
    const nested = children.map((child) => childIndent + this.#renderSlot(child, active, path, childIndent));
    return [start, ...nested, indent + end].join("\n");
  }
}
