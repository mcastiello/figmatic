import { matchVariantIndex } from "./variant-selection";

type Name<T> = Extract<keyof T, string>;

export type FigmaticTextBinding = {
  attribute: string;
  targets: readonly { id: string; target: "text" | "placeholder" | "value"; value: string }[];
  defaults: Readonly<Record<number, string | undefined>>;
};

const stylesByDocument = new WeakMap<Document, WeakSet<HTMLTemplateElement>>();
const variantClass = (index: number) => `fv${index.toString(36)}`;

/** Build a CSS-safe custom element name from its base name and package version. */
export function getComponentTag(name: string, version: string): string {
  const suffix = version
    .replace(/^(\d+)\.(\d+)\.(\d+)/, "$1-$2-$3")
    .replace(/[^a-z\d-]/gu, (character) => `_${character.codePointAt(0)!.toString(16)}_`);
  return `${name}-v${suffix}`;
}
const instanceMarker = "[data-figma-instance]";

/** Base class for generated Figmatic custom elements. */
export class FigmaticComponent<
  Variants extends Record<keyof Variants, string> = Record<string, string>,
  Children extends Record<keyof Children, HTMLElement> = Record<string, HTMLElement>,
> extends HTMLElement {
  static readonly textBindings: readonly FigmaticTextBinding[] = [];

  static get observedAttributes(): string[] {
    return this.textBindings.map(({ attribute }) => attribute);
  }

  readonly #variants = new Map<string, readonly string[]>();
  readonly #initialSelections = new Set<string>();
  readonly #instances = new Map<string, HTMLElement[]>();
  readonly #textMarkers = new Map<string, Element>();
  #template: HTMLTemplateElement | undefined;
  #variantIndex: number | undefined;
  #hasConnected = false;

  constructor(defaults: { [Type in keyof Variants]?: readonly Variants[Type][] } = {}) {
    super();
    for (const type of Object.keys(defaults) as Name<Variants>[]) {
      const values = defaults[type];
      if (values) this.#variants.set(type, [...values]);
    }
  }

  connectedCallback(): void {
    if (this.#hasConnected) {
      if (this.#template) this.#attachStyles(this.#template);
      return;
    }

    this.#hasConnected = true;
    this.#readMarkupVariants();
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

  attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    if (previous === value) return;
    const binding = this.#textBindings.find(({ attribute }) => attribute === name);
    if (binding) this.#applyTextBinding(binding, value);
  }

  setVariant<Type extends Name<Variants>>(type: Type, values: readonly Variants[Type][]): void {
    if (!this.#hasConnected) this.#initialSelections.add(type);
    const current = this.#variants.get(type);
    if (current?.length === values.length && current.every((value, index) => value === values[index])) {
      return;
    }

    this.#variants.set(type, [...values]);
    if (this.#hasConnected) this.#applyVariant();
  }

  getVariant<Type extends Name<Variants>>(type: Type): Variants[Type][] {
    return [...(this.#variants.get(type) ?? [])] as Variants[Type][];
  }

  getChildInstance<Key extends Name<Children>>(figmaName: Key): Children[Key] | undefined {
    const index = String(this.#effectiveVariantIndex());
    const child = this.#instances.get(figmaName)?.find((instance) => {
      const active = instance.getAttribute("data-figma-active");
      return this.contains(instance) && (active === null || active.split(/\s+/).includes(index));
    });
    return child as Children[Key] | undefined;
  }

  protected get template(): HTMLTemplateElement | undefined {
    return undefined;
  }

  protected get styles(): string {
    return "";
  }

  protected get variantSelectors(): readonly (readonly string[])[] {
    return [];
  }

  protected getTextValue(attribute: string): string | undefined {
    const value = this.getAttribute(attribute);
    if (value !== null) return value;
    const binding = this.#textBindings.find((binding) => binding.attribute === attribute);
    return binding?.defaults[this.#effectiveVariantIndex()];
  }

  protected setTextValue(attribute: string, value: string | null | undefined): void {
    if (value === null || value === undefined) this.removeAttribute(attribute);
    else this.setAttribute(attribute, value);
  }

  protected selectVariant(): number {
    return 0;
  }

  protected matchVariant(
    options: readonly (Partial<{ [Key in keyof Variants]: Variants[Key] | readonly Variants[Key][] }> | undefined)[],
  ): number {
    return matchVariantIndex(options, this.#variants);
  }

  #effectiveVariantIndex(): number {
    if (this.isConnected) {
      const index = this.variantSelectors.findIndex((selectors) =>
        selectors.some((selector) => this.matches(`:is(${selector})`)),
      );
      if (index !== -1) return index;
    }
    return this.#variantIndex ?? this.selectVariant();
  }

  #applyVariant(): void {
    const index = this.selectVariant();
    if (index === this.#variantIndex) return;
    if (this.#variantIndex !== undefined) this.classList.remove(variantClass(this.#variantIndex));
    this.#variantIndex = index;
    this.classList.add(variantClass(index));
  }

  get #textBindings(): readonly FigmaticTextBinding[] {
    return (this.constructor as typeof FigmaticComponent).textBindings;
  }

  #applyTextBinding(binding: FigmaticTextBinding, value: string | null, scope: Node = this): void {
    for (const { id, target, value: defaultValue } of binding.targets) {
      const element = this.#textMarkers.get(id);
      if (!element || !scope.contains(element)) continue;
      const owner = element.closest(instanceMarker);
      if (owner && owner !== this && scope.contains(owner)) continue;

      const text = value ?? defaultValue;
      if (target === "text") {
        if (element.textContent !== text) element.textContent = text;
      } else if (element.localName === "input" && element.namespaceURI === "http://www.w3.org/1999/xhtml") {
        const input = element as HTMLInputElement;
        if (input[target] !== text) input[target] = text;
      }
    }
  }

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

  #readMarkupVariants(): void {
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
        this.#variants.set(type, values);
      }
    }
  }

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

  #mountTemplate(template: HTMLTemplateElement): void {
    const content = this.ownerDocument.importNode(template.content, true);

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
        if (id !== null && !element.closest(instanceMarker)) this.#textMarkers.set(id, element);
      }
      for (const binding of bindings) {
        const value = this.getAttribute(binding.attribute);
        if (value !== null) this.#applyTextBinding(binding, value, content);
      }
    }

    this.replaceChildren(content);
  }
}
