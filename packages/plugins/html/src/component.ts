import type { FigmaticTextBinding, FigmaticPaintBinding, FigmaticInstanceAttributes } from "./types/component-bindings";
import { parseVariantAttribute } from "./utils/variant-attribute";
import {
  matchVariantIndex,
  variantClass,
  variantClassAliases,
  variantClassLists,
  type VariantOption,
} from "./utils/variant-selection";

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
const liveInstanceMarker = "[data-figma-instance]:not([data-figma-instance-snapshot])";
const activeVariantProperty = "--figmatic-active-variant";
let compactVariantClasses = false;

/**
 * Uses only compact variant classes in an optimized component bundle.
 * @returns {void}
 */
export function configureCompactVariantClasses(): void {
  compactVariantClasses = true;
}

const layerSlotAttribute = "data-figma-layer-slot";
const layerContentAttribute = "data-figma-layer-content";
const layerPaintAttribute = "data-figma-layer";
const variantStateAttributes = [
  "disabled",
  "required",
  "readonly",
  "checked",
  "aria-disabled",
  "aria-readonly",
  "aria-checked",
  "aria-invalid",
  "href",
];
const variantEvents = [
  "pointerover",
  "pointerout",
  "pointerdown",
  "pointerup",
  "pointercancel",
  "keydown",
  "keyup",
  "focusin",
  "focusout",
  "beforeinput",
  "input",
  "change",
  "toggle",
];
const editorMarker = "[data-figma-input]";
const placeholderMarker = "[data-figma-placeholder]";

/** Base class for generated Figmatic custom elements. */
export class FigmaticComponent<
  Variants extends Record<keyof Variants, string> = Record<string, string>,
  Children extends Record<keyof Children, HTMLElement> = Record<string, HTMLElement>,
