import type { FigmaticTextBinding } from "./types";
import { FigmaticComponent, FigmaticInputComponent, formatVariantAttributeValue, getComponentTag } from "./component";

test("keeps versioned tags in kebab case and distinguishes package versions", () => {
  expect(getComponentTag("FigmaticProductTile", "2.4.6")).toBe("figmatic-product-tile-v2-4-6");

  const versions = ["2.4.6-beta.1", "2.4.6-beta-1", "2.4.6-Beta.1", "2.4.6+build.1"];
  const tags = versions.map((version) => getComponentTag("preview-ui-product-tile", version));
  expect(tags.every((tag) => /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(tag))).toBe(true);
  expect(new Set(tags).size).toBe(versions.length);
});

function htmlTemplate(markup: string): HTMLTemplateElement {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template;
}

test("restores authored inline formatting when a text override is removed", () => {
  const template = htmlTemplate('<p data-figma-text="t0">Price <span class="bold">123</span></p>');
  class StyledTextComponent extends FigmaticComponent {
    static override readonly textBindings = [
      {
        attribute: "data-price",
        targets: [{ id: "t0", target: "text", value: "Price 123" }],
        defaults: { 0: "Price 123" },
      },
    ] as const;

    protected override get template() {
      return template;
    }
  }

  customElements.define("test-styled-text", StyledTextComponent);
  const component = document.createElement("test-styled-text");
  component.setAttribute("data-price", "Price 456");
  document.body.append(component);
  try {
    expect(component.textContent).toBe("Price 456");
    expect(component.querySelector(".bold")).toBeNull();
    component.removeAttribute("data-price");
    expect(component.textContent).toBe("Price 123");
    expect(component.querySelector(".bold")?.textContent).toBe("123");
  } finally {
    component.remove();
  }
});

test("applies authored instance paints without changing other instances of the shared template", () => {
  const template = htmlTemplate(
    '<div data-figma-layer="background"></div><div data-figma-layer="vector"><svg><path data-figma-fill d="M0 0H8V8Z"></path><path d="M0 0L8 8"></path></svg></div>',
  );
  class PaintComponent extends FigmaticComponent {
    protected override get template() {
      return template;
    }
  }

  customElements.define("test-instance-paint", PaintComponent);
  const painted = document.createElement("test-instance-paint");
  const original = document.createElement("test-instance-paint");
  painted.setAttribute(
    "data-figma-paints",
    JSON.stringify([
      { layer: "background", background: "rgba(0, 0, 0, 0.05)" },
      { layer: "vector", color: "red" },
    ]),
  );
  document.body.append(painted, original);
  try {
    expect(painted.querySelector<HTMLElement>('[data-figma-layer="background"]')?.style.backgroundColor).toBe(
      "rgba(0, 0, 0, 0.05)",
    );
    expect(painted.querySelector<SVGElement>("[data-figma-fill]")?.style.fill).toBe("red");
    expect(painted.querySelector<SVGElement>("path:not([data-figma-fill])")?.style.fill).toBe("");
    expect(original.querySelector<HTMLElement>('[data-figma-layer="background"]')?.style.background).toBe("");
    expect(original.querySelector<SVGElement>("[data-figma-fill]")?.style.fill).toBe("");
  } finally {
    painted.remove();
    original.remove();
  }
});

enum VariantType {
  State = "State",
  Size = "Size",
}

enum State {
  Default = "Default",
  Active = "Active",
  Checked = "Checked",
}

const stateOptions = [
  { [VariantType.State]: State.Default },
  { [VariantType.State]: State.Active },
  { [VariantType.State]: State.Checked },
];

enum Size {
  Small = "Small",
  Large = "Large",
}

enum ChildName {
  Leading = "Icon & Label",
  Nested = "Nested Icon",
  Removed = "Optional icon",
}

interface IconVariants {
  [VariantType.Size]: Size;
}

const iconTemplate = htmlTemplate('<span data-figma-instance="Nested Icon">Icon</span>');

class TestIcon extends FigmaticComponent<IconVariants> {
  constructor() {
    super({ [VariantType.Size]: [Size.Small] });
  }

  protected override get template(): HTMLTemplateElement {
    return iconTemplate;
  }

  protected override selectVariant(): number {
    return this.matchVariant([{ [VariantType.Size]: Size.Small }, { [VariantType.Size]: Size.Large }]);
  }
}

interface ButtonVariants {
  [VariantType.State]: State;
}

interface ButtonChildren {
  [ChildName.Leading]: TestIcon;
  [ChildName.Nested]: TestIcon;
  [ChildName.Removed]: TestIcon;
}

const buttonTemplate = htmlTemplate(`<section>
  <fg-test-icon data-figma-instance="Icon &amp; Label" data-figma-active="0 2" data-figma-variants='{"Size":["Large"]}'></fg-test-icon>
  <fg-test-icon data-figma-instance="Icon &amp; Label" data-figma-active="1"></fg-test-icon>
  <fg-test-icon data-figma-instance="Optional icon" data-figma-active="0 1"></fg-test-icon>
</section>`);

class TestButton extends FigmaticComponent<ButtonVariants, ButtonChildren> {
  constructor() {
    super({ [VariantType.State]: [State.Default] });
  }

  protected override get template(): HTMLTemplateElement {
    return buttonTemplate;
  }

  protected override selectVariant(): number {
    return this.matchVariant(stateOptions);
  }
}

class TestChoices extends FigmaticComponent<ButtonVariants & IconVariants> {
  protected override selectVariant(): number {
    return this.matchVariant([
      { [VariantType.State]: State.Default, [VariantType.Size]: Size.Small },
      { [VariantType.State]: State.Default, [VariantType.Size]: Size.Large },
      { [VariantType.State]: State.Active, [VariantType.Size]: Size.Small },
    ]);
  }
}

class TestCombinedChoices extends FigmaticComponent<ButtonVariants> {
  protected override selectVariant(): number {
    return this.matchVariant([
      undefined,
      { [VariantType.State]: State.Default },
      { [VariantType.State]: [State.Default, State.Active] },
      { [VariantType.State]: [State.Default, State.Checked] },
      { [VariantType.State]: State.Active },
    ]);
  }
}

const inputTemplate = htmlTemplate(`<section>
  <fg-test-nested-input data-figma-instance="Nested input"></fg-test-nested-input>
  <input data-figma-input data-figma-active="0" value="Default text">
  <input data-figma-input data-figma-active="1" value="Active text">
</section>`);

