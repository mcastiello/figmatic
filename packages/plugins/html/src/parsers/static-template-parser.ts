import type {
  TextControl,
  InstanceSlot,
  StaticTemplateOutput,
  CssRules,
  TemplateElement,
  TemplateText,
  TextField,
} from "../types";
import { escapeHtml } from "../utils/variant-attribute";
import { variantClass } from "../utils/variant-selection";
import { textFieldName } from "../utils/text-fields";

type BoundElement = Omit<TemplateElement, "children" | "text"> & {
  children: BoundElement[];
  text?: TemplateText & TextField;
};
type Slot = { key: string; elements: Map<number, BoundElement> };
type PropertyVariants = Map<string, Map<string, number[]>>;
type RuleGroup = { selected?: number[]; rules: Map<string, string> };

class Stylesheet {
  readonly #rules = new Map<string, { name: string; selector: string; declarations: string }>();

  /**
   * Tracks shared rules and variant visibility for one component.
   * @param {readonly number[]} variants All variant indices.
   * @param {readonly (readonly string[])[] | undefined} selectors Authored selectors for each variant.
   */
  constructor(
    private readonly variants: readonly number[],
    private readonly selectors?: readonly (readonly string[])[],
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
      const suffixes = [...new Set(active.flatMap((index) => selectors[index] ?? []))];
      if (!suffixes.length) return;
      if (suffixes.includes("")) return ":scope ";
      const condition = suffixes.length === 1 ? suffixes[0] : `:is(${suffixes.join(", ")})`;
      return `:scope${condition} `;
    }

