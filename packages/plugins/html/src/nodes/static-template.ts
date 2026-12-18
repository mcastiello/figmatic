import { escapeHtml, type TemplateElement, type TemplateText } from "./template";
import { textFieldName, type TextField } from "./text-fields";

export type TextControl = TemplateText & TextField & { id: string };
export type InstanceSlot = { id: string; nodeId: string; name: string };

type Rules = Record<string, string>;
type BoundElement = Omit<TemplateElement, "children" | "text"> & {
  children: BoundElement[];
  text?: TemplateText & TextField;
};
type Slot = { key: string; elements: Map<number, BoundElement> };

function bindTextFields(variants: ReadonlyArray<TemplateElement | undefined>): Array<BoundElement | undefined> {
  const fields = new Map<string, TextField[]>();
  const attributes = new Set<string>();
  const properties = new Set<string>();

  return variants.map((variant) => {
    const occurrences = new Map<string, number>();
    const bind = (element: TemplateElement): BoundElement => {
      let text: BoundElement["text"];
      if (element.text) {
        const { label } = element.text;
        const index = occurrences.get(label) ?? 0;
        occurrences.set(label, index + 1);
        const named = fields.get(label) ?? [];
        let field = named[index];
        if (!field) {
          field = textFieldName(label, attributes, properties);
          attributes.add(field.attribute);
          properties.add(field.property);
          named.push(field);
          fields.set(label, named);
        }
        text = { ...element.text, ...field };
      }
      return { ...element, text, children: element.children.map(bind) };
    };
    return variant && bind(variant);
  });
}

function stableAttributes(element: BoundElement): [string, string][] {
  return Object.entries(element.attributes)
    .filter(([name]) => !["class", "style", "data-figma-text", "data-figma-instance-id"].includes(name))
    .sort(([left], [right]) => left.localeCompare(right));
}