class TestInput extends FigmaticComponent<ButtonVariants> {
  constructor() {
    super({ [VariantType.State]: [State.Default] });
  }

  protected override get template(): HTMLTemplateElement {
    return inputTemplate;
  }

  protected override selectVariant(): number {
    return this.matchVariant(stateOptions);
  }
}

const nestedInputTemplate = htmlTemplate('<input data-figma-input data-figma-text="input0" value="Nested text">');

class TestNestedInput extends FigmaticComponent {
  protected override get template(): HTMLTemplateElement {
    return nestedInputTemplate;
  }
}

const reactiveTemplate = htmlTemplate(`<section>
  <span data-figma-text="t0">Default caption</span>
  <span data-figma-text="t1">Active caption</span>
  <input data-figma-input data-figma-text="input0" placeholder="Default hint" value="Default text">
  <input data-figma-input data-figma-text="input1" placeholder="Active hint" value="Active text">
  <fg-test-nested-input data-figma-instance="Child">
    <span data-figma-text="t0">Child fallback</span>
  </fg-test-nested-input>
</section>`);

class TestReactiveText extends FigmaticComponent<ButtonVariants> {
  static override readonly textBindings: readonly FigmaticTextBinding[] = [
    {
      attribute: "data-caption",
      targets: [
        { id: "t0", target: "text", value: "Default caption" },
        { id: "t1", target: "text", value: "Active caption" },
      ],
      defaults: { 0: "Default caption", 1: "Active caption" },
    },
    {
      attribute: "data-hint",
      targets: [
        { id: "input0", target: "placeholder", value: "Default hint" },
        { id: "input1", target: "placeholder", value: "Active hint" },
      ],
      defaults: { 0: "Default hint", 1: "Active hint" },
    },
    {
      attribute: "data-field-text",
      targets: [
        { id: "input0", target: "value", value: "Default text" },
        { id: "input1", target: "value", value: "Active text" },
      ],
      defaults: { 0: "Default text", 1: "Active text" },
    },
  ];

  constructor() {
    super({ [VariantType.State]: [State.Default] });
  }

  get caption(): string | undefined {
    return this.getTextValue("data-caption");
  }

  set caption(value: string | null | undefined) {
    this.setTextValue("data-caption", value);
  }

  get hint(): string | undefined {
    return this.getTextValue("data-hint");
  }

  set hint(value: string | null | undefined) {
    this.setTextValue("data-hint", value);
  }

  get fieldText(): string | undefined {
    return this.getTextValue("data-field-text");
  }

  set fieldText(value: string | null | undefined) {
    this.setTextValue("data-field-text", value);
  }

  protected override get template(): HTMLTemplateElement {
    return reactiveTemplate;
  }

  protected override selectVariant(): number {
    return this.matchVariant(stateOptions);
  }
}

const pseudoTemplate = htmlTemplate(`<section>
  <span data-figma-text="t0">Default caption</span>
  <span data-figma-text="t1">Active caption</span>
  <fg-test-icon data-figma-instance="Icon &amp; Label" data-figma-active="0 2"></fg-test-icon>
  <fg-test-icon data-figma-instance="Icon &amp; Label" data-figma-active="1"></fg-test-icon>
</section>`);

class TestPseudo extends TestReactiveText {
  protected override get template(): HTMLTemplateElement {
    return pseudoTemplate;
  }

  protected override get variantSelectors(): readonly (readonly string[])[] {
    return [[".fv0:not(:focus)"], [".fv0:focus"], []];
  }

  protected override selectVariant(): number {
    return this.matchVariant([
      { [VariantType.State]: State.Default },
      undefined,
      { [VariantType.State]: State.Active },
    ]);
  }
}

const recursiveTemplate = htmlTemplate(
  `<fg-test-recursive data-figma-instance="Recursive" data-figma-variants='{"State":["Active"]}'></fg-test-recursive>`,
);

class TestRecursive extends FigmaticComponent<ButtonVariants> {
  protected override get template(): HTMLTemplateElement {
    return recursiveTemplate;
  }

  protected override selectVariant(): number {
    return this.matchVariant(stateOptions);
  }
}

const styledTemplate = htmlTemplate("<article>Styled</article>");
const stylesheet = "fg-test-styled > article { color: red; }";

class TestStyled extends FigmaticComponent {
  protected override get template(): HTMLTemplateElement {
    return styledTemplate;
  }

  protected override get styles(): string {
    return stylesheet;
  }
}

customElements.define("fg-test-icon", TestIcon);
customElements.define("fg-test-button", TestButton);
customElements.define("fg-test-choices", TestChoices);
customElements.define("fg-test-combined-choices", TestCombinedChoices);
customElements.define("fg-test-input", TestInput);
customElements.define("fg-test-nested-input", TestNestedInput);
customElements.define("fg-test-reactive-text", TestReactiveText);
customElements.define("fg-test-pseudo", TestPseudo);
customElements.define("fg-test-recursive", TestRecursive);
customElements.define("fg-test-styled", TestStyled);

afterEach(() => document.body.replaceChildren());

test("mounts light DOM once and changes only the host class when selecting variants", () => {
  const component = new TestButton();
  component.classList.add("user-class");
  document.body.append(component);
  const section = component.querySelector("section");
  expect(component.shadowRoot).toBeNull();
  expect([...component.classList]).toEqual(["user-class", "fv0"]);

  const observer = new MutationObserver(jest.fn());
  observer.observe(component, { subtree: true, childList: true, attributes: true, characterData: true });
  const values = [State.Active, State.Checked];
  component.setVariant(VariantType.State, values);
  const changes = observer.takeRecords();
  observer.disconnect();
  expect(changes.length).toBeGreaterThan(0);
  for (const change of changes) {
    expect(change.target).toBe(component);
    expect(change.attributeName).toBe("class");
  }
  expect(component.querySelector("section")).toBe(section);
  expect([...component.classList]).toEqual(["user-class", "fv1"]);

  values.length = 0;
  const selection = component.getVariant(VariantType.State);
  expect(selection).toEqual([State.Active, State.Checked]);
  selection.length = 0;
  expect(component.getVariant(VariantType.State)).toEqual([State.Active, State.Checked]);
});

