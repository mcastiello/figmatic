import type { FigmaticTextBinding, FigmaticPaintBinding } from "./types/component-bindings";
import { parseVariantAttribute } from "./utils/variant-attribute";
import { matchVariantIndex, variantClass } from "./utils/variant-selection";

export { getComponentTag } from "./utils/component-tag";
export type { FigmaticPaintBinding, FigmaticTextBinding } from "./types/component-bindings";

export { escapeVariantAttributeValue, formatVariantAttributeValue } from "./utils/variant-attribute";
export { matchVariantIndex };

type Name<T> = Extract<keyof T, string>;

type PaintTarget = HTMLElement | SVGElement;
type InlinePaint = { name: string; value: string; priority: string };
const backgroundProperties = [
  "background",
  "background-attachment",
  "background-clip",
  "background-color",
  "background-image",
  "background-origin",
  "background-position",
  "background-position-x",
  "background-position-y",
  "background-repeat",
  "background-repeat-x",
  "background-repeat-y",
  "background-size",
];

const stylesByDocument = new WeakMap<Document, WeakSet<HTMLTemplateElement>>();
const svgNamespace = "http://www.w3.org/2000/svg";
const exportedSvg = "svg[data-figma-export-svg]";
const svgUrlReference = /url\(\s*(["']?)#([^\s)"']+)\1\s*\)/gi;
let nextSvgScope = 0;

const instanceMarker = "[data-figma-instance]";

/** Base class for generated Figmatic custom elements. */
export class FigmaticComponent<
  Variants extends Record<keyof Variants, string> = Record<string, string>,
  Children extends Record<keyof Children, HTMLElement> = Record<string, HTMLElement>,
> extends HTMLElement {
  static readonly textBindings: readonly FigmaticTextBinding[] = [];
  protected static readonly variantAttributes: Readonly<Record<string, string>> = {};
  protected static readonly paintAttributes: Readonly<Record<string, FigmaticPaintBinding>> = {};

  /**
   * Lists the text, variant, and paint attributes observed by this custom element.
   * @returns {string[]} Attribute names from the generated bindings.
   */
  static get observedAttributes(): string[] {
    return [
      ...this.textBindings.map(({ attribute }) => attribute),
      ...Object.keys(this.variantAttributes),
      ...Object.keys(this.paintAttributes),
    ];
  }

  readonly #variants = new Map<string, readonly string[]>();
  readonly #defaultVariants = new Map<string, readonly string[]>();
  readonly #initialSelections = new Set<string>();
  readonly #instances = new Map<string, HTMLElement[]>();
  readonly #textMarkers = new Map<string, Element>();
  readonly #paintLayers = new Map<string, PaintTarget[]>();
  readonly #originalPaints = new WeakMap<PaintTarget, Map<string, InlinePaint[]>>();
  readonly #styledText = new WeakMap<Element, DocumentFragment>();
  #template: HTMLTemplateElement | undefined;
  #variantIndex: number | undefined;
  #hasConnected = false;

  /**
   * Initializes the component with the default selection for each variant type.
   * @param {{ [Type in keyof Variants]?: readonly Variants[Type][] }} defaults The generated variant defaults.
   */
  constructor(defaults: { [Type in keyof Variants]?: readonly Variants[Type][] } = {}) {
    super();
    for (const type of Object.keys(defaults) as Name<Variants>[]) {
      const values = defaults[type];
      if (values) {
        const selection = [...values];
        this.#defaultVariants.set(type, selection);
        this.#variants.set(type, selection);
      }
    }
  }

  /**
   * Applies initial variants and mounts the light DOM template on first connection.
   * @returns {void}
   */
  connectedCallback(): void {
    if (this.#hasConnected) {
      if (this.#template) this.#attachStyles(this.#template);
      return;
    }

    this.#hasConnected = true;
    this.#readLegacyVariants();
    for (const [attribute, type] of Object.entries(this.#variantAttributes)) {
      const value = this.getAttribute(attribute);
      if (value !== null && !this.#initialSelections.has(type)) {
        this.#variants.set(type, this.#withDefault(type, parseVariantAttribute(value)));
      }
    }
    this.#initialSelections.clear();
    this.#applyVariant();
    // Hidden variant branches still connect and can repeat a component variant in their ancestors.
    if (this.#isRecursiveInstance()) return;

    this.#template = this.template;
    if (this.#template) {
      this.#attachStyles(this.#template);
      this.#mountTemplate(this.#template);
    }
  }

  /**
   * Applies changes to generated variant, text, and paint attributes.
   * @param {string} name The attribute whose value changed.
   * @param {string | null} previous The old attribute value, or null if absent.
   * @param {string | null} value The current attribute value, or null if removed.
   * @returns {void}
   */
  attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    const type = this.#variantAttributes[name];
    if (type !== undefined) {
      if (this.#hasConnected || !this.#initialSelections.has(type)) {
        this.#updateVariant(type, value === null ? [] : parseVariantAttribute(value));
      }
      return;
    }

    if (previous === value) return;
    const binding = this.#textBindings.find(({ attribute }) => attribute === name);
    if (binding) this.#applyTextBinding(binding, value);
    const paint = this.#paintAttributes[name];
    if (paint) this.#applyPaintBinding(paint, value);
  }

  /**
   * Sets the selected values for a variant type and refreshes the host's internal CSS class.
   * @template {Name<Variants>} Type
   * @param {Type} type The variant type to update.
   * @param {readonly Variants[Type][]} values The values to select. An empty array restores the default.
   * @returns {void}
   */
  setVariant<Type extends Name<Variants>>(type: Type, values: readonly Variants[Type][]): void {
    if (!this.#hasConnected) this.#initialSelections.add(type);
    this.#updateVariant(type, values);
  }

  /**
   * Stores a selection and applies its CSS class when the component is connected.
   * @param {string} type The variant type to update.
   * @param {readonly string[]} values The values to select.
   * @returns {void}
   */
  #updateVariant(type: string, values: readonly string[]): void {
    const selected = this.#withDefault(type, values);
    const current = this.#variants.get(type);
    if (current?.length === selected.length && current.every((value, index) => value === selected[index])) {
      return;
    }

    this.#variants.set(type, [...selected]);
    if (this.#hasConnected) this.#applyVariant();
  }

  /**
   * Reads the currently selected values for a variant type.
   * @template {Name<Variants>} Type
   * @param {Type} type The variant type to read.
   * @returns {Variants[Type][]} A copy of the selected values.
   */
  getVariant<Type extends Name<Variants>>(type: Type): Variants[Type][] {
    return [...(this.#variants.get(type) ?? [])] as Variants[Type][];
  }

  /**
   * Finds the immediate named child instance for the active variant.
   * @template {Name<Children>} Key
   * @param {Key} figmaName The generated name for the Figma instance.
   * @returns {Children[Key] | undefined} The active child instance, if present.
   */
  getChildInstance<Key extends Name<Children>>(figmaName: Key): Children[Key] | undefined {
    const index = String(this.#effectiveVariantIndex());
    const child = this.#instances.get(figmaName)?.find((instance) => {
      const active = instance.getAttribute("data-figma-active");
      return this.contains(instance) && (active === null || active.split(/\s+/).includes(index));
    });
    return child as Children[Key] | undefined;
  }

  /**
   * Provides the generated HTML template for the custom element.
   * @returns {HTMLTemplateElement | undefined} The template to clone, if supplied by a subclass.
   */
  protected get template(): HTMLTemplateElement | undefined {
    return undefined;
  }

  /**
   * Provides the generated stylesheet for the custom element.
   * @returns {string} The CSS to attach to the owning document.
   */
  protected get styles(): string {
    return "";
  }

  /**
   * Provides the CSS selectors for the generated variant branches, in variant index order.
   * @returns {readonly (readonly string[])[]} The selector groups for the variant branches.
   */
  protected get variantSelectors(): readonly (readonly string[])[] {
    return [];
  }

  /**
   * Reads a text override from its data attribute or falls back to the active variant's authored text.
   * @param {string} attribute The generated text data attribute name.
   * @returns {string | undefined} The resolved text, if available for the active variant.
   */
  protected getTextValue(attribute: string): string | undefined {
    const value = this.getAttribute(attribute);
    if (value !== null) return value;
    const binding = this.#textBindings.find((binding) => binding.attribute === attribute);
    return binding?.defaults[this.#effectiveVariantIndex()];
  }

  /**
   * Reflects a text override onto its generated data attribute.
   * @param {string} attribute The generated text data attribute name.
   * @param {string | null | undefined} value The text to write. A nullish value clears the override.
   * @returns {void}
   */
  protected setTextValue(attribute: string, value: string | null | undefined): void {
    if (value === null || value === undefined) this.removeAttribute(attribute);
    else this.setAttribute(attribute, value);
  }

  /**
   * Chooses the index used to activate a generated variant branch.
   * @returns {number} The selected variant index. The base implementation returns zero.
   */
  protected selectVariant(): number {
    return 0;
  }

  /**
   * Finds the generated option that matches the current selections.
   * @param {readonly (Partial<{ [Key in keyof Variants]: Variants[Key] | readonly Variants[Key][] }> | undefined)[]} options The available variant options in template order.
   * @returns {number} The selected variant index.
   */
  protected matchVariant(
    options: readonly (Partial<{ [Key in keyof Variants]: Variants[Key] | readonly Variants[Key][] }> | undefined)[],
  ): number {
    return matchVariantIndex(options, this.#variants);
  }

  /**
   * Resolves the active variant index using the current CSS selectors, including browser pseudo-classes.
   * @returns {number} The matching variant index or the current programmatic selection.
   */
  #effectiveVariantIndex(): number {
    if (this.isConnected) {
      const index = this.variantSelectors.findIndex((selectors) =>
        selectors.some((selector) => this.matches(`:is(${selector})`)),
      );
      if (index !== -1) return index;
    }
    return this.#variantIndex ?? this.selectVariant();
  }

  /**
   * Updates the host CSS class when the selected variant index changes.
   * @returns {void}
   */
  #applyVariant(): void {
    const index = this.selectVariant();
    if (index === this.#variantIndex) return;
    if (this.#variantIndex !== undefined) this.classList.remove(variantClass(this.#variantIndex));
    this.#variantIndex = index;
    this.classList.add(variantClass(index));
  }

  /**
   * Reads the generated text bindings from this component's constructor.
   * @returns {readonly FigmaticTextBinding[]} The text attribute definitions.
   */
  get #textBindings(): readonly FigmaticTextBinding[] {
    return (this.constructor as typeof FigmaticComponent).textBindings;
  }

  /**
   * Reads the generated variant attribute mapping from this component's constructor.
   * @returns {Readonly<Record<string, string>>} Variant types keyed by data attribute.
   */
  get #variantAttributes(): Readonly<Record<string, string>> {
    return (this.constructor as typeof FigmaticComponent).variantAttributes;
  }

  /**
   * Reads the generated paint bindings from this component's constructor.
   * @returns {Readonly<Record<string, FigmaticPaintBinding>>} Paint bindings keyed by data attribute.
   */
  get #paintAttributes(): Readonly<Record<string, FigmaticPaintBinding>> {
    return (this.constructor as typeof FigmaticComponent).paintAttributes;
  }

  /**
   * Updates authored text or native input properties within the component's own layers.
   * @param {FigmaticTextBinding} binding The generated attribute and text targets.
   * @param {string | null} value The override to apply, or null to restore the authored value.
   * @param {Node} scope The component host or its pending template clone.
   * @returns {void}
   */
  #applyTextBinding(binding: FigmaticTextBinding, value: string | null, scope: Node = this): void {
    for (const { id, target, value: defaultValue } of binding.targets) {
      const element = this.#textMarkers.get(id);
      if (!element || !scope.contains(element)) continue;
      const owner = element.closest(instanceMarker);
      if (owner && owner !== this && scope.contains(owner)) continue;

      const text = value ?? defaultValue;
      if (target === "text") {
        if (element.textContent !== text) {
          const styled = text === defaultValue ? this.#styledText.get(element) : undefined;
          if (styled) element.replaceChildren(styled.cloneNode(true));
          else element.textContent = text;
        }
      } else if (element.localName === "input" && element.namespaceURI === "http://www.w3.org/1999/xhtml") {
        const input = element as HTMLInputElement;
        if (input[target] !== text) input[target] = text;
      }
    }
  }

  /**
   * Detects when an ancestor already mounts this component class with the same variant.
   * @returns {boolean} Whether mounting the template would repeat an ancestor instance.
   */
  #isRecursiveInstance(): boolean {
    for (let ancestor = this.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (
        ancestor instanceof FigmaticComponent &&
        ancestor.constructor === this.constructor &&
        ancestor.#variantIndex === this.#variantIndex
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Restores a variant's generated defaults when its selection is empty.
   * @param {string} type The variant type whose defaults apply.
   * @param {readonly string[]} values The requested selection.
   * @returns {readonly string[]} The requested values or that variant type's default values.
   */
  #withDefault(type: string, values: readonly string[]): readonly string[] {
    return values.length ? values : (this.#defaultVariants.get(type) ?? values);
  }

  /**
   * Reads initial variant selections from the JSON attribute used by older generated modules.
   * @returns {void}
   */
  #readLegacyVariants(): void {
    const attribute = this.getAttribute("data-figma-variants");
    if (!attribute) return;

    let selection: unknown;
    try {
      selection = JSON.parse(attribute);
    } catch {
      return;
    }
    if (!selection || typeof selection !== "object" || Array.isArray(selection)) return;

    for (const [type, values] of Object.entries(selection)) {
      if (
        !this.#initialSelections.has(type) &&
        Array.isArray(values) &&
        values.every((value) => typeof value === "string")
      ) {
        this.#variants.set(type, this.#withDefault(type, values));
      }
    }
  }

  /**
   * Adds the stylesheet once for this template in its owning document.
   * @param {HTMLTemplateElement} template The template used to identify the stylesheet.
   * @returns {void}
   */
  #attachStyles(template: HTMLTemplateElement): void {
    const document = this.ownerDocument;
    const templates = stylesByDocument.get(document) ?? new WeakSet<HTMLTemplateElement>();
    if (templates.has(template)) return;
    const styles = this.styles;
    if (!styles || !document.head) return;

    const element = document.createElement("style");
    element.textContent = styles;
    document.head.append(element);
    templates.add(template);
    stylesByDocument.set(document, templates);
  }

  /**
   * Applies a paint override and preserves the original inline declarations for later restoration.
   * @param {PaintTarget} target The HTML or SVG paint target.
   * @param {string} property The CSS property to override.
   * @param {string | null} value The override, or null to restore the original declarations.
   * @returns {void}
   */
  #applyInlinePaint(target: PaintTarget, property: string, value: string | null): void {
    const properties = property === "background" ? backgroundProperties : [property];
    const { style } = target;
    const originals = this.#originalPaints.get(target) ?? new Map<string, InlinePaint[]>();
    const original = originals.get(property);
    if (original) {
      for (const name of properties) style.removeProperty(name);
      for (const { name, value, priority } of original) style.setProperty(name, value, priority);
    }

    if (!value?.trim()) {
      originals.delete(property);
      return;
    }

    if (!original) {
      const source = Array.from(style)
        .filter((name) => properties.includes(name))
        .map((name) => ({ name, value: style.getPropertyValue(name), priority: style.getPropertyPriority(name) }));
      originals.set(property, source);
      this.#originalPaints.set(target, originals);
    }
    style.setProperty(property, value);
  }

  /**
   * Routes a generated paint binding to the component's own layer or SVG paths.
   * @param {FigmaticPaintBinding} binding The source layer and paint property.
   * @param {string | null} value The override, or null to restore the original declarations.
   * @param {Node} scope The component host or its pending template clone.
   * @param {boolean} reactive Whether the binding should remember the underlying declarations.
   * @returns {void}
   */
  #applyPaintBinding(binding: FigmaticPaintBinding, value: string | null, scope: Node = this, reactive = true): void {
    const apply = (target: PaintTarget, property: string) => {
      if (reactive) this.#applyInlinePaint(target, property, value);
      else if (value !== null) target.style.setProperty(property, value);
    };
    for (const layer of this.#paintLayers.get(binding.layer) ?? []) {
      if (!scope.contains(layer)) continue;
      const owner = layer.closest(instanceMarker);
      if (owner && owner !== this && scope.contains(owner)) continue;

      if (binding.property === "fill" || binding.property === "stroke") {
        if (layer.namespaceURI === svgNamespace) apply(layer, binding.property);
        continue;
      }

      const paths = layer.querySelectorAll<SVGElement>(":scope > svg > [data-figma-fill]");
      if (paths.length) {
        if (binding.property === "color") for (const path of paths) apply(path, "fill");
      } else {
        const property = layer.localName === "span" || layer.localName === "input" ? "color" : "background";
        if (binding.property === property) apply(layer, property);
      }
    }
  }

  /**
   * Applies the initial paint overrides from the JSON attribute used by older generated modules.
   * @param {DocumentFragment} content The cloned template containing the paint targets.
   * @returns {void}
   */
  #applyLegacyPaints(content: DocumentFragment): void {
    const attribute = this.getAttribute("data-figma-paints");
    if (!attribute) return;

    let overrides: unknown;
    try {
      overrides = JSON.parse(attribute);
    } catch {
      return;
    }
    if (!Array.isArray(overrides)) return;

    for (const override of overrides) {
      if (!override || typeof override.layer !== "string") continue;
      for (const property of ["color", "background"] as const) {
        if (typeof override[property] === "string") {
          this.#applyPaintBinding({ layer: override.layer, property }, override[property], content, false);
        }
      }
    }
  }

  /**
   * Gives every inline SVG copy an independent namespace for its local references.
   * @param {DocumentFragment} content The cloned component template.
   * @param {string} hostName The host custom element tag used in the ID prefix.
   * @returns {void}
   */
  #scopeSvgReferences(content: DocumentFragment, hostName: string): void {
    for (const svg of content.querySelectorAll(exportedSvg)) {
      const elements = [svg, ...svg.querySelectorAll("*")].filter(
        (element) => element.namespaceURI === svgNamespace && element.closest(exportedSvg) === svg,
      );
      const ids = new Map<string, string>();
      let prefix: string | undefined;
      for (const { id } of elements) {
        if (!id) continue;
        prefix ??= `${hostName}-svg-${++nextSvgScope}-`;
        ids.set(id, prefix + id);
      }
      if (!ids.size) continue;

      for (const element of elements) {
        const scoped = ids.get(element.id);
        if (scoped) element.id = scoped;
        for (const attribute of element.attributes) {
          const { name, value } = attribute;
          if (name === "id" || name === "style") continue;

          if (name === "href" || name === "xlink:href") {
            const fragment = value.startsWith("#") ? ids.get(value.slice(1)) : undefined;
            if (fragment) attribute.value = `#${fragment}`;
            continue;
          }

          const rewritten = value.replace(svgUrlReference, (match: string, _quote: string, id: string) => {
            const fragment = ids.get(id);
            return fragment ? match.replace(`#${id}`, () => `#${fragment}`) : match;
          });
          if (rewritten !== value) attribute.value = rewritten;
        }
      }
    }
  }

  /**
   * Clones the template, initializes its bindings, and mounts it as the host's light DOM.
   * @param {HTMLTemplateElement} template The shared template produced by the generator.
   * @returns {void}
   */
  #mountTemplate(template: HTMLTemplateElement): void {
    const content = this.ownerDocument.importNode(template.content, true);
    this.#scopeSvgReferences(content, this.localName);
    const paintAttributes = Object.entries(this.#paintAttributes);
    if (paintAttributes.length || this.hasAttribute("data-figma-paints")) {
      for (const layer of content.querySelectorAll<PaintTarget>("[data-figma-layer]")) {
        const id = layer.getAttribute("data-figma-layer");
        if (id === null || layer.closest(instanceMarker)) continue;
        const matches = this.#paintLayers.get(id) ?? [];
        matches.push(layer);
        this.#paintLayers.set(id, matches);
      }
      this.#applyLegacyPaints(content);
      for (const [attribute, binding] of paintAttributes) {
        const value = this.getAttribute(attribute);
        if (value !== null) this.#applyPaintBinding(binding, value, content);
      }
    }

    // Collect instances before attaching the fragment, when child components have yet to connect.
    for (const child of content.querySelectorAll<HTMLElement>(instanceMarker)) {
      const name = child.getAttribute("data-figma-instance");
      if (name === null || child.parentElement?.closest(instanceMarker)) continue;
      const instances = this.#instances.get(name);
      if (instances) instances.push(child);
      else this.#instances.set(name, [child]);
    }

    const inputs = Array.from(content.querySelectorAll<HTMLInputElement>("input[data-figma-input]")).filter(
      (candidate) => !candidate.closest(instanceMarker),
    );
    for (const input of inputs) {
      input.addEventListener("input", () => {
        for (const alternate of inputs) {
          if (alternate !== input && alternate.value !== input.value) alternate.value = input.value;
        }
      });
    }

    const bindings = this.#textBindings;
    if (bindings.length) {
      for (const element of content.querySelectorAll("[data-figma-text]")) {
        const id = element.getAttribute("data-figma-text");
        if (id === null || element.closest(instanceMarker)) continue;
        this.#textMarkers.set(id, element);
        if (element.firstElementChild) {
          const styled = this.ownerDocument.createDocumentFragment();
          styled.append(...Array.from(element.childNodes, (child) => child.cloneNode(true)));
          this.#styledText.set(element, styled);
        }
      }
      for (const binding of bindings) {
        const value = this.getAttribute(binding.attribute);
        if (value !== null) this.#applyTextBinding(binding, value, content);
      }
    }

    this.replaceChildren(content);
  }
}
