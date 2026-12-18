import { FigmaticComponent, type FigmaticTextBinding } from "./component";

function htmlTemplate(markup: string): HTMLTemplateElement {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template;
}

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

test("looks up children and text defaults through the matching pseudo state without mounting again", () => {
  const component = new TestPseudo();
  component.tabIndex = 0;
  document.body.append(component);
  const [resting, focused] = component.querySelectorAll("fg-test-icon");
  expect(component.caption).toBe("Default caption");
  expect(component.getChildInstance(ChildName.Leading)).toBe(resting);

  component.focus();
  expect(component.className).toBe("fv0");
  expect(component.caption).toBe("Active caption");
  expect(component.getChildInstance(ChildName.Leading)).toBe(focused);

  component.caption = "Override";
  expect(component.caption).toBe("Override");
  component.caption = null;
  expect(component.caption).toBe("Active caption");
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