function mergeSiblings(variants: Map<number, BoundElement[]>, root = false): Slot[] {
  const slots: Slot[] = [];
  for (const [variant, elements] of variants) {
    let cursor = 0;
    for (const element of elements) {
      const key = JSON.stringify([
        root ? "" : element.key,
        element.tag,
        stableAttributes(element),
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

function attributes(values: Record<string, string>): string {
  return Object.entries(values)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join("");
}

class Stylesheet {
  readonly #rules = new Map<string, { name: string; selector: string; declarations: string }>();

  constructor(
    private readonly variants: readonly number[],
    private readonly selectors?: readonly (readonly string[])[],
  ) {}

  #selector(active?: readonly number[]): string | undefined {
    if (!active || active.length === this.variants.length) return "";
    const selectors = this.selectors;
    if (selectors) {
      const suffixes = [...new Set(active.flatMap((index) => selectors[index] ?? []))];
      if (!suffixes.length) return;
      if (suffixes.includes("")) return ":scope ";
      const condition = suffixes.length === 1 ? suffixes[0] : `:is(${suffixes.join(",")})`;
      return `:scope${condition} `;
    }

    const allActive = new Set(active);
    const exclude = active.length > this.variants.length / 2;
    const indices = exclude ? this.variants.filter((index) => !allActive.has(index)) : active;
    const classes = indices.map((index) => `.fv${index.toString(36)}`).join(",");
    if (exclude) return `:scope:not(${classes}) `;
    return classes.includes(",") ? `:scope:is(${classes}) ` : `:scope${classes} `;
  }

  rule(rules: ReadonlyMap<string, string>, active?: readonly number[], pseudo = ""): string | undefined {
    if (!rules.size) return;
    const condition = this.#selector(active);
    if (condition === undefined) return;
    const declarations = Array.from(rules, ([property, value]) => `${property}:${value}`).join(";");
    const key = JSON.stringify([condition, pseudo, declarations]);
    let rule = this.#rules.get(key);
    if (!rule) {
      const name = `f${this.#rules.size.toString(36)}`;
      rule = { name, selector: `${condition}.${name}${pseudo}`, declarations };
      this.#rules.set(key, rule);
    }
    return rule.name;
  }

  elementStyles(rules: Map<number, Rules>, classes: string[], pseudo = ""): void {
    const present = Array.from(rules.keys());
    const properties = new Map<string, Map<string, number[]>>();
    for (const [index, declarations] of rules) {
      for (const [property, value] of Object.entries(declarations)) {
        const values = properties.get(property) ?? new Map<string, number[]>();
        const selected = values.get(value) ?? [];
        selected.push(index);
        values.set(value, selected);
        properties.set(property, values);
      }
    }

    // Keep an invariant declaration on the layer itself. Combine differences that share a variant selector.
    const groups = new Map<string, { selected?: number[]; rules: Map<string, string> }>();
    for (const [property, values] of properties) {
      for (const [value, indices] of values) {
        const selected = indices.length === present.length ? undefined : indices;
        const key = selected?.join(",") ?? "";
        const group = groups.get(key) ?? { selected, rules: new Map() };
        group.rules.set(property, value);
        groups.set(key, group);
      }
    }
    for (const { selected, rules } of groups.values()) {
      const name = this.rule(rules, selected, pseudo);
      if (name) classes.push(name);
    }
  }

  hideOutside(active: readonly number[]): string | undefined {
    const present = new Set(active);
    const inactive = this.variants.filter((index) => !present.has(index));
    if (inactive.length) return this.rule(new Map([["display", "none!important"]]), inactive);
  }

  serialize(tag: string): string {
    if (!this.#rules.size) return "";
    const groups = new Map<string, string[]>();
    for (const { selector, declarations } of this.#rules.values()) {
      const selectors = groups.get(declarations) ?? [];
      selectors.push(selector);
      groups.set(declarations, selectors);
    }
    const css = Array.from(groups, ([declarations, selectors]) => `${selectors.join(",")}{${declarations}}`).join("");
    return `@scope (${tag}) to (:scope [data-figma-instance]>*){${css}}`;
  }
}

export function staticTemplate(
  tag: string,
  variants: ReadonlyArray<TemplateElement | undefined>,
  selectors?: readonly (readonly string[])[],
): { html: string; css: string; texts: TextControl[][]; instances: InstanceSlot[][] } {
  const allVariants = variants.map((_, index) => index);
  const stylesheet = new Stylesheet(allVariants, selectors);
  const texts = allVariants.map((): TextControl[] => []);
  const instances = allVariants.map((): InstanceSlot[] => []);
  let markerCount = 0;
  let instanceCount = 0;

  const textMarker = (elements: Slot["elements"], indices: readonly number[]): string | undefined => {
    let id: string | undefined;
    for (const index of indices) {
      const text = elements.get(index)?.text;
      if (!text) continue;
      id ??= `t${(markerCount++).toString(36)}`;
      texts[index].push({ id, ...text });
    }
    return id;
  };

  const render = ({ elements }: Slot, parentVariants: readonly number[]): string => {
    const element = elements.values().next().value!;
    const active = Array.from(elements.keys());
    const classes: string[] = [];
    stylesheet.elementStyles(new Map(Array.from(elements, ([index, item]) => [index, item.styles])), classes);
    stylesheet.elementStyles(
      new Map(Array.from(elements, ([index, item]) => [index, item.placeholderStyles ?? {}])),
      classes,
      "::placeholder",
    );
    if (active.length < parentVariants.length) {
      const visibility = stylesheet.hideOutside(active);
      if (visibility) classes.push(visibility);
    }

    const markupAttributes = Object.fromEntries(stableAttributes(element));
    if (classes.length) markupAttributes.class = Array.from(new Set(classes)).join(" ");
    const instanceName = markupAttributes["data-figma-instance"];
    if (instanceName !== undefined) {
      if (active.length < allVariants.length) markupAttributes["data-figma-active"] = active.join(" ");
      const id = `i${(instanceCount++).toString(36)}`;
      markupAttributes["data-figma-instance-id"] = id;
      for (const [index, item] of elements) {
        if (item.instanceNodeId === undefined) continue;
        instances[index].push({ id, nodeId: item.instanceNodeId, name: instanceName });
      }
    }

    const content = new Map<string, number[]>();
    for (const [index, item] of elements) {
      const indices = content.get(item.content) ?? [];
      indices.push(index);
      content.set(item.content, indices);
    }
    if (content.size === 1) {
      const marker = textMarker(elements, active);
      if (marker) markupAttributes["data-figma-text"] = marker;
    }
    const start = `<${element.tag}${attributes(markupAttributes)}>`;
    if (element.tag === "input") return start;

    const fragments = Array.from(content, ([html, indices]) => {
      if (content.size === 1) return html;
      const marker = textMarker(elements, indices);
      if (!html && !marker) return html;
      const hide = stylesheet.hideOutside(indices);
      const show = stylesheet.rule(new Map([["display", "contents"]]));
      const fragmentAttributes = { class: [show, hide].filter(Boolean).join(" ") };
      return `<span${attributes(marker ? { ...fragmentAttributes, "data-figma-text": marker } : fragmentAttributes)}>${html}</span>`;
    });
    const children = mergeSiblings(new Map(Array.from(elements, ([index, item]) => [index, item.children])));
    return `${start}${fragments.join("")}${children.map((child) => render(child, active)).join("")}</${element.tag}>`;
  };

  const boundVariants = bindTextFields(variants);
  const roots = mergeSiblings(new Map(boundVariants.map((variant, index) => [index, variant ? [variant] : []])), true);
  const html = roots.map((root) => render(root, allVariants)).join("");
  return { html, css: stylesheet.serialize(tag), texts, instances };
}