test("looks up a typed first-level instance and passes through its selected variants", () => {
  const component = new TestButton();
  document.body.append(component);

  const icon: TestIcon | undefined = component.getChildInstance(ChildName.Leading);
  expect(icon).toBeInstanceOf(TestIcon);
  expect(icon?.getVariant(VariantType.Size)).toEqual([Size.Large]);
  expect(icon?.classList.contains("fv1")).toBe(true);
  expect(component.getChildInstance(ChildName.Nested)).toBeUndefined();

  const optional = component.getChildInstance(ChildName.Removed);
  expect(optional).toBeInstanceOf(TestIcon);
  component.setVariant(VariantType.State, [State.Active]);
  const otherIcon = component.getChildInstance(ChildName.Leading);
  expect(otherIcon).toBeInstanceOf(TestIcon);
  expect(otherIcon).not.toBe(icon);
  expect(otherIcon?.getVariant(VariantType.Size)).toEqual([Size.Small]);

  component.setVariant(VariantType.State, [State.Checked]);
  expect(component.getChildInstance(ChildName.Removed)).toBeUndefined();
  expect(component.getChildInstance(ChildName.Leading)).toBe(icon);
  expect(component.contains(optional ?? null)).toBe(true);
  expect(component.contains(otherIcon ?? null)).toBe(true);
});

test("uses an explicit pre-connection selection ahead of markup defaults", () => {
  const icon = new TestIcon();
  icon.setAttribute("data-figma-variants", '{"Size":["Large"]}');
  icon.setVariant(VariantType.Size, [Size.Small]);
  document.body.append(icon);
  expect(icon.getVariant(VariantType.Size)).toEqual([Size.Small]);
  expect(icon.classList.contains("fv0")).toBe(true);
});

test("preserves instances through reconnects and selects variants while detached", () => {
  const component = new TestButton();
  document.body.append(component);
  const icon = component.getChildInstance(ChildName.Leading);

  component.setVariant(VariantType.State, [State.Default]);
  expect(component.getChildInstance(ChildName.Leading)).toBe(icon);
  component.remove();
  component.setVariant(VariantType.State, [State.Checked]);
  document.body.append(component);
  expect(component.getChildInstance(ChildName.Leading)).toBe(icon);
  expect(component.classList.contains("fv2")).toBe(true);
});

test("retains defaults when generated variant metadata is malformed", () => {
  const icon = new TestIcon();
  icon.setAttribute("data-figma-variants", '{"Size":[9]}');
  document.body.append(icon);
  expect(icon.getVariant(VariantType.Size)).toEqual([Size.Small]);
});

test("selects the best matching variant and resolves ties in option order", () => {
  const component = new TestChoices();
  document.body.append(component);
  expect(component.className).toBe("fv0");

  component.setVariant(VariantType.State, [State.Active, State.Default]);
  component.setVariant(VariantType.Size, [Size.Large, Size.Small]);
  expect(component.className).toBe("fv1");

  component.setVariant(VariantType.Size, []);
  expect(component.className).toBe("fv2");

  component.setVariant(VariantType.State, [State.Checked]);
  expect(component.className).toBe("fv0");
});

test("requires every combined value and prefers more specific matches before request order", () => {
  const component = new TestCombinedChoices();
  document.body.append(component);
  expect(component.className).toBe("fv1");

  component.setVariant(VariantType.State, [State.Active]);
  expect(component.className).toBe("fv4");
  component.setVariant(VariantType.State, [State.Active, State.Default, State.Checked]);
  expect(component.className).toBe("fv2");
  component.setVariant(VariantType.State, [State.Checked, State.Default, State.Active]);
  expect(component.className).toBe("fv3");

  component.setVariant(VariantType.State, [State.Checked]);
  expect(component.className).toBe("fv1");
  component.setVariant(VariantType.State, []);
  expect(component.className).toBe("fv1");
});

test("uses selected text and the active CSS row for child lookups without remounting", () => {
  const component = new TestPseudo();
  component.tabIndex = 0;
  document.body.append(component);
  const [resting, focused] = component.querySelectorAll("fg-test-icon");
  expect(component.caption).toBe("Default caption");
  expect(component.getChildInstance(ChildName.Leading)).toBe(resting);

  component.focus();
  expect(component.className).toBe("fv0");
  expect(component.caption).toBe("Default caption");
  expect(component.querySelector('[data-figma-text="t1"]')?.textContent).toBe("Default caption");
  expect(component.getChildInstance(ChildName.Leading)).toBe(focused);

  component.caption = "Override";
  expect(component.caption).toBe("Override");
  component.caption = null;
  expect(component.caption).toBe("Default caption");
  component.setVariant(VariantType.State, [State.Active]);
  expect(component.className).toBe("fv2");
  expect(component.getChildInstance(ChildName.Leading)).toBe(resting);
  expect(component.caption).toBeUndefined();

  component.setVariant(VariantType.State, [State.Default]);
  expect(component.getChildInstance(ChildName.Leading)).toBe(focused);
  component.blur();
  expect(component.caption).toBe("Default caption");
  expect(component.getChildInstance(ChildName.Leading)).toBe(resting);
  expect(Array.from(component.querySelectorAll("fg-test-icon"))).toEqual([resting, focused]);
});

test("syncs owned native input copies only when edited, even across a variant without an input", () => {
  const component = new TestInput();
  document.body.append(component);
  const [defaultInput, activeInput] = component.querySelectorAll<HTMLInputElement>("section > input");
  const nestedInput = component.querySelector<HTMLInputElement>("fg-test-nested-input input")!;

  expect(defaultInput.value).toBe("Default text");
  nestedInput.value = "Edited child";
  nestedInput.dispatchEvent(new Event("input", { bubbles: true }));
  component.setVariant(VariantType.State, [State.Active]);
  expect(activeInput.value).toBe("Active text");

  activeInput.value = "Typed text";
  activeInput.dispatchEvent(new Event("input", { bubbles: true }));
  component.setVariant(VariantType.State, [State.Checked]);
  expect(component.classList.contains("fv2")).toBe(true);
  component.setVariant(VariantType.State, [State.Default]);
  expect(defaultInput.value).toBe("Typed text");
  expect(nestedInput.value).toBe("Edited child");

  defaultInput.value = "";
  defaultInput.dispatchEvent(new Event("input", { bubbles: true }));
  component.setVariant(VariantType.State, [State.Active]);
  expect(activeInput.value).toBe("");
  expect(Array.from(component.querySelectorAll("section > input"))).toEqual([defaultInput, activeInput]);
});