> extends HTMLElement {
  static readonly textBindings: readonly FigmaticTextBinding[] = [];
  protected static readonly variantAttributes: Readonly<Record<string, string>> = {};
  protected static readonly instanceAttributes: FigmaticInstanceAttributes | undefined = undefined;
  protected static readonly hasVariantContent: boolean = false;
  protected static readonly hasInteractiveVariants: boolean = false;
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
      ...(this.instanceAttributes || this.hasVariantContent ? variantStateAttributes : []),
    ];
  }

  readonly #variants = new Map<string, readonly string[]>();
  readonly #defaultVariants = new Map<string, readonly string[]>();
  readonly #initialSelections = new Set<string>();
  readonly #instances = new Map<string, HTMLElement[]>();
  #variantSlots: Map<string, PaintTarget> | undefined;
  #variantAttributesIndex: number | undefined;
  #variantContents: Map<string, Map<number, HTMLTemplateElement>> | undefined;
  #renderedContents: WeakMap<Element, HTMLTemplateElement> | undefined;
  #variantTextAttributes: Map<Element, string> | undefined;
  #restingTextBindings: FigmaticTextBinding[] | undefined;
  readonly #textMarkers = new Map<string, Element>();
  readonly #paintLayers = new Map<string, PaintTarget[]>();
  readonly #originalPaints = new WeakMap<PaintTarget, Map<string, InlinePaint[]>>();
  readonly #styledText = new WeakMap<Element, DocumentFragment>();
  #template: HTMLTemplateElement | undefined;
  #variantIndex: number | undefined;
  #appliedVariantClasses: readonly string[] = [];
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
      this.refreshVariantAttributes();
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
    if (variantStateAttributes.includes(name)) {
      if (previous !== value && this.hasInteractiveVariants) this.refreshVariantAttributes();
      return;
    }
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
   * Sets the selected values for a variant type and refreshes the resolved host classes.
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
   * Stores a selection and applies its CSS classes when the component is connected.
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
   * Provides the authored programmatic selections in variant row order.
   * @returns {readonly (VariantOption | undefined)[]} Selectable variant combinations.
   */
  protected get variantOptions(): readonly (VariantOption | undefined)[] {
    return [];
  }

  /**
   * Indicates whether CSS state changes require runtime synchronization.
   * @returns {boolean} Whether CSS can change runtime-managed layers or attributes.
   */
  protected get hasInteractiveVariants(): boolean {
    return (this.constructor as typeof FigmaticComponent).hasInteractiveVariants || this.variantSelectors.length > 0;
  }

  /**
   * Provides selector groups used by older generated components for their interactive states.
   * @returns {readonly (readonly string[])[]} The legacy selector groups in variant order.
   */
  protected get variantSelectors(): readonly (readonly string[])[] {
    return [];
  }

  /**
   * Allows a specialized component to prepare its own layers before the clone is mounted.
   *
   * @param {DocumentFragment} content The pending light DOM template clone.
   * @returns {void}
   */
  protected prepareTemplate(content: DocumentFragment): void {
    void content;
  }

  /**
   * Reads the rendered variant index, including any active CSS interaction state.
   *
   * @returns {number} The active variant index.
   */
  protected get activeVariantIndex(): number {
    return this.#effectiveVariantIndex();
  }

  /**
   * Reads the programmatically selected row before CSS interaction states apply.
   * @returns {number} The selected variant index.
   */
  protected get selectedVariantIndex(): number {
    return this.#variantIndex ?? this.selectVariant();
  }

  /**
   * Lets editable components apply input bindings from their active authored row.
   *
   * @returns {boolean} Whether the subclass manages editable bindings.
   */
  protected get managesEditableBindings(): boolean {
    return false;
  }

  /**
   * Reads the current text from its reflected attribute or a legacy template default.
   * @param {string} attribute The generated text data attribute name.
   * @returns {string | undefined} The resolved text, if available for the selected variant.
   */
  protected getTextValue(attribute: string): string | undefined {
    const value = this.getAttribute(attribute);
    if (value !== null) return value;
    const binding = this.#textBindings.find((binding) => binding.attribute === attribute);
    return binding?.defaults?.[this.selectedVariantIndex];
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
   * @returns {number} The selected variant index.
   */
  protected selectVariant(): number {
    return matchVariantIndex(this.variantOptions, this.#variants);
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
   * Resolves the active row from the component stylesheet or its programmatic selection.
   * @returns {number} The current variant index, including browser interaction states.
   */
  #effectiveVariantIndex(): number {
    if (this.isConnected && this.hasInteractiveVariants) {
      const computed = this.ownerDocument.defaultView?.getComputedStyle(this);
      const active = computed?.getPropertyValue(activeVariantProperty).trim();
      const row = active && Number(active);
      if (typeof row === "number" && Number.isInteger(row) && row >= 0) return row;

      const legacyRow = this.variantSelectors.findIndex((selectors) =>
        selectors.some((selector) => selector === "" || this.matches(selector)),
      );
      if (legacyRow !== -1) return legacyRow;
    }
    return this.selectedVariantIndex;
  }

  /**
   * Updates the host classes for the resolved row and applies its attribute overrides.
   * @returns {void}
   */
  #applyVariant(): void {
    const index = this.selectVariant();
    if (index === this.#variantIndex) return;
    this.#variantIndex = index;

    const options = this.variantOptions;
    const classes = options.length
      ? [
          ...(compactVariantClasses ? [] : (variantClassLists(options)[index] ?? [])),
          ...(variantClassAliases(options)[index] ?? []),
        ]
      : [variantClass(index)];
    this.classList.remove(...this.#appliedVariantClasses.filter((name) => !classes.includes(name)));
    this.classList.add(...classes);
    this.#appliedVariantClasses = classes;
    this.refreshVariantAttributes();
    for (const binding of this.#restingTextBindings ?? []) {
      this.#applyTextBinding(binding, this.getAttribute(binding.attribute));
    }
  }

  /**
   * Reflects the active variant's authored attributes and content onto shared layers.
   *
   * @returns {void}
   */
  protected refreshVariantAttributes(): void {
    const slots = this.#variantSlots;
    if (!slots?.size) return;
    const index = this.#effectiveVariantIndex();
    if (index === this.#variantAttributesIndex) return;

    const rows = this.#instanceAttributes;
    const previous = this.#variantAttributesIndex === undefined ? {} : (rows?.[this.#variantAttributesIndex] ?? {});
    const next = rows?.[index] ?? {};
    this.#variantAttributesIndex = index;
    for (const id of new Set([...Object.keys(previous), ...Object.keys(next)])) {
      const layer = slots.get(id);
      if (layer) this.#updateLayerAttributes(layer, previous[id] ?? {}, next[id] ?? {});
    }
    for (const [id, variants] of this.#variantContents ?? []) {
      const layer = slots.get(id);
      if (!layer) continue;
      const attribute = this.#variantTextAttributes?.get(layer);
      if (attribute && this.hasInteractiveVariants) continue;
      this.#renderLayerContent(layer, variants.get(index), attribute ? this.getAttribute(attribute) : null);
    }
  }

  /**
   * Updates attributes whose authored value differs between two variants.
   *
   * @param {PaintTarget} layer Shared layer or child host.
   * @param {Readonly<Record<string, string>>} previous Attributes authored in the previous variant.
   * @param {Readonly<Record<string, string>>} next Attributes authored in the active variant.
   * @returns {void}
   */
  #updateLayerAttributes(
    layer: PaintTarget,
    previous: Readonly<Record<string, string>>,
    next: Readonly<Record<string, string>>,
  ): void {
    for (const attribute of new Set([...Object.keys(previous), ...Object.keys(next)])) {
      const value = next[attribute];
      if (value === previous[attribute]) continue;
      const paintChanged = attribute === layerPaintAttribute && this.contains(layer);
      if (paintChanged) this.#unregisterPaintLayer(layer);
      if (value === undefined) layer.removeAttribute(attribute);
      else if (layer.getAttribute(attribute) !== value) layer.setAttribute(attribute, value);
      if (paintChanged && value !== undefined) this.#registerPaintLayer(layer, value);
    }
  }

  /**
   * Renders changing content in its existing layer and preserves reflected text overrides.
   *
   * @param {PaintTarget} layer The shared layer whose body is variant-dependent.
   * @param {HTMLTemplateElement | undefined} fragment The active authored body, when present.
   * @param {string | null} value The reflected text override, if set.
   * @returns {void}
   */
  #renderLayerContent(layer: PaintTarget, fragment: HTMLTemplateElement | undefined, value: string | null): void {
    if (value !== null && value !== fragment?.content.textContent) {
      if (layer.textContent !== value) layer.textContent = value;
      this.#renderedContents?.delete(layer);
      return;
    }
    if (!fragment || this.#renderedContents?.get(layer) === fragment) return;

    const content = this.ownerDocument.importNode(fragment.content, true);
    this.#scopeSvgReferences(content, this.localName);
    layer.replaceChildren(content);
    this.#renderedContents?.set(layer, fragment);
    const paintId = layer.getAttribute(layerPaintAttribute);
    if (paintId !== null && this.contains(layer)) this.#reflectLayerPaints(layer, paintId, true);
  }

  /**
   * Checks CSS interaction states after events that can change the active variant.
   *
   * @returns {void}
   */
  #watchVariantStates(): void {
    if (!this.#variantSlots?.size || !this.hasInteractiveVariants) return;
    let pending = false;
    const update = (): void => {
      if (pending) return;
      pending = true;
      queueMicrotask(() => {
        pending = false;
        if (this.isConnected) this.refreshVariantAttributes();
      });
    };
    for (const event of variantEvents) this.addEventListener(event, update, { capture: true });
  }

  /**
   * Reads the authored attributes for shared layers and child instances.
   *
   * @returns {FigmaticInstanceAttributes | undefined} Attributes by variant index and layer slot.
   */
  get #instanceAttributes(): FigmaticInstanceAttributes | undefined {
    return (this.constructor as typeof FigmaticComponent).instanceAttributes;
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
    const resting =
      binding.defaults && this.hasInteractiveVariants ? (binding.defaults[this.selectedVariantIndex] ?? "") : undefined;
    for (const { id, target, value: defaultValue } of binding.targets) {
      const element = this.#textMarkers.get(id);
      if (!element || !scope.contains(element)) continue;
      if (
        this.managesEditableBindings &&
        target !== "text" &&
        element.matches(`${editorMarker}, ${placeholderMarker}`)
      ) {
        continue;
      }
      const owner = element.closest(liveInstanceMarker);
      if (owner && owner !== this && scope.contains(owner)) continue;

      const slot = element.getAttribute(layerSlotAttribute);
      const fragments = slot === null ? undefined : this.#variantContents?.get(slot);
      const text = value ?? resting ?? defaultValue ?? "";
      if (target === "text" && fragments) {
        const fragment = fragments.get(this.selectedVariantIndex);
        this.#renderLayerContent(element as PaintTarget, fragment, fragment ? value : text);
        continue;
      }

      if (
        target === "text" ||
        (element.matches(editorMarker) && element.localName !== "input") ||
        element.matches(placeholderMarker)
      ) {
        this.writeTextLayer(element, text, defaultValue);
      } else if (element.localName === "input" && element.namespaceURI === "http://www.w3.org/1999/xhtml") {
        const input = element as HTMLInputElement;
        if (input[target] !== text) input[target] = text;
      }
    }
  }

  /**
   * Updates a text layer and restores its authored spans when the authored value returns.
   *
   * @param {Element} element The text layer to update.
   * @param {string} text The desired plain text value.
   * @param {string} [defaultValue] The authored value represented by the saved markup.
   * @returns {void}
   */
  protected writeTextLayer(element: Element, text: string, defaultValue?: string): void {
    if (element.textContent === text) return;
    const styled = text === defaultValue ? this.#styledText.get(element) : undefined;
    if (styled) element.replaceChildren(styled.cloneNode(true));
    else element.textContent = text;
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
    this.#collectVariantContents(content);

    // Collect instances before attaching the fragment, when child components have yet to connect.
    const slots = this.#instanceAttributes || this.#variantContents ? new Map<string, PaintTarget>() : undefined;
    for (const child of content.querySelectorAll<HTMLElement>(instanceMarker)) {
      const name = child.getAttribute("data-figma-instance");
      if (name === null || child.parentElement?.closest(instanceMarker)) continue;
      const slot = child.getAttribute("data-figma-instance-id");
      if (slot !== null) slots?.set(slot, child);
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
        if (id === null || element.closest(liveInstanceMarker)) continue;
        this.#textMarkers.set(id, element);
        if (element.firstElementChild) {
          const styled = this.ownerDocument.createDocumentFragment();
          styled.append(...Array.from(element.childNodes, (child) => child.cloneNode(true)));
          this.#styledText.set(element, styled);
        }
      }
    }

    if (slots) {
      for (const layer of content.querySelectorAll<PaintTarget>("[data-figma-layer-slot]")) {
        const slot = layer.getAttribute(layerSlotAttribute);
        if (slot !== null && !layer.parentElement?.closest(instanceMarker)) slots.set(slot, layer);
      }
    }
    this.#variantSlots = slots;
    this.#collectVariantTextAttributes(bindings);
    this.refreshVariantAttributes();
    this.#mountPaintLayers(content);
    const interactive = this.hasInteractiveVariants;
    for (const binding of bindings) {
      const value = this.getAttribute(binding.attribute);
      const hasRestingCopy = interactive && binding.defaults;
      if (hasRestingCopy) (this.#restingTextBindings ??= []).push(binding);
      if (value !== null || hasRestingCopy) this.#applyTextBinding(binding, value, content);
    }
    this.prepareTemplate(content);
    this.#watchVariantStates();
    this.replaceChildren(content);
    this.refreshVariantAttributes();
  }

  /**
   * Collects authored variant bodies without adding their inert templates to the mounted DOM.
   *
   * @param {DocumentFragment} content The cloned component template.
   * @returns {void}
   */
  #collectVariantContents(content: DocumentFragment): void {
    if (!(this.constructor as typeof FigmaticComponent).hasVariantContent) return;
    this.#variantContents = new Map();
    this.#renderedContents = new WeakMap();
    for (const fragment of content.querySelectorAll<HTMLTemplateElement>("template[data-figma-layer-content]")) {
      const id = fragment.getAttribute(layerContentAttribute);
      const indices = fragment.getAttribute("data-figma-active")?.split(" ");
      if (!id || !indices) continue;
      const variants = this.#variantContents.get(id) ?? new Map<number, HTMLTemplateElement>();
      for (const index of indices) variants.set(Number(index), fragment);
      this.#variantContents.set(id, variants);
      fragment.remove();
    }
  }

  /**
   * Associates each varying text layer with its reflected data attribute.
   *
   * @param {readonly FigmaticTextBinding[]} bindings The generated text bindings.
   * @returns {void}
   */
  #collectVariantTextAttributes(bindings: readonly FigmaticTextBinding[]): void {
    if (!this.#variantContents) return;
    this.#variantTextAttributes = new Map();
    for (const { attribute, targets } of bindings) {
      for (const { id, target } of targets) {
        const layer = this.#textMarkers.get(id);
        const slot = layer?.getAttribute(layerSlotAttribute);
        if (target === "text" && layer && slot && this.#variantContents.has(slot)) {
          this.#variantTextAttributes.set(layer, attribute);
        }
      }
    }
  }

  /**
   * Indexes paint targets after the active variant's attributes and bodies are in place.
   *
   * @param {DocumentFragment} content The cloned component template with active layers.
   * @returns {void}
   */
  #mountPaintLayers(content: DocumentFragment): void {
    const paintAttributes = Object.entries(this.#paintAttributes);
    if (!paintAttributes.length && !this.hasAttribute("data-figma-paints")) return;
    for (const layer of content.querySelectorAll<PaintTarget>("[data-figma-layer]")) {
      const id = layer.getAttribute(layerPaintAttribute);
      if (id === null || layer.closest(instanceMarker)) continue;
      this.#indexPaintLayer(layer, id);
    }
    this.#applyLegacyPaints(content);
    for (const [attribute, binding] of paintAttributes) {
      const value = this.getAttribute(attribute);
      if (value !== null) this.#applyPaintBinding(binding, value, content);
    }
  }

  /**
   * Tracks a layer under its currently authored paint ID.
   *
   * @param {PaintTarget} layer The shared paint target.
   * @param {string} id The corresponding Figma layer ID.
   * @returns {void}
   */
  #indexPaintLayer(layer: PaintTarget, id: string): void {
    const matches = this.#paintLayers.get(id) ?? [];
    matches.push(layer);
    this.#paintLayers.set(id, matches);
  }

  /**
   * Tracks a newly active paint ID and applies overrides associated with it.
   *
   * @param {PaintTarget} layer The shared paint target.
   * @param {string} id The new Figma layer ID.
   * @returns {void}
   */
  #registerPaintLayer(layer: PaintTarget, id: string): void {
    const owner = layer.closest(instanceMarker);
    if (owner && owner !== this) return;
    if (!Object.keys(this.#paintAttributes).length) return;
    this.#indexPaintLayer(layer, id);
    this.#reflectLayerPaints(layer, id, true);
  }

  /**
   * Restores a layer's authored paints before its paint ID changes.
   *
   * @param {PaintTarget} layer The shared paint target.
   * @returns {void}
   */
  #unregisterPaintLayer(layer: PaintTarget): void {
    const id = layer.getAttribute(layerPaintAttribute);
    if (id === null) return;
    const matches = this.#paintLayers.get(id);
    if (!matches?.includes(layer)) return;
    this.#reflectLayerPaints(layer, id, false);
    const remaining = matches.filter((match) => match !== layer);
    if (remaining.length) this.#paintLayers.set(id, remaining);
    else this.#paintLayers.delete(id);
  }

  /**
   * Applies or restores the reflected paints for a single layer.
   *
   * @param {PaintTarget} layer The shared paint target.
   * @param {string} id The active paint layer ID.
   * @param {boolean} apply Whether to apply the host overrides or restore the template's paints.
   * @returns {void}
   */
  #reflectLayerPaints(layer: PaintTarget, id: string, apply: boolean): void {
    for (const [attribute, binding] of Object.entries(this.#paintAttributes)) {
      if (binding.layer !== id) continue;
      const value = this.getAttribute(attribute);
      if (value !== null) this.#applyPaintBinding(binding, apply ? value : null, layer);
    }
  }
}