    const allActive = new Set(active);
    const exclude = active.length > this.variants.length / 2;
    const indices = exclude ? this.variants.filter((index) => !allActive.has(index)) : active;
    const classes = indices.map((index) => `.${variantClass(index)}`).join(", ");
    if (exclude) return `:scope:not(${classes}) `;
    return classes.includes(",") ? `:scope:is(${classes}) ` : `:scope${classes} `;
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
    if (condition === undefined) return;
    const declarations = Array.from(rules, ([property, value]) => /* language=CSS */ `    ${property}: ${value};`).join(
      "\n",
    );
    const key = JSON.stringify([condition, pseudo, declarations]);
    let rule = this.#rules.get(key);
    if (!rule) {
      const name = `f${this.#rules.size.toString(36)}`;
      rule = { name, selector: `${condition}.${name}${pseudo}`, declarations };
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
   * @returns {string} Scoped component CSS.
   */
  serialize(tag: string, hasInstanceSnapshots: boolean): string {
    if (!this.#rules.size) return "";
    const groups = new Map<string, string[]>();
    for (const { selector, declarations } of this.#rules.values()) {
      const selectors = groups.get(declarations) ?? [];
      selectors.push(selector);
      groups.set(declarations, selectors);
    }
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
   * Sorts the attributes that determine whether layers can share a template slot.
   * @param {BoundElement} element Candidate template layer.
   * @returns {[string, string][]} Stable attribute names and values.
   */
  #stableAttributes(element: BoundElement): [string, string][] {
    return Object.entries(element.attributes)
      .filter(([name]) => !["class", "style", "data-figma-text", "data-figma-instance-id"].includes(name))
      .sort(([left], [right]) => left.localeCompare(right));
  }

  /**
   * Aligns equivalent sibling layers across variants without changing their relative order.
   * @param {Map<number, BoundElement[]>} variants Sibling layers for each variant.
   * @param {boolean} root Whether the candidate layers are variant roots.
   * @returns {Slot[]} Shared template slots in render order.
   */
  #mergeSiblings(variants: Map<number, BoundElement[]>, root = false): Slot[] {
    const slots: Slot[] = [];
    for (const [variant, elements] of variants) {
      let cursor = 0;
      for (const element of elements) {
        const key = JSON.stringify([
          root ? "" : element.key,
          element.tag,
          this.#stableAttributes(element),
          element.text?.attribute,
        ]);
        let index = slots.findIndex((slot, position) => position >= cursor && slot.key === key);
        if (index === -1) {
          index = cursor;
          slots.splice(index, 0, { key, elements: new Map() });
        }
        slots[index].elements.set(variant, element);
        cursor = index + 1;
      }
    }
    return slots;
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
   * @param {readonly (readonly string[])[] | undefined} selectors Authored selectors for each variant.
   * @returns {StaticTemplateOutput} Shared HTML, CSS, text controls, and instance slots.
   */
  static parse(
    tag: string,
    variants: ReadonlyArray<TemplateElement | undefined>,
    selectors?: readonly (readonly string[])[],
  ): StaticTemplateOutput {
    return new StaticTemplateParser(variants, selectors).#parse(tag);
  }

  readonly #allVariants: number[];
  readonly #stylesheet: Stylesheet;
  readonly #texts: TextControl[][];
  readonly #instances: InstanceSlot[][];
  readonly #fields = new Map<string, TextField[]>();
  readonly #textAttributes = new Set<string>();
  readonly #textProperties = new Set<string>();
  #markerCount = 0;
  #instanceCount = 0;
  #hasInstanceSnapshots = false;

  /**
   * Prepares shared template state for one component.
   * @param {ReadonlyArray<TemplateElement | undefined>} variants Template roots in variant order.
   * @param {readonly (readonly string[])[] | undefined} selectors Authored selectors for each variant.
   */
  constructor(
    private readonly variants: ReadonlyArray<TemplateElement | undefined>,
    selectors?: readonly (readonly string[])[],
  ) {
    this.#allVariants = variants.map((_, index) => index);
    this.#stylesheet = new Stylesheet(this.#allVariants, selectors);
    this.#texts = this.#allVariants.map(() => []);
    this.#instances = this.#allVariants.map(() => []);
  }

  /**
   * Builds a shared template and its per-variant control metadata.
   * @param {string} tag Component custom element tag.
   * @returns {StaticTemplateOutput} Shared HTML, CSS, text controls, and instance slots.
   */
  #parse(tag: string): StaticTemplateOutput {
    const variants = this.variants.map((variant, index): [number, BoundElement[]] => [
      index,
      variant ? [this.#bindElement(variant, new Map())] : [],
    ]);
    const roots = this.#mergeSiblings(new Map(variants), true);
    const html = roots.map((root) => this.#renderSlot(root, this.#allVariants, "")).join("\n");
    return {
      html,
      css: this.#stylesheet.serialize(tag, this.#hasInstanceSnapshots),
      texts: this.#texts,
      instances: this.#instances,
    };
  }

  /**
   * Shares a text binding with the corresponding occurrence of its label in other variants.
   * @param {TemplateText} text Editable text metadata for the layer.
   * @param {Map<string, number>} occurrences Number of layers seen for each label in this variant.
   * @returns {TemplateText & TextField} Text metadata with its shared attribute and property.
   */
  #bindText(text: TemplateText, occurrences: Map<string, number>): TemplateText & TextField {
    const { label } = text;
    const index = occurrences.get(label) ?? 0;
    occurrences.set(label, index + 1);
    const named = this.#fields.get(label) ?? [];
    let field = named[index];
    if (!field) {
      field = textFieldName(label, this.#textAttributes, this.#textProperties);
      this.#textAttributes.add(field.attribute);
      this.#textProperties.add(field.property);
      named.push(field);
      this.#fields.set(label, named);
    }
    return { ...text, ...field };
  }

  /**
   * Binds editable text in a variant subtree in rendering order.
   * @param {TemplateElement} element Candidate template layer.
   * @param {Map<string, number>} occurrences Number of layers seen for each label in this variant.
   * @returns {BoundElement} Layer and descendants with shared text bindings.
   */
  #bindElement(element: TemplateElement, occurrences: Map<string, number>): BoundElement {
    const text = element.text && this.#bindText(element.text, occurrences);
    return { ...element, text, children: element.children.map((child) => this.#bindElement(child, occurrences)) };
  }

  /**
   * Records the text control behind a rendered fragment for all variants that use it.
   * @param {Slot["elements"]} elements Candidate layers keyed by variant index.
   * @param {readonly number[]} indices Active variants for this fragment.
   * @returns {string | undefined} Text marker shared by those variants.
   */
  #textMarker(elements: Slot["elements"], indices: readonly number[]): string | undefined {
    let id: string | undefined;
    for (const index of indices) {
      const text = elements.get(index)?.text;
      if (!text) continue;
      id ??= `t${(this.#markerCount++).toString(36)}`;
      this.#texts[index].push({ id, ...text });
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
   * Renders the slot’s text runs and groups identical content across variants.
   * @param {Slot["elements"]} elements Candidate layers keyed by variant index.
   * @returns {Map<string, number[]>} Each content fragment and its active variants.
   */
  #groupContent(elements: Slot["elements"]): Map<string, number[]> {
    const grouped = new Map<string, number[]>();
    for (const [index, item] of elements) {
      const markup =
        item.textRuns
          ?.map(({ content, styles }) => {
            const name = this.#stylesheet.rule(new Map(Object.entries(styles)));
            return name ? /* language=HTML */ `${this.#openingTag("span", { class: name })}${content}</span>` : content;
          })
          .join("") ?? item.content;
      const indices = grouped.get(markup) ?? [];
      indices.push(index);
      grouped.set(markup, indices);
    }
    return grouped;
  }

  /**
   * Renders a text fragment, adding variant visibility and a marker when content differs.
   * @param {string} value Content already escaped for HTML.
   * @param {readonly number[]} indices Variants that display this fragment.
   * @param {Slot["elements"]} elements Candidate layers keyed by variant index.
   * @param {boolean} shared Whether all active variants share this content.
   * @returns {string} HTML for the fragment.
   */
  #renderFragment(value: string, indices: readonly number[], elements: Slot["elements"], shared: boolean): string {
    // Preserve text that would otherwise look like indentation between tags.
    const html = value.replace(/^\n(?= *$)/, "&#10;");
    if (shared) return html;
    const marker = this.#textMarker(elements, indices);
    if (!html && !marker) return html;
    const hide = this.#stylesheet.hideOutside(indices);
    const show = this.#stylesheet.rule(new Map([["display", "contents"]]));
    const attributes = { class: [show, hide].filter(Boolean).join(" ") };
    const span = this.#openingTag("span", marker ? { ...attributes, "data-figma-text": marker } : attributes);
    return /* language=HTML */ `${span}${html}</span>`;
  }

  /**
   * Renders one merged slot and then its children in style allocation order.
   * @param {Slot} slot Shared template slot for this layer.
   * @param {readonly number[]} parentVariants Variants that use the parent slot.
   * @param {string | undefined} indent Whitespace before the opening tag.
   * @returns {string} HTML for the slot and its descendants.
   */
  #renderSlot({ elements }: Slot, parentVariants: readonly number[], indent?: string): string {
    const element = elements.values().next().value!;
    const active = Array.from(elements.keys());
    const classes = this.#slotClasses(elements, active, parentVariants);
    const attributes = Object.fromEntries(this.#stableAttributes(element));
    if (classes.length) attributes.class = Array.from(new Set(classes)).join(" ");
    this.#recordInstance(attributes, elements, active);

    const content = this.#groupContent(elements);
    const shared = content.size === 1;
    if (shared) {
      const marker = this.#textMarker(elements, active);
      if (marker) attributes["data-figma-text"] = marker;
    }
    const start = this.#openingTag(element.tag, attributes, indent);
    if (element.tag === "input") return start;

    const fragments = Array.from(content, ([value, indices]) => this.#renderFragment(value, indices, elements, shared));
    const children = this.#mergeSiblings(new Map(Array.from(elements, ([index, item]) => [index, item.children])));
    const body = fragments.join("");
    const end = /* language=HTML */ `</${element.tag}>`;

    const plainText = shared && body;
    if (indent === undefined || plainText || (!body && !children.length)) {
      return /* language=HTML */ `${start}${body}${children.map((child) => this.#renderSlot(child, active)).join("")}${end}`;
    }

    const childIndent = `${indent}  `;
    const nested = [
      ...fragments.filter(Boolean),
      ...children.map((child) => this.#renderSlot(child, active, childIndent)),
    ];
    return [start, ...nested.map((markup) => `${childIndent}${markup}`), `${indent}${end}`].join("\n");
  }
}