test("stops a recursive static subtree that repeats an ancestor component and variant", () => {
  const component = new TestRecursive();
  document.body.append(component);
  const nested = component.querySelectorAll<TestRecursive>("fg-test-recursive");

  expect(component.className).toBe("fv0");
  expect(nested).toHaveLength(2);
  expect(nested[0].className).toBe("fv1");
  expect(nested[1].className).toBe("fv1");
  expect(nested[1].childNodes).toHaveLength(0);
});

test("shares one stylesheet per template and document without replacing adopted content", () => {
  const first = new TestStyled();
  const second = new TestStyled();
  const styleElements = (owner: Document) =>
    Array.from(owner.head.querySelectorAll("style")).filter((style) => style.textContent === stylesheet);
  expect(styleElements(document)).toHaveLength(0);

  document.body.append(first, second);
  const article = first.firstElementChild;
  expect(article).not.toBe(second.firstElementChild);
  expect(styleElements(document)).toHaveLength(1);
  expect(first.querySelector("style")).toBeNull();
  expect(styledTemplate.content.firstElementChild?.textContent).toBe("Styled");

  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const secondDocument = iframe.contentDocument!;
  secondDocument.body.append(first, second);

  expect(first.firstElementChild).toBe(article);
  expect(first.ownerDocument).toBe(secondDocument);
  expect(styleElements(secondDocument)).toHaveLength(1);
  expect(styleElements(document)).toHaveLength(1);
});

test("reflects caption properties and attributes across mounted variants and restores their individual defaults", () => {
  const component = new TestReactiveText();
  expect(component.caption).toBe("Default caption");
  component.setVariant(VariantType.State, [State.Active]);
  expect(component.caption).toBe("Active caption");

  const caption = "<em>Literal caption</em> & text";
  component.caption = caption;
  expect(component.getAttribute("data-caption")).toBe(caption);
  document.body.append(component);
  const [first, second] = component.querySelectorAll("section > span");
  expect(first.textContent).toBe(caption);
  expect(second.textContent).toBe(caption);
  expect(component.querySelector("em")).toBeNull();

  component.setAttribute("data-caption", "");
  expect(component.caption).toBe("");
  expect(first.textContent).toBe("");
  expect(second.textContent).toBe("");
  component.setVariant(VariantType.State, [State.Default]);
  expect(component.caption).toBe("");

  component.remove();
  component.caption = null;
  expect(component.hasAttribute("data-caption")).toBe(false);
  expect(component.caption).toBe("Default caption");
  expect(first.textContent).toBe("Default caption");
  expect(second.textContent).toBe("Active caption");
  component.setVariant(VariantType.State, [State.Active]);
  document.body.append(component);
  expect(component.caption).toBe("Active caption");
  expect(component.querySelector("section > span")).toBe(first);
  component.setVariant(VariantType.State, [State.Checked]);
  expect(component.caption).toBeUndefined();
});

test("updates and restores native input properties without changing nested inputs or manual edit syncing", () => {
  const component = new TestReactiveText();
  component.setAttribute("data-hint", "Initial prompt");
  document.body.append(component);
  const [first, second] = component.querySelectorAll<HTMLInputElement>("section > input");
  const nested = component.querySelector<HTMLInputElement>("fg-test-nested-input input")!;
  expect(first.placeholder).toBe("Initial prompt");
  expect(second.placeholder).toBe("Initial prompt");

  component.hint = 'A "quoted" hint';
  component.fieldText = "<b>Literal value</b>";
  expect(component.getAttribute("data-hint")).toBe('A "quoted" hint');
  expect(first.placeholder).toBe('A "quoted" hint');
  expect(second.placeholder).toBe('A "quoted" hint');
  expect(first.value).toBe("<b>Literal value</b>");
  expect(second.value).toBe("<b>Literal value</b>");
  expect(nested.placeholder).toBe("");
  expect(nested.value).toBe("Nested text");

  component.hint = undefined;
  component.fieldText = null;
  expect(first.placeholder).toBe("Default hint");
  expect(second.placeholder).toBe("Active hint");
  expect(first.value).toBe("Default text");
  expect(second.value).toBe("Active text");
  expect(component.hint).toBe("Default hint");
  expect(component.fieldText).toBe("Default text");

  first.value = "Manual edit";
  first.dispatchEvent(new Event("input", { bubbles: true }));
  component.setVariant(VariantType.State, [State.Active]);
  expect(second.value).toBe("Manual edit");
  expect(nested.value).toBe("Nested text");
});

test("applies observed markup attributes when upgrading an existing element", () => {
  const pending = document.createElement("fg-test-late-reactive-text");
  pending.setAttribute("data-caption", "Before definition");
  document.body.append(pending);
  customElements.define("fg-test-late-reactive-text", class extends TestReactiveText {});

  expect(pending).toBeInstanceOf(TestReactiveText);
  expect((pending as TestReactiveText).caption).toBe("Before definition");
  expect(Array.from(pending.querySelectorAll("section > span"), (span) => span.textContent)).toEqual([
    "Before definition",
    "Before definition",
  ]);
});

test("reacts to split variant attributes without reflecting programmatic selections", () => {
  const values = ["Checked, ready", "Shared\\Draft"] as const;
  const template = htmlTemplate("<span>Mounted once</span>");
  class AttributeVariants extends FigmaticComponent<{ Status: "Default" | (typeof values)[number]; Size: Size }> {
    protected static override readonly variantAttributes = {
      "data-variant-status": "Status",
      "data-variant-size": "Size",
    };

    constructor() {
      super({ Status: ["Default"], Size: [Size.Small] });
    }

    protected override get template() {
      return template;
    }

    protected override selectVariant(): number {
      return this.matchVariant([
        { Status: "Default", Size: Size.Small },
        { Status: values, Size: Size.Small },
        { Status: values[0], Size: Size.Small },
        { Status: "Default", Size: Size.Large },
        { Status: values, Size: Size.Large },
        { Status: values[0], Size: Size.Large },
      ]);
    }
  }

  customElements.define("test-split-variants", AttributeVariants);
  const component = new AttributeVariants();
  const encoded = values.map(formatVariantAttributeValue).join(", ");
  component.setAttribute("data-variant-status", encoded);
  component.setAttribute("data-variant-size", " Large ");
  component.setVariant("Size", [Size.Small]);
  document.body.append(component);
  const content = component.firstElementChild;

  expect(component.getVariant("Status")).toEqual(values);
  expect(component.classList.contains("fv1")).toBe(true);
  expect(component.getVariant("Size")).toEqual([Size.Small]);
  component.setAttribute("data-variant-size", "Large");
  expect(component.getVariant("Size")).toEqual([Size.Large]);

  component.setVariant("Status", [values[0]]);
  expect(component.classList.contains("fv5")).toBe(true);
  expect(component.getAttribute("data-variant-status")).toBe(encoded);
  component.setAttribute("data-variant-status", encoded);
  expect(component.classList.contains("fv4")).toBe(true);

  component.removeAttribute("data-variant-status");
  expect(component.getVariant("Status")).toEqual(["Default"]);
  expect(component.getVariant("Size")).toEqual([Size.Large]);
  expect(component.classList.contains("fv3")).toBe(true);

  component.remove();
  component.removeAttribute("data-variant-size");
  document.body.append(component);
  expect(component.classList.contains("fv0")).toBe(true);
  expect(component.firstElementChild).toBe(content);
});