type EditableBinding = { attribute: string; value: string; defaults?: FigmaticTextBinding["defaults"] };
type EditablePlaceholder = { element: HTMLElement; binding: EditableBinding };
type EditableLayer = {
  editor: HTMLElement;
  placeholders: readonly EditablePlaceholder[];
  label: string | null;
  value: EditableBinding;
  hint: EditableBinding;
};

const inputLabelMarker = "[data-figma-input-label]";
const inputContentMarker = "data-figma-input-content";
const inputNameMarker = "data-figma-input-name";
const inputAriaAttributes = ["aria-label", "aria-labelledby", "aria-describedby", "aria-description", "aria-invalid"];
const inputAttributes = [
  "value",
  "placeholder",
  "disabled",
  "readonly",
  "required",
  "tabindex",
  ...inputAriaAttributes,
];
let nextInputLabelId = 0;

/**
 * Implements a single-line textbox over generated contenteditable text layers.
 */
export class FigmaticInputComponent<
  Variants extends Record<keyof Variants, string> = Record<string, string>,
  Children extends Record<keyof Children, HTMLElement> = Record<string, HTMLElement>,
> extends FigmaticComponent<Variants, Children> {
  static readonly formAssociated = true;

  /**
   * Observes native-style textbox attributes and generated Figmatic bindings.
   *
   * @returns {string[]} Attribute names observed by this custom element.
   */
  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, ...inputAttributes])];
  }

  readonly #internals = typeof this.attachInternals === "function" ? this.attachInternals() : undefined;
  readonly #layers: EditableLayer[] = [];
  readonly #fragments = new Map<string, Map<string, HTMLTemplateElement>>();
  readonly #renderedFragments = new WeakMap<HTMLElement, HTMLTemplateElement>();
  #pendingState = false;
  #labels: HTMLElement[] = [];
  #editedValue: string | undefined;
  #focusValue: string | undefined;
  #editedByUser = false;
  #movingFocus = false;
  #formDisabled = false;
  #selection: [number, number] = [0, 0];

  /**
   * Returns the current text, including edits shared by all variant layers.
   *
   * @returns {string} The current textbox value.
   */
  get value(): string {
    return this.#editedValue ?? this.#singleLine(this.defaultValue);
  }

  /**
   * Sets text without dispatching user input events.
   *
   * @param {string} value The new textbox value.
   */
  set value(value: string) {
    this.#editedValue = this.#singleLine(value);
    this.#editedByUser = false;
    if (this.#focusValue !== undefined) this.#focusValue = this.#editedValue;
    this.#refresh();
  }

  /**
   * Returns the authored or reflected value used on form reset.
   *
   * @returns {string} The default value of the selected variant.
   */
  get defaultValue(): string {
    const variant = String(this.selectedVariantIndex);
    const layer = this.#layerForVariant(variant);
    return this.getAttribute("value") ?? (layer ? this.#readBinding(layer.value, variant) : "");
  }

  /**
   * Sets the default text through the host's value attribute.
   *
   * @param {string} value The new default value.
   */
  set defaultValue(value: string) {
    this.setAttribute("value", this.#singleLine(value));
  }

  /**
   * Returns the reflected placeholder or the selected variant's authored hint.
   *
   * @returns {string} The current placeholder.
   */
  get placeholder(): string {
    const variant = String(this.selectedVariantIndex);
    const layer = this.#layerForVariant(variant);
    return this.getAttribute("placeholder") ?? (layer ? this.#hint(layer, variant) : "");
  }

  /**
   * Overrides the hint rendered by the placeholder layer.
   *
   * @param {string} value The new hint.
   */
  set placeholder(value: string) {
    this.setAttribute("placeholder", this.#singleLine(value));
  }

  /**
   * Returns the field name used by the ancestor form.
   *
   * @returns {string} The reflected name attribute.
   */
  get name(): string {
    return this.getAttribute("name") ?? "";
  }

  /**
   * Sets the name used when submitting this field.
   *
   * @param {string} value The new field name.
   */
  set name(value: string) {
    this.setAttribute("name", value);
  }

  /**
   * Reports whether this field is explicitly disabled.
   *
   * @returns {boolean} Whether the disabled attribute is present.
   */
  get disabled(): boolean {
    return this.hasAttribute("disabled");
  }

  /**
   * Changes whether the field is disabled.
   *
   * @param {boolean} value Whether the field should be disabled.
   */
  set disabled(value: boolean) {
    this.toggleAttribute("disabled", value);
  }

  /**
   * Reports whether editing the value is prevented.
   *
   * @returns {boolean} Whether the readonly attribute is present.
   */
  get readOnly(): boolean {
    return this.hasAttribute("readonly");
  }

  /**
   * Allows or prevents editing without removing the field from the tab order.
   *
   * @param {boolean} value Whether the field should be readonly.
   */
  set readOnly(value: boolean) {
    this.toggleAttribute("readonly", value);
  }

  /**
   * Reports whether a value is needed for form validation.
   *
   * @returns {boolean} Whether the required attribute is present.
   */
  get required(): boolean {
    return this.hasAttribute("required");
  }

  /**
   * Sets whether the field requires a value.
   *
   * @param {boolean} value Whether the field should be required.
   */
  set required(value: boolean) {
    this.toggleAttribute("required", value);
  }

  /**
   * Returns the form that owns this custom field.
   *
   * @returns {HTMLFormElement | null} The owning form, if present.
   */
  get form(): HTMLFormElement | null {
    return this.#internals?.form ?? this.closest("form");
  }

  /**
   * Focuses the active editable text layer.
   *
   * @param {FocusOptions} [options] Browser focus options.
   * @returns {void}
   */
  override focus(options?: FocusOptions): void {
    if (!this.#isDisabled()) this.#activeLayer()?.editor.focus(options);
  }

  /**
   * Blurs the owned editor when it has focus.
   *
   * @returns {void}
   */
  override blur(): void {
    this.#focusedLayer()?.editor.blur();
  }

  /**
   * Selects all of the current text.
   *
   * @returns {void}
   */
  select(): void {
    this.setSelectionRange(0, this.value.length);
  }

  /**
   * Gets the start of the current selection.
   *
   * @returns {number} The selection start or caret offset.
   */
  get selectionStart(): number {
    return this.#readSelection()[0];
  }

  /**
   * Moves the start of the current selection.
   *
   * @param {number} value The desired start offset.
   */
  set selectionStart(value: number) {
    this.setSelectionRange(value, Math.max(value, this.selectionEnd));
  }

  /**
   * Gets the end of the current selection.
   *
   * @returns {number} The selection end or caret offset.
   */
  get selectionEnd(): number {
    return this.#readSelection()[1];
  }

  /**
   * Moves the end of the current selection.
   *
   * @param {number} value The desired end offset.
   */
  set selectionEnd(value: number) {
    this.setSelectionRange(Math.min(value, this.selectionStart), value);
  }

  /**
   * Sets the text selection using character offsets through the authored spans.
   *
   * @param {number} start The selection start.
   * @param {number} end The selection end.
   * @returns {void}
   */
  setSelectionRange(start: number, end: number): void {
    const editor = this.#activeLayer()?.editor;
    const length = this.value.length;
    const to = Math.max(0, Math.min(end, length));
    const from = Math.max(0, Math.min(start, to));
    this.#selection = [from, to];
    const selection = this.ownerDocument.getSelection();
    if (!editor || !selection) return;

    const first = this.#textPoint(editor, from);
    const last = this.#textPoint(editor, to);
    const range = this.ownerDocument.createRange();
    range.setStart(first.node, first.offset);
    range.setEnd(last.node, last.offset);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  /**
   * Replaces a range of text and places the caret according to the requested mode.
   *
   * @param {string} replacement The replacement text.
   * @param {number} [start] The range start, defaulting to the current selection.
   * @param {number} [end] The range end, defaulting to the current selection.
   * @param {"select" | "start" | "end" | "preserve"} [selectionMode] The resulting selection behavior.
   * @returns {void}
   */
  setRangeText(
    replacement: string,
    start = this.selectionStart,
    end = this.selectionEnd,
    selectionMode: "select" | "start" | "end" | "preserve" = "preserve",
  ): void {
    if (start > end) throw new DOMException("The start exceeds the end of the range.", "IndexSizeError");
    const current = this.value;
    const from = Math.max(0, Math.min(start, current.length));
    const to = Math.max(from, Math.min(end, current.length));
    const text = this.#singleLine(replacement);
    const [selectionStart, selectionEnd] = this.#readSelection();
    const caret = from + text.length;
    this.value = current.slice(0, from) + text + current.slice(to);
    if (selectionMode === "select") this.setSelectionRange(from, caret);
    else if (selectionMode === "start") this.setSelectionRange(from, from);
    else if (selectionMode === "end") this.setSelectionRange(caret, caret);
    else {
      const delta = caret - to;
      const previousStart = selectionStart > to ? selectionStart + delta : Math.min(selectionStart, from);
      const previousEnd = selectionEnd > to ? selectionEnd + delta : selectionEnd > from ? caret : selectionEnd;
      this.setSelectionRange(previousStart, previousEnd);
    }
  }

  /**
   * Tests whether the field meets its required constraint.
   *
   * @returns {boolean} Whether the value is valid.
   */
  checkValidity(): boolean {
    return this.#internals?.checkValidity() ?? !this.#valueMissing();
  }

  /**
   * Reports the field's validation result.
   *
   * @returns {boolean} Whether the value is valid.
   */
  reportValidity(): boolean {
    return this.#internals?.reportValidity() ?? this.checkValidity();
  }

  /**
   * Mounts the textbox and synchronizes its form value.
   *
   * @returns {void}
   */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#refresh();
  }

  /**
   * Synchronizes textbox state after reflected attributes change.
   *
   * @param {string} name The changed attribute name.
   * @param {string | null} previous The previous attribute value.
   * @param {string | null} value The updated value.
   * @returns {void}
   */
  override attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    super.attributeChangedCallback(name, previous, value);
    if (previous !== value) this.#refresh();
  }

  /**
   * Applies a generated variant and refreshes the active field's accessibility and form state.
   *
   * @template {Name<Variants>} Type
   * @param {Type} type The variant type to update.
   * @param {readonly Variants[Type][]} values The values to select.
   * @returns {void}
   */
  override setVariant<Type extends Name<Variants>>(type: Type, values: readonly Variants[Type][]): void {
    super.setVariant(type, values);
    this.#refresh();
  }

  /**
   * Applies disabled state inherited from the associated form or a fieldset.
   *
   * @param {boolean} disabled Whether the form disables the field.
   * @returns {void}
   */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.#refresh();
  }

  /**
   * Clears user edits when the owning form resets.
   *
   * @returns {void}
   */
  formResetCallback(): void {
    this.#editedValue = undefined;
    this.#focusValue = undefined;
    this.#editedByUser = false;
    this.#refresh();
  }

  /**
   * Restores the saved state of this form-associated textbox.
   *
   * @param {File | string | FormData | null} value The state provided by the browser.
   * @returns {void}
   */
  formStateRestoreCallback(value: File | string | FormData | null): void {
    if (typeof value === "string") this.value = value;
  }

  /**
   * Gives the textbox control over value and placeholder bindings and selection.
   *
   * @returns {boolean} Whether the subclass handles input bindings.
   */
  protected override get managesEditableBindings(): boolean {
    return true;
  }

  /**
   * Collects editable layers and their authored hints and labels before the template is attached.
   *
   * @param {DocumentFragment} content The pending light DOM template clone.
   * @returns {void}
   */
  protected override prepareTemplate(content: DocumentFragment): void {
    this.#labels = Array.from(content.querySelectorAll<HTMLElement>(inputLabelMarker)).filter(
      (label) => !label.closest(instanceMarker),
    );
    for (const label of this.#labels) {
      label.id ||= "figmatic-input-label-" + ++nextInputLabelId;
    }

    this.#collectFragments(content);
    for (const editor of content.querySelectorAll<HTMLElement>(editorMarker)) {
      if (editor.closest(instanceMarker)) continue;
      const placeholders = Array.from(editor.parentElement?.children ?? []).filter(
        (element): element is HTMLElement => element instanceof HTMLElement && element.matches(placeholderMarker),
      );
      this.#layers.push({
        editor,
        placeholders: placeholders.map((element) => ({
          element,
          binding: this.#binding(element, "placeholder", element.textContent ?? ""),
        })),
        label: editor.getAttribute("aria-label"),
        value: this.#binding(editor, "value", editor.textContent ?? ""),
        hint: { attribute: "", value: editor.getAttribute("aria-placeholder") ?? "" },
      });
      this.#listen(editor);
    }
    if (!this.hasInteractiveVariants) return;

    for (const event of variantEvents) {
      // The editor's input listener must capture changes before any state refresh writes to its text.
      if (event === "beforeinput" || event === "input") continue;
      this.addEventListener(event, () => this.#scheduleState(), { capture: true });
    }
  }

  /**
   * Indexes inert text markup by the binding marker and the variants that use it.
   *
   * @param {DocumentFragment} content The pending light DOM template clone.
   * @returns {void}
   */
  #collectFragments(content: DocumentFragment): void {
    for (const fragment of content.querySelectorAll<HTMLTemplateElement>("template[" + inputContentMarker + "]")) {
      const marker = fragment.getAttribute(inputContentMarker);
      const active = fragment.getAttribute("data-figma-active");
      if (!marker || !active || fragment.closest(instanceMarker)) continue;
      const entries = this.#fragments.get(marker) ?? new Map<string, HTMLTemplateElement>();
      for (const variant of active.split(/\s+/)) entries.set(variant, fragment);
      this.#fragments.set(marker, entries);
    }
  }

  /**
   * Checks the active layout after the browser updates an interactive state.
   *
   * @returns {void}
   */
  #scheduleState(): void {
    if (this.#pendingState) return;
    this.#pendingState = true;
    queueMicrotask(() => {
      this.#pendingState = false;
      if (this.isConnected) this.#refresh();
    });
  }

  /**
   * Finds the Figmatic data attribute and original value for an editable layer.
   *
   * @param {HTMLElement | undefined} element The target text layer.
   * @param {"value" | "placeholder"} target The kind of editable binding.
   * @param {string} fallback The original content when the layer has no binding.
   * @returns {EditableBinding} The override attribute and authored default.
   */
  #binding(element: HTMLElement | undefined, target: "value" | "placeholder", fallback: string): EditableBinding {
    const id = element?.getAttribute("data-figma-text");
    const { textBindings } = this.constructor as typeof FigmaticInputComponent;
    for (const binding of textBindings) {
      const match = binding.targets.find((candidate) => candidate.target === target && candidate.id === id);
      if (match) return { attribute: binding.attribute, value: match.value ?? fallback, defaults: binding.defaults };
    }
    return { attribute: "", value: fallback };
  }

  /**
   * Reads a binding's reflected override or saved value.
   *
   * @param {EditableBinding} binding The binding to read.
   * @param {string} [variant] The authored variant index.
   * @returns {string} The current binding value.
   */
  #readBinding(binding: EditableBinding, variant?: string): string {
    const authored = variant === undefined ? undefined : binding.defaults?.[Number(variant)];
    return (binding.attribute ? this.getAttribute(binding.attribute) : undefined) ?? authored ?? binding.value;
  }

  /**
   * Resolves the authored hint associated with the current editor.
   *
   * @param {EditableLayer} layer The editor and its hint layers.
   * @param {string} variant The active variant index.
   * @returns {string} The hint for the current variant.
   */
  #hint(layer: EditableLayer, variant: string): string {
    const placeholder = layer.placeholders.find(({ element }) => this.#isActive(element, variant));
    return this.#readBinding(placeholder?.binding ?? layer.hint, variant);
  }

  /**
   * Determines whether an owned layer belongs to the selected variant.
   *
   * @param {HTMLElement} element The editor or label to check.
   * @param {string} variant The active variant index.
   * @returns {boolean} Whether the layer belongs to the selected row.
   */
  #isActive(element: HTMLElement, variant: string): boolean {
    for (let layer: HTMLElement | null = element; layer && layer !== this; layer = layer.parentElement) {
      const active = layer.getAttribute("data-figma-active");
      if (active && !active.split(/\s+/).includes(variant)) return false;
    }
    return true;
  }

  /**
   * Selects the editor exposed by the active variant.
   *
   * @returns {EditableLayer | undefined} The current editor, if the variant has one.
   */
  #activeLayer(): EditableLayer | undefined {
    return this.#layers.length ? this.#layerForVariant(String(this.activeVariantIndex)) : undefined;
  }

  /**
   * Finds the textbox layer belonging to a variant row.
   *
   * @param {string} variant The authored row index.
   * @returns {EditableLayer | undefined} The editor in that row, if present.
   */
  #layerForVariant(variant: string): EditableLayer | undefined {
    return this.#layers.find(({ editor }) => this.#isActive(editor, variant));
  }

  /**
   * Resolves the accessible label attached to the selected editor.
   *
   * @returns {string | null} The selected editor's label, when present.
   */
  #selectedLabel(): string | null {
    const index = this.selectedVariantIndex;
    const layer = this.#layerForVariant(String(index));
    if (!layer) return null;
    const slot = layer.editor.getAttribute(layerSlotAttribute);
    const { instanceAttributes } = this.constructor as typeof FigmaticInputComponent;
    return (slot === null ? undefined : instanceAttributes?.[index]?.[slot]?.[inputNameMarker]) ?? layer.label;
  }

  /**
   * Finds the editor with browser focus.
   *
   * @returns {EditableLayer | undefined} The focused editor, if owned by this field.
   */
  #focusedLayer(): EditableLayer | undefined {
    return this.#layers.find(({ editor }) => editor === this.ownerDocument.activeElement);
  }

  /**
   * Determines whether the editor can currently be used.
   *
   * @returns {boolean} Whether the field is disabled.
   */
  #isDisabled(): boolean {
    return this.disabled || this.#formDisabled;
  }

  /**
   * Tests the required constraint for the active textbox.
   *
   * @returns {boolean} Whether a required value is missing.
   */
  #valueMissing(): boolean {
    return this.required && !this.#isDisabled() && !this.readOnly && this.value.length === 0;
  }

  /**
   * Synchronizes editable layers, accessibility, and form state.
   *
   * @param {HTMLElement} [composing] The editor currently handling an IME composition.
   * @returns {void}
   */
  #refresh(composing?: HTMLElement): void {
    if (this.#layers.length === 0) return;
    const disabled = this.#isDisabled();
    this.#reflectInputState(disabled);
    this.refreshVariantAttributes();
    const variant = String(this.activeVariantIndex);
    const label = this.#labels.find((candidate) => candidate.textContent?.trim() && this.#isActive(candidate, variant));
    for (const layer of this.#layers) {
      this.#updateEditor(layer, variant, label, disabled, composing);
    }
    if (disabled) this.blur();
    else this.#retainEditorFocus();

    const missing = this.#valueMissing();
    const anchor = this.#activeLayer()?.editor;
    this.#internals?.setFormValue(disabled ? null : this.value);
    this.#internals?.setValidity(
      missing ? { valueMissing: true } : {},
      missing ? "Please fill out this field." : "",
      anchor,
    );
  }

  /**
   * Reflects the textbox's native-style CSS states on the custom element.
   *
   * @param {boolean} disabled Whether editing and focus are disabled.
   * @returns {void}
   */
  #reflectInputState(disabled: boolean): void {
    const empty = this.value.length === 0;
    this.toggleAttribute("data-figma-input-empty", empty);
    this.toggleAttribute("data-figma-input-disabled", disabled);
    this.toggleAttribute("data-figma-input-placeholder-shown", empty && this.placeholder.length > 0);
    const validity = disabled || this.readOnly ? null : this.#valueMissing() ? "invalid" : "valid";
    this.#reflect(this, "data-figma-input-validity", validity);
  }

  /**
   * Applies input state without replacing unchanged authored or live text.
   *
   * @param {EditableLayer} layer The editor with its authored text and hint.
   * @param {string} variant The active variant index.
   * @param {HTMLElement | undefined} label The currently visible authored label.
   * @param {boolean} disabled Whether editing and focus are disabled.
   * @param {HTMLElement | undefined} composing The editor handling composition, if any.
   * @returns {void}
   */
  #updateEditor(
    layer: EditableLayer,
    variant: string,
    label: HTMLElement | undefined,
    disabled: boolean,
    composing: HTMLElement | undefined,
  ): void {
    const { editor, placeholders, value } = layer;
    const active = this.#isActive(editor, variant);
    const restingVariant = active ? String(this.selectedVariantIndex) : undefined;
    const text = this.value;
    const prompt = this.placeholder;
    if (editor !== composing) {
      const selection = active && editor === this.ownerDocument.activeElement ? this.#readSelection(editor) : undefined;
      const changed = this.#writeInputText(
        editor,
        text,
        value,
        this.#editedValue === undefined ? restingVariant : undefined,
      );
      if (changed && selection) this.setSelectionRange(...selection);
    }
    if (active) {
      for (const { element, binding } of placeholders) {
        if (!this.#isActive(element, variant)) continue;
        this.#writeInputText(element, prompt, binding, restingVariant);
        const property = "--figmatic-placeholder-visibility";
        const visibility = text ? "hidden" : "";
        if (element.style.getPropertyValue(property) !== visibility) element.style.setProperty(property, visibility);
      }
    }

    editor.toggleAttribute("data-figma-input-empty", !text);
    this.#reflect(editor, "contenteditable", disabled || this.readOnly ? "false" : "plaintext-only");
    this.#reflect(editor, "tabindex", disabled ? "-1" : (this.getAttribute("tabindex") ?? "0"));
    this.#reflect(editor, "aria-placeholder", prompt || null);
    this.#reflect(editor, "aria-disabled", disabled ? "true" : null);
    this.#reflect(editor, "aria-readonly", this.readOnly ? "true" : null);
    this.#reflect(editor, "aria-required", this.required ? "true" : null);
    const explicitLabel = this.getAttribute("aria-label");
    this.#reflect(editor, "aria-label", explicitLabel ?? this.#selectedLabel());
    this.#reflect(
      editor,
      "aria-labelledby",
      this.getAttribute("aria-labelledby") ?? (explicitLabel === null ? (label?.id ?? null) : null),
    );
    for (const attribute of inputAriaAttributes.slice(2)) {
      this.#reflect(editor, attribute, this.getAttribute(attribute));
    }
  }

  /**
   * Updates editable text with the active authored markup when available.
   *
   * @param {HTMLElement} element The stable text layer to update.
   * @param {string} text The desired value or hint.
   * @param {EditableBinding} binding The authored defaults behind the text layer.
   * @param {string} [variant] The variant for authored markup, when no live edit is present.
   * @returns {boolean} Whether the editor's child nodes changed.
   */
  #writeInputText(element: HTMLElement, text: string, binding: EditableBinding, variant?: string): boolean {
    const id = element.getAttribute("data-figma-text");
    const authored = (variant === undefined ? undefined : binding.defaults?.[Number(variant)]) ?? binding.value;
    const fragment =
      id && variant !== undefined && text === authored ? this.#fragments.get(id)?.get(variant) : undefined;
    if (fragment && (this.#renderedFragments.get(element) !== fragment || element.textContent !== text)) {
      element.replaceChildren(this.ownerDocument.importNode(fragment.content, true));
      this.#renderedFragments.set(element, fragment);
      return true;
    }
    if (!fragment) this.#renderedFragments.delete(element);
    if (element.textContent === text) return false;
    this.writeTextLayer(element, text, authored);
    return true;
  }

  /**
   * Updates an editable attribute only when its value has changed.
   *
   * @param {HTMLElement} element The editor receiving the attribute.
   * @param {string} name The attribute to update.
   * @param {string | null} value The reflected value, or null to remove it.
   * @returns {void}
   */
  #reflect(element: HTMLElement, name: string, value: string | null): void {
    if (element.getAttribute(name) === value) return;
    if (value === null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  }

  /**
   * Connects browser editing, single-line handling, and commit events.
   *
   * @param {HTMLElement} editor The editable text layer.
   * @returns {void}
   */
  #listen(editor: HTMLElement): void {
    editor.addEventListener("beforeinput", (event) => {
      if (!event.isComposing && ["insertLineBreak", "insertParagraph"].includes(event.inputType)) {
        event.preventDefault();
      }
    });
    editor.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      if (!this.#isDisabled()) this.form?.requestSubmit();
    });
    editor.addEventListener("paste", (event) => this.#paste(editor, event));
    editor.addEventListener("input", (event) => {
      if (this.#isDisabled() || this.readOnly) {
        this.#refresh();
        return;
      }
      this.#editedByUser = true;
      this.#editedValue = this.#singleLine(editor.textContent ?? "");
      this.#focusValue ??= this.defaultValue;
      this.#refresh(event instanceof InputEvent && event.isComposing ? editor : undefined);
    });
    editor.addEventListener("focus", () => {
      if (this.#movingFocus) return;
      this.#focusValue = this.value;
      this.#editedByUser = false;
    });
    editor.addEventListener("blur", () => {
      if (this.#movingFocus) return;
      this.#readSelection(editor);
      if (this.#editedByUser && this.#focusValue !== undefined && this.#focusValue !== this.value) {
        this.dispatchEvent(new Event("change", { bubbles: true }));
      }
      this.#focusValue = undefined;
      this.#editedByUser = false;
    });
  }

  /**
   * Moves focus and the selected range to the active editor when a variant changes.
   *
   * @returns {void}
   */
  #retainEditorFocus(): void {
    if (this.#movingFocus || this.#isDisabled()) return;
    const focused = this.#focusedLayer()?.editor;
    if (!focused) return;
    const editor = this.#activeLayer()?.editor;
    if (!editor || editor === focused) return;

    const offsets = this.#readSelection(focused);
    this.#movingFocus = true;
    try {
      editor.focus({ preventScroll: true });
      if (this.ownerDocument.activeElement === editor) this.setSelectionRange(...offsets);
    } finally {
      this.#movingFocus = false;
    }
  }

  /**
   * Inserts a multiline paste as plain text with newline characters removed.
   *
   * @param {HTMLElement} editor The editor handling the paste.
   * @param {ClipboardEvent} event The browser paste event.
   * @returns {void}
   */
  #paste(editor: HTMLElement, event: ClipboardEvent): void {
    const text = event.clipboardData?.getData("text/plain");
    if (!text || text === this.#singleLine(text)) return;
    event.preventDefault();
    if (this.#isDisabled() || this.readOnly) return;
    const initialValue = this.#focusValue ?? this.value;
    this.setRangeText(text, this.selectionStart, this.selectionEnd, "end");
    this.#focusValue = initialValue;
    editor.dispatchEvent(
      new InputEvent("input", {
        inputType: "insertFromPaste",
        data: this.#singleLine(text),
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Strips newline characters as a single-line text input does.
   *
   * @param {string} value Raw text from markup, code, or the editor.
   * @returns {string} Single-line text.
   */
  #singleLine(value: string): string {
    return String(value ?? "").replace(/[\r\n]/g, "");
  }

  /**
   * Locates a plain-text offset within an editor's styled child spans.
   *
   * @param {HTMLElement} editor The editor containing the text.
   * @param {number} offset The plain-text offset.
   * @returns {{ node: Node, offset: number }} A DOM range boundary.
   */
  #textPoint(editor: HTMLElement, offset: number): { node: Node; offset: number } {
    const walker = this.ownerDocument.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.textContent?.length ?? 0;
      if (offset <= length) return { node, offset };
      offset -= length;
    }
    return { node: editor, offset: editor.childNodes.length };
  }

  /**
   * Reads text offsets from the browser selection and retains them after blur.
   *
   * @param {HTMLElement} [editor] The editor whose selection should be read.
   * @returns {[number, number]} The saved start and end offsets.
   */
  #readSelection(editor = this.#activeLayer()?.editor): [number, number] {
    const selection = this.ownerDocument.getSelection();
    if (!editor || !selection?.rangeCount) return this.#selection;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return this.#selection;

    const start = this.ownerDocument.createRange();
    start.selectNodeContents(editor);
    start.setEnd(range.startContainer, range.startOffset);
    const end = start.cloneRange();
    end.setEnd(range.endContainer, range.endOffset);
    this.#selection = [start.toString().length, end.toString().length];
    return this.#selection;
  }
}