test("changes one instance's paints and restores authored inline or class styles on removal", () => {
  const template = htmlTemplate(`<div data-figma-layer="background" style="background-color: blue; padding: 1rem"></div>
<span data-figma-layer="text" style="color: green">Original label</span>
<div data-figma-layer="vector"><svg><path data-figma-fill d="M0 0H8V8Z"></path><path d="M0 0L8 8"></path></svg></div>
<test-inner-layer data-figma-instance="Inner"><span data-figma-layer="text" style="color: purple"></span></test-inner-layer>`);
  class AttributePaints extends FigmaticComponent {
    protected static override readonly paintAttributes = {
      "data-paint-background": { layer: "background", property: "background" },
      "data-paint-text": { layer: "text", property: "color" },
      "data-paint-vector": { layer: "vector", property: "color" },
    } as const;

    protected override get template() {
      return template;
    }
  }

  customElements.define("test-split-paints", AttributePaints);
  const painted = new AttributePaints();
  const sibling = new AttributePaints();
  painted.setAttribute("data-paint-background", "red");
  document.body.append(painted, sibling);

  const background = painted.querySelector<HTMLElement>('[data-figma-layer="background"]');
  const label = painted.querySelector<HTMLElement>(':scope > [data-figma-layer="text"]');
  const vector = painted.querySelector<SVGElement>("[data-figma-fill]");
  expect(background?.style.backgroundColor).toBe("red");
  painted.setAttribute("data-paint-background", "yellow");
  painted.setAttribute("data-paint-text", "red");
  painted.setAttribute("data-paint-vector", "red");
  expect(background?.style.backgroundColor).toBe("yellow");
  expect(label?.style.color).toBe("red");
  expect(vector?.style.fill).toBe("red");
  expect(painted.querySelector<SVGElement>("path:not([data-figma-fill])")?.style.fill).toBe("");
  expect(painted.querySelector<HTMLElement>("test-inner-layer > span")?.style.color).toBe("purple");
  expect(sibling.querySelector<HTMLElement>('[data-figma-layer="background"]')?.style.backgroundColor).toBe("blue");

  painted.removeAttribute("data-paint-background");
  painted.removeAttribute("data-paint-text");
  painted.removeAttribute("data-paint-vector");
  expect(background?.style.backgroundColor).toBe("blue");
  expect(background?.style.padding).toBe("1rem");
  expect(label?.style.color).toBe("green");
  expect(vector?.style.fill).toBe("");
});

test("keeps paint overrides on their authored source when a shared layer changes variants", () => {
  const template = htmlTemplate(/* language=HTML */ `
    <div data-figma-layer-slot="l0" style="background-color: blue"></div>
    <svg><path data-figma-layer-slot="l1" stroke="black"></path></svg>
  `);
  class VariantPaints extends FigmaticComponent<{ Size: "Small" | "Large" }> {
    protected static override readonly instanceAttributes = {
      0: { l0: { "data-figma-layer": "small" }, l1: { d: "M0 0H8", "data-figma-layer": "short" } },
      1: { l0: { "data-figma-layer": "large" }, l1: { d: "M0 0H16", "data-figma-layer": "long" } },
    };

    protected static override readonly paintAttributes = {
      "data-paint-small": { layer: "small", property: "background" },
      "data-paint-large": { layer: "large", property: "background" },
      "data-paint-short": { layer: "short", property: "stroke" },
    } as const;

    protected override get template(): HTMLTemplateElement {
      return template;
    }

    protected override selectVariant(): number {
      return this.getVariant("Size").includes("Large") ? 1 : 0;
    }
  }

  customElements.define("test-shared-variant-paints", VariantPaints);
  const component = new VariantPaints();
  component.setAttribute("data-paint-small", "red");
  component.setAttribute("data-paint-large", "green");
  component.setAttribute("data-paint-short", "purple");
  document.body.append(component);

  const box = component.querySelector("div");
  const path = component.querySelector("path");
  expect(box?.style.backgroundColor).toBe("red");
  expect(path?.style.stroke).toBe("purple");

  component.setVariant("Size", ["Large"]);
  expect(component.querySelector("div")).toBe(box);
  expect(component.querySelector("path")).toBe(path);
  expect(box?.style.backgroundColor).toBe("green");
  expect(path?.getAttribute("d")).toBe("M0 0H16");
  expect(path?.getAttribute("stroke")).toBe("black");
  expect(path?.style.stroke).toBe("");

  component.setAttribute("data-paint-small", "orange");
  component.removeAttribute("data-paint-large");
  expect(box?.style.backgroundColor).toBe("blue");
  component.setVariant("Size", ["Small"]);
  expect(box?.style.backgroundColor).toBe("orange");
  expect(path?.getAttribute("d")).toBe("M0 0H8");
  expect(path?.style.stroke).toBe("purple");
});

test("reacts to SVG fill and stroke attributes while retaining presentation fallbacks and child ownership", () => {
  const template = htmlTemplate(`
    <svg data-figma-export-svg>
      <path data-figma-layer="svg:logo" fill="var(--icon-fill, #123456)" stroke="var(--icon-stroke, #654321)"
        style="stroke: purple !important" d="M0 0L8 8"></path>
      <path fill="blue" d="M0 8L8 0"></path>
    </svg>
    <test-shape-child data-figma-instance="Inner">
      <svg><path data-figma-layer="svg:logo" fill="orange" d="M0 0L8 8"></path></svg>
    </test-shape-child>`);
  class SvgPaintComponent extends FigmaticComponent {
    protected static override readonly paintAttributes = {
      "data-logo-fill": { layer: "svg:logo", property: "fill" },
      "data-logo-stroke": { layer: "svg:logo", property: "stroke" },
    } as const;

    protected override get template() {
      return template;
    }
  }

  customElements.define("test-svg-paint", SvgPaintComponent);
  const component = document.createElement("test-svg-paint");
  const sibling = document.createElement("test-svg-paint");
  component.setAttribute("data-logo-fill", "var(--user-fill, red)");
  component.setAttribute("data-logo-stroke", "yellow");
  document.body.append(component, sibling);
  try {
    const path = component.querySelector<SVGElement>("svg[data-figma-export-svg] path[data-figma-layer]")!;
    expect(path.style.fill).toBe("var(--user-fill, red)");
    expect(path.style.stroke).toBe("yellow");
    expect(path.getAttribute("fill")).toBe("var(--icon-fill, #123456)");
    expect(path.getAttribute("stroke")).toBe("var(--icon-stroke, #654321)");

    component.setAttribute("data-logo-fill", "green");
    component.setAttribute("data-logo-stroke", "var(--user-stroke, blue)");
    expect(path.style.fill).toBe("green");
    expect(path.style.stroke).toBe("var(--user-stroke, blue)");
    expect(component.querySelector<SVGElement>("test-shape-child path")?.style.fill).toBe("");
    expect(component.querySelector("test-shape-child path")?.getAttribute("fill")).toBe("orange");
    expect(sibling.querySelector<SVGElement>("path[data-figma-layer]")?.style.stroke).toBe("purple");
    expect(component.querySelector("path:not([data-figma-layer])")?.getAttribute("fill")).toBe("blue");

    component.removeAttribute("data-logo-fill");
    component.removeAttribute("data-logo-stroke");
    expect(path.style.fill).toBe("");
    expect(path.style.stroke).toBe("purple");
    expect(path.style.getPropertyPriority("stroke")).toBe("important");
    expect(path.getAttribute("fill")).toBe("var(--icon-fill, #123456)");
    expect(path.getAttribute("stroke")).toBe("var(--icon-stroke, #654321)");
  } finally {
    component.remove();
    sibling.remove();
  }
});

test("scopes local SVG IDs separately for repeated markup and component clones", () => {
  const svg = `
    <svg data-figma-export-svg id="logo">
      <defs>
        <linearGradient id="tone"></linearGradient>
        <clipPath id="crop"><use href="#shape"></use></clipPath>
      </defs>
      <path id="shape" fill="url(#tone) #123456" clip-path='url( "#crop" )' style="stroke: url(#tone)" d="M0 0L8 8"></path>
      <use href="#shape" xlink:href="#shape"></use>
      <use href="sprite.svg#shape" fill="url(sprite.svg#tone)" stroke="url(#missing)"></use>
    </svg>`;
  const template = htmlTemplate(`${svg}${svg}<svg id="plain"><path id="plain-shape" fill="url(#tone)"></path></svg>`);
  class ScopedSvgComponent extends FigmaticComponent {
    protected override get template() {
      return template;
    }
  }

  customElements.define("test-scoped-svg", ScopedSvgComponent);
  const first = document.createElement("test-scoped-svg");
  const second = document.createElement("test-scoped-svg");
  document.body.append(first, second);
  try {
    const exports = [
      ...first.querySelectorAll<SVGSVGElement>("svg[data-figma-export-svg]"),
      ...second.querySelectorAll<SVGSVGElement>("svg[data-figma-export-svg]"),
    ];
    expect(exports).toHaveLength(4);
    expect(new Set(exports.map(({ id }) => id)).size).toBe(4);
    for (const root of exports) {
      expect(root.id).toMatch(/^test-scoped-svg-svg-\d+-logo$/);
      const gradient = root.querySelector("linearGradient")!;
      const clip = root.querySelector("clipPath")!;
      const shape = root.querySelector("path")!;
      const [local, external] = Array.from(root.children).filter(({ localName }) => localName === "use");
      expect(shape.getAttribute("fill")).toBe(`url(#${gradient.id}) #123456`);
      expect(shape.getAttribute("clip-path")).toBe(`url( "#${clip.id}" )`);
      expect(shape.getAttribute("style")).toBe("stroke: url(#tone)");
      expect(local.getAttribute("href")).toBe(`#${shape.id}`);
      expect(local.getAttributeNS("http://www.w3.org/1999/xlink", "href")).toBe(`#${shape.id}`);
      expect(clip.querySelector("use")?.getAttribute("href")).toBe(`#${shape.id}`);
      expect(external.getAttribute("href")).toBe("sprite.svg#shape");
      expect(external.getAttribute("fill")).toBe("url(sprite.svg#tone)");
      expect(external.getAttribute("stroke")).toBe("url(#missing)");
    }
    expect(first.querySelector("#plain-shape")?.getAttribute("fill")).toBe("url(#tone)");
    expect(template.content.querySelector("svg[data-figma-export-svg]")?.id).toBe("logo");
    expect(template.content.querySelector('[id="tone"]')?.id).toBe("tone");
  } finally {
    first.remove();
    second.remove();
  }
});

const editableFieldTemplate = htmlTemplate(/* language=HTML */ `
  <span data-figma-input-label data-figma-active="0">Search</span>
  <span data-figma-input-label data-figma-active="1">Filter</span>
  <span data-figma-input-field data-figma-active="0">
    <span data-figma-input data-figma-text="search-value" role="textbox" aria-label="Search">
      <span class="authored-search">Find</span>
    </span>
    <span data-figma-placeholder data-figma-text="search-hint" aria-hidden="true">Keyword</span>
  </span>
  <span data-figma-input-field data-figma-active="1">
    <span data-figma-input data-figma-text="filter-value" role="textbox" aria-label="Filter">
      <span class="authored-filter">Find all</span>
    </span>
    <span data-figma-placeholder data-figma-text="filter-hint" aria-hidden="true">Filter by name</span>
  </span>
`);

class TestEditableField extends FigmaticInputComponent<{ State: "Default" | "Filter" }> {
  static override readonly textBindings = [
    {
      attribute: "data-notes",
      targets: [
        { id: "search-value", target: "value", value: "Find" },
        { id: "filter-value", target: "value", value: "Find all" },
      ],
      defaults: { 0: "Find", 1: "Find all" },
    },
    {
      attribute: "data-hint",
      targets: [
        { id: "search-hint", target: "placeholder", value: "Keyword" },
        { id: "filter-hint", target: "placeholder", value: "Filter by name" },
      ],
      defaults: { 0: "Keyword", 1: "Filter by name" },
    },
  ] as const;

  constructor() {
    super({ State: ["Default"] });
  }

  protected override get template(): HTMLTemplateElement {
    return editableFieldTemplate;
  }

  protected override selectVariant(): number {
    return this.getVariant("State").includes("Filter") ? 1 : 0;
  }
}

customElements.define("test-editable-field", TestEditableField);

test("exposes authored contenteditable text, names, and hint styling", () => {
  const component = new TestEditableField();
  document.body.append(component);
  try {
    const [editor, alternate] = component.querySelectorAll<HTMLElement>("[data-figma-input]");
    const [hint, alternateHint] = component.querySelectorAll<HTMLElement>("[data-figma-placeholder]");
    expect(component.querySelector("input")).toBeNull();
    expect(component.value).toBe("Find");
    expect(editor.getAttribute("contenteditable")).toBe("plaintext-only");
    expect(editor.querySelector(".authored-search")?.textContent).toBe("Find");
    expect(component.placeholder).toBe("Keyword");
    expect(editor.getAttribute("aria-placeholder")).toBe("Keyword");
    expect(document.getElementById(editor.getAttribute("aria-labelledby")!)?.textContent).toBe("Search");
    expect(hint.style.getPropertyValue("--figmatic-placeholder-visibility")).toBe("hidden");

    component.setAttribute("data-hint", "Search terms");
    component.setVariant("State", ["Filter"]);
    expect(component.value).toBe("Find all");
    expect(component.placeholder).toBe("Search terms");
    expect(alternateHint.textContent).toBe("Search terms");
    expect(document.getElementById(alternate.getAttribute("aria-labelledby")!)?.textContent).toBe("Filter");

    component.setAttribute("aria-label", "Find orders");
    expect(alternate.getAttribute("aria-label")).toBe("Find orders");
    expect(alternate.hasAttribute("aria-labelledby")).toBe(false);

    component.value = "";
    expect(alternate.hasAttribute("data-figma-input-empty")).toBe(true);
    expect(alternateHint.style.getPropertyValue("--figmatic-placeholder-visibility")).toBe("");
    component.formResetCallback();
    expect(alternate.querySelector(".authored-filter")?.textContent).toBe("Find all");
  } finally {
    component.remove();
  }
});

test("supports input editing, range selection, change events, and form semantics", () => {
  const form = document.createElement("form");
  const component = new TestEditableField();
  component.name = "search";
  form.append(component);
  document.body.append(form);
  try {
    const [first, second] = component.querySelectorAll<HTMLElement>("[data-figma-input]");
    const input = jest.fn();
    const change = jest.fn();
    component.addEventListener("input", input);
    component.addEventListener("change", change);

    component.focus();
    expect(document.activeElement).toBe(first);
    component.select();
    expect(component.selectionStart).toBe(0);
    expect(component.selectionEnd).toBe(4);
    component.setRangeText("Look", 0, 4, "end");
    expect(component.value).toBe("Look");
    expect(component.selectionStart).toBe(4);
    component.blur();
    expect(change).not.toHaveBeenCalled();

    component.focus();
    first.textContent = "User\nentry";
    first.dispatchEvent(new Event("input", { bubbles: true }));
    expect(input).toHaveBeenCalledTimes(1);
    expect(component.value).toBe("Userentry");
    expect(second.textContent).toBe("Userentry");
    component.setSelectionRange(2, 5);
    component.setVariant("State", ["Filter"]);
    expect(document.activeElement).toBe(second);
    expect(component.selectionStart).toBe(2);
    expect(component.selectionEnd).toBe(5);
    expect(change).not.toHaveBeenCalled();
    component.setVariant("State", ["Default"]);
    expect(document.activeElement).toBe(first);
    component.blur();
    expect(change).toHaveBeenCalledTimes(1);

    component.focus();
    component.select();
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: { getData: () => "First\nsecond" } });
    expect(first.dispatchEvent(paste)).toBe(false);
    expect(component.value).toBe("Firstsecond");
    expect(input).toHaveBeenCalledTimes(2);

    component.formResetCallback();
    expect(component.form).toBe(form);
    expect(component.name).toBe("search");
    expect(component.value).toBe("Find");
    component.value = "";
    component.required = true;
    expect(component.checkValidity()).toBe(false);
    expect(first.getAttribute("aria-required")).toBe("true");
    component.readOnly = true;
    expect(component.checkValidity()).toBe(true);
    expect(first.getAttribute("contenteditable")).toBe("false");
    expect(first.getAttribute("aria-readonly")).toBe("true");
    component.disabled = true;
    expect(first.tabIndex).toBe(-1);
    expect(first.getAttribute("aria-disabled")).toBe("true");
    component.focus();
    expect(document.activeElement).not.toBe(first);
  } finally {
    form.remove();
  }
});

test("keeps a shared editor and its selection while switching authored text, hints, and accessibility", async () => {
  const template = htmlTemplate(/* language=HTML */ `
    <div data-figma-input-field>
      <span data-figma-input data-figma-text="t0" data-figma-layer-slot="i0" role="textbox"
        aria-label="Search"><span class="search-text">Find</span></span>
      <template data-figma-input-content="t0" data-figma-active="0"><span class="search-text">Find</span></template>
      <template data-figma-input-content="t0" data-figma-active="1"><span class="filter-text">Find all</span></template>
      <span data-figma-placeholder data-figma-text="t1" aria-hidden="true">Keyword</span>
      <template data-figma-input-content="t1" data-figma-active="0">Keyword</template>
      <template data-figma-input-content="t1" data-figma-active="1"><span class="filter-hint">Category</span></template>
    </div>
  `);
  class StableEditableField extends FigmaticInputComponent<{ State: "Default" | "Filter" }> {
    static override readonly textBindings = [
      {
        attribute: "data-notes",
        targets: [{ id: "t0", target: "value", value: "Find" }],
        defaults: { 0: "Find", 1: "Find all" },
      },
      {
        attribute: "data-hint",
        targets: [{ id: "t1", target: "placeholder", value: "Keyword" }],
        defaults: { 0: "Keyword", 1: "Category" },
      },
    ] as const;

    protected static override readonly instanceAttributes = {
      0: { i0: { "data-figma-input-name": "Search" } },
      1: { i0: { "data-figma-input-name": "Filter" } },
    };

    protected override get template(): HTMLTemplateElement {
      return template;
    }

    protected static override readonly hasInteractiveVariants = true;

    protected override get variantOptions() {
      return [{ State: "Default" }, { State: "Filter" }];
    }

    protected override get styles(): string {
      return /* language=CSS */ `
        test-stable-editable-field.v0[aria-invalid="true"] { --figmatic-active-variant: 1; }
      `;
    }
  }

  customElements.define("test-stable-editable-field", StableEditableField);
  const component = new StableEditableField();
  document.body.append(component);
  try {
    const editor = component.querySelector<HTMLElement>("[data-figma-input]")!;
    expect(component.value).toBe("Find");
    expect(editor.querySelector(".search-text")).not.toBeNull();

    component.focus();
    component.setSelectionRange(1, 3);
    component.setVariant("State", ["Filter"]);
    expect(component.classList.contains("v1")).toBe(true);
    expect(component.querySelector("[data-figma-input]")).toBe(editor);
    expect(document.activeElement).toBe(editor);
    expect(component.value).toBe("Find all");
    expect(editor.querySelector(".filter-text")?.textContent).toBe("Find all");
    expect(component.querySelector(".filter-hint")?.textContent).toBe("Category");
    expect(editor.getAttribute("aria-label")).toBe("Filter");
    expect(component.selectionStart).toBe(1);
    expect(component.selectionEnd).toBe(3);

    await Promise.resolve();
    editor.textContent = "Preserved draft";
    // A native event can reach a microtask checkpoint between its capture and target listeners.
    component.dispatchEvent(new Event("input"));
    await Promise.resolve();
    expect(editor.textContent).toBe("Preserved draft");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    component.setSelectionRange(3, 5);
    component.setAttribute("aria-label", "Find orders");
    component.setVariant("State", ["Default"]);
    expect(component.value).toBe("Preserved draft");
    expect(editor.getAttribute("aria-label")).toBe("Find orders");
    expect(component.selectionStart).toBe(3);
    expect(component.selectionEnd).toBe(5);

    component.removeAttribute("aria-label");
    component.setAttribute("aria-invalid", "true");
    expect(component.classList.contains("v0")).toBe(true);
    expect(component.classList.contains("variant-state-default")).toBe(true);
    expect(component.getVariant("State")).toEqual(["Default"]);
    expect(editor.getAttribute("aria-label")).toBe("Search");
    expect(editor.getAttribute("aria-placeholder")).toBe("Keyword");
    expect(component.value).toBe("Preserved draft");
    component.formResetCallback();
    expect(editor.querySelector(".search-text")?.textContent).toBe("Find");
  } finally {
    component.remove();
  }
});

test("renders application-supplied textbox values, hints, and accessible names from empty text slots", () => {
  const template = htmlTemplate(/* language=HTML */ `
    <span data-figma-input-label data-figma-text="t0"></span>
    <div>
      <span data-figma-input data-figma-text="t1" role="textbox"></span>
      <span data-figma-placeholder data-figma-text="t2" aria-hidden="true"></span>
    </div>
  `);
  class LocalisedField extends FigmaticInputComponent {
    static override readonly textBindings = [
      { attribute: "data-caption", targets: [{ id: "t0", target: "text" }] },
      { attribute: "data-city", targets: [{ id: "t1", target: "value" }] },
      { attribute: "data-hint", targets: [{ id: "t2", target: "placeholder" }] },
    ] as const;

    protected override get template(): HTMLTemplateElement {
      return template;
    }

    protected override get styles(): string {
      return /* language=CSS */ "test-localised-field:hover [data-figma-input] { color: blue; }";
    }
  }

  customElements.define("test-localised-field", LocalisedField);
  const component = new LocalisedField();
  const hostEvents = jest.spyOn(component, "addEventListener");
  const readStyle = jest.spyOn(window, "getComputedStyle");
  document.body.append(component);
  try {
    const label = component.querySelector("[data-figma-input-label]")!;
    const editor = component.querySelector("[data-figma-input]")!;
    const hint = component.querySelector("[data-figma-placeholder]")!;
    expect(component.value).toBe("");
    expect(component.placeholder).toBe("");
    expect(editor.hasAttribute("aria-labelledby")).toBe(false);

    component.setAttribute("data-caption", "Ciudad");
    component.setAttribute("data-hint", "Busca una ciudad");
    expect(editor.getAttribute("aria-labelledby")).toBe(label.id);
    expect(editor.getAttribute("aria-placeholder")).toBe("Busca una ciudad");
    expect(hint.textContent).toBe("Busca una ciudad");

    component.setAttribute("data-city", "Madrid");
    expect(component.value).toBe("Madrid");
    expect(editor.textContent).toBe("Madrid");

    component.setAttribute("aria-label", "Ciudad de destino");
    expect(editor.getAttribute("aria-label")).toBe("Ciudad de destino");
    expect(editor.hasAttribute("aria-labelledby")).toBe(false);

    component.removeAttribute("aria-label");
    component.removeAttribute("data-caption");
    component.removeAttribute("data-city");
    component.removeAttribute("data-hint");
    expect(editor.hasAttribute("aria-labelledby")).toBe(false);
    expect(editor.hasAttribute("aria-placeholder")).toBe(false);
    expect(editor.textContent).toBe("");
    expect(hint.textContent).toBe("");
    expect(hostEvents).not.toHaveBeenCalled();
    expect(readStyle).not.toHaveBeenCalled();
  } finally {
    hostEvents.mockRestore();
    readStyle.mockRestore();
    component.remove();
  }
});

test("reflects empty, placeholder, disabled, and validity states on the textbox host", () => {
  const component = new TestEditableField();
  document.body.append(component);
  try {
    component.value = "";
    expect(component.hasAttribute("data-figma-input-empty")).toBe(true);
    expect(component.hasAttribute("data-figma-input-placeholder-shown")).toBe(true);
    expect(component.getAttribute("data-figma-input-validity")).toBe("valid");

    component.required = true;
    expect(component.getAttribute("data-figma-input-validity")).toBe("invalid");
    component.readOnly = true;
    expect(component.hasAttribute("data-figma-input-validity")).toBe(false);
    component.readOnly = false;
    component.formDisabledCallback(true);
    expect(component.hasAttribute("data-figma-input-disabled")).toBe(true);
    expect(component.hasAttribute("data-figma-input-validity")).toBe(false);
    component.formDisabledCallback(false);
    component.value = "Draft";
    expect(component.hasAttribute("data-figma-input-empty")).toBe(false);
    expect(component.hasAttribute("data-figma-input-placeholder-shown")).toBe(false);
    expect(component.getAttribute("data-figma-input-validity")).toBe("valid");
  } finally {
    component.remove();
  }
});
