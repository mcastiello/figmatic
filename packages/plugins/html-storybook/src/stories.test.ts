import { matchVariantIndex } from "@mcastiello/figmatic-html-plugin";
import ts from "typescript";
import { formatVariantAttributeValue } from "../../html/src/component";
import { generateStories } from "./stories";

type Story = {
  name: string;
  args: Record<string, string>;
  argTypes: Record<string, { name: string; control: string | { type: string }; options?: string[] }>;
  render(args: Record<string, string>, context?: { hooks: object }): HTMLElement;
};

function importStories(
  source: string,
  components: Record<string, { readonly TAG: string }>,
  previewHooks: Record<string, unknown> = {},
) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const stories: Record<string, Story> = {};
  const load = jest.fn((specifier: string) => {
    if (specifier === "@mcastiello/figmatic-html-plugin/component") {
      return { formatVariantAttributeValue, matchVariantIndex };
    }
    return specifier === "storybook/preview-api" ? previewHooks : components;
  });
  new Function("require", "exports", outputText)(load, stories);
  return { stories, load };
}

describe("generateStories", () => {
  test("keeps stories beside their page module and gives each visual a fixed Figma selection", () => {
    const output = generateStories({
      name: "Forms/Search",
      pageName: "Exportable components",
      module: "exportable-components\\search-field.ts",
      className: "SearchField",
      tagName: "figmatic-search-field",
      variantAttributes: { Size: "data-figma-variant-size" },
      variants: [
        {
          name: "Size=Small",
          selections: { Size: ["Small"] },
          modes: "theme-dark density-compact",
          fillSize: { width: 240 },
          size: { width: 240, height: 36 },
          texts: [
            { id: "label", attribute: "data-label", label: "Label", value: "Search", target: "text" },
            { id: "helper", attribute: "data-helper", label: "Label", value: "Press Enter", target: "text" },
          ],
        },
        { name: "Size Small", selections: { Size: ["Large"] }, texts: [] },
        { name: "9", selections: {}, texts: [] },
        { name: "Component", selections: {}, texts: [] },
        { name: "Custom", selections: { Size: ["Large, narrow\\wide"] }, texts: [] },
      ],
    });
    const { stories, load } = importStories(output.content, {
      SearchField: { TAG: "figmatic-search-field-v7" },
    });

    expect(output.name).toBe("exportable-components/search-field.stories.js");
    expect(load).toHaveBeenCalledWith("./search-field.js");
    expect(stories.default).toEqual({
      id: "figmatic-search-field",
      title: "Exportable components/Forms/Search",
      component: "figmatic-search-field-v7",
    });
    expect(stories.Playground.args).toEqual({ size: "Small", label: "Search", label2: "Press Enter" });
    expect(stories.Playground.argTypes.size).toMatchObject({
      control: { type: "select" },
      options: ["Small", "Large", "Large, narrow\\wide"],
    });
    expect(stories.VisualSizeSmall.name).toBe("Visuals/Size=Small");
    expect(stories.VisualSizeSmall2.name).toBe("Visuals/Size Small");
    expect(stories.Visual9.name).toBe("Visuals/9");
    expect(stories.VisualComponent.name).toBe("Visuals/Component");
    expect(stories.VisualSizeSmall).not.toHaveProperty("argTypes");
    const component = stories.VisualSizeSmall.render({ label: "Ignored" });
    expect(component.localName).toBe("figmatic-search-field-v7");
    expect(component.style.display).toBe("inline-block");
    expect(component.style.width).toBe("15rem");
    expect(component.style.height).toBe("2.25rem");
    expect(component.style.getPropertyValue("--figmatic-instance-height")).toBe("100%");
    const playground = stories.Playground.render(stories.Playground.args);
    expect(playground.style.width).toBe("15rem");
    expect(playground.style.height).toBe("");
    expect(output.content).not.toContain("data-figma-variants");
    expect(component.hasAttribute("data-figma-variant-size")).toBe(false);
    expect(playground.hasAttribute("data-figma-variant-size")).toBe(false);
    expect(stories.VisualSizeSmall2.render({}).getAttribute("data-figma-variant-size")).toBe("Large");
    expect(stories.VisualCustom.render({}).getAttribute("data-figma-variant-size")).toBe("Large\\, narrow\\\\wide");
    expect(component.getAttribute("data-figma-modes")).toBe("theme-dark density-compact");
    expect(component.getAttribute("data-label")).toBe("Search");
    expect(component.getAttribute("data-helper")).toBe("Press Enter");
  });

  test("lists only authored combinations and keeps implicit defaults as designed", () => {
    const defaults = { State: ["Add"], Size: ["Wide"] };
    const authored: Record<string, readonly string[]>[] = [
      { State: ["Add"] },
      { State: ["Remove"], Size: ["Compact", "Wide"] },
      { State: ["Add", "Highlight"] },
      { State: ["Remove", "Highlight"] },
    ];
    const rows = authored.map((authoredSelections) => ({
      authoredSelections,
      selections: { ...defaults, ...authoredSelections },
      instances: [],
      texts: [],
    }));
    const output = generateStories({
      name: "Action",
      module: "action.ts",
      className: "Action",
      tagName: "figmatic-action",
      playground: {
        root: "action",
        components: {
          action: {
            defaults,
            choices: { State: ["Add", "Remove", "Highlight"], Size: ["Compact", "Wide"] },
            variantAttributes: { State: "data-figma-variant-state", Size: "data-figma-variant-size" },
            variants: [...rows, { authoredSelections: { State: ["Highlight"] }, instances: [], texts: [] }],
          },
        },
      },
      variants: rows.map(({ selections }, index) => ({ name: `Variant ${index}`, selections, texts: [] })),
    });
    const {
      stories: { Playground },
    } = importStories(output.content, { Action: { TAG: "figmatic-action-v1" } });
    expect(Playground.argTypes.state.options).toEqual(["Add", "Remove", "Add, Highlight", "Remove, Highlight"]);
    expect(Playground.argTypes.size.options).toEqual(["", "Compact, Wide"]);
    expect(Playground.args).toEqual({ state: "Add", size: "" });
    expect(Playground.render({ state: "Add, Remove", size: "Wide" }).hasAttribute("data-figma-variant-state")).toBe(
      false,
    );
    expect(Playground.render({ state: "Highlight" }).hasAttribute("data-figma-variant-state")).toBe(false);

    const element = Playground.render({ state: "Remove, Highlight", size: "Compact, Wide" });
    expect(element.getAttribute("data-figma-variant-state")).toBe("Remove,Highlight");
    expect(element.getAttribute("data-figma-variant-size")).toBe("Compact,Wide");
  });

  test("patches mounted Playground controls while retaining nested instances and their live input state", async () => {
    const childSlot = { slot: "detail", name: "Detail", occurrence: 1, component: "detail" };
    const nestedSlot = { slot: "nested", name: "Caption", occurrence: 1, component: "caption" };
    const row = (selections: Record<string, string[]>) => ({ selections, texts: [] });
    const captionText = {
      id: "label",
      attribute: "data-label",
      label: "Label",
      value: "Component caption",
      target: "text" as const,
    };
    const captionSnapshot = (value: string) => [
      { ...captionText, value, instances: [childSlot.slot, nestedSlot.slot] },
    ];
    const output = generateStories({
      name: "Variant tree",
      module: "variant-tree.ts",
      className: "VariantTree",
      tagName: "figmatic-variant-tree",
      background: { "background-color": "var(--figma-background)" },
      playground: {
        root: "root",
        components: {
          root: {
            defaults: { State: ["Idle"] },
            choices: { State: ["Idle", "Focused"] },
            variantAttributes: { State: "data-figma-variant-state" },
            variants: [
              {
                ...row({ State: ["Idle"] }),
                instances: [{ ...childSlot, selections: { Tone: ["As designed"] } }],
              },
              {
                ...row({ State: ["Focused"] }),
                instances: [{ ...childSlot, selections: { Tone: ["Loud", "Highlight"] } }],
              },
            ],
          },
          detail: {
            defaults: { Tone: ["false"], Mode: ["Add"] },
            choices: { Tone: ["false", "As designed", "Loud", "Highlight"], Mode: ["Add", "Highlight"] },
            variantAttributes: { Tone: "data-figma-variant-tone", Mode: "data-figma-variant-mode" },
            variants: [
              {
                ...row({ Tone: ["false"], Mode: ["Add"] }),
                authoredSelections: { Tone: ["false"] },
                instances: [{ ...nestedSlot, selections: {} }],
              },
              {
                ...row({ Tone: ["As designed"], Mode: ["Add"] }),
                authoredSelections: { Tone: ["As designed"] },
                instances: [{ ...nestedSlot, selections: {} }],
              },
              {
                ...row({ Tone: ["Loud", "Highlight"], Mode: ["Add"] }),
                authoredSelections: { Tone: ["Loud", "Highlight"] },
                instances: [{ ...nestedSlot, selections: { Enabled: ["true"] } }],
              },
              {
                ...row({ Tone: ["false"], Mode: ["Add", "Highlight"] }),
                authoredSelections: { Tone: ["false"], Mode: ["Add", "Highlight"] },
                instances: [],
              },
            ],
          },
          caption: {
            defaults: { Enabled: ["false"] },
            choices: { Enabled: ["false", "true"] },
            variantAttributes: { Enabled: "data-figma-variant-enabled" },
            variants: [
              { ...row({ Enabled: ["false"] }), instances: [], texts: [captionText] },
              { ...row({ Enabled: ["true"] }), instances: [], texts: [captionText] },
            ],
          },
        },
      },
      variants: [
        {
          name: "State=Idle",
          selections: { State: ["Idle"] },
          modes: "theme-idle",
          fillSize: { width: 240, height: 36 },
          texts: captionSnapshot("Idle caption"),
        },
        { name: "State=Focused", selections: { State: ["Focused"] }, texts: captionSnapshot("Focused caption") },
      ],
    });

    class VariantTree extends HTMLElement {
      static readonly TAG = "figmatic-variant-tree-v1";

      connectedCallback() {
        const detail = document.createElement("section");
        detail.setAttribute("data-figma-instance-id", "detail");
        const caption = document.createElement("span");
        caption.setAttribute("data-figma-instance-id", "nested");
        caption.setAttribute("data-label", captionText.value);
        const input = document.createElement("input");
        input.value = "Original value";
        detail.append(caption, input);
        this.append(detail);
      }
    }
    customElements.define(VariantTree.TAG, VariantTree);

    const refs: { current: unknown }[] = [];
    let nextRef = 0;
    const updateArgs = jest.fn();
    const {
      stories: { Playground },
    } = importStories(
      output.content,
      { VariantTree },
      { useArgs: () => [{}, updateArgs], useRef: (initial: unknown) => (refs[nextRef++] ??= { current: initial }) },
    );
    expect(Playground.args).toMatchObject({
      detailTone: "As designed",
      detailMode: "Add",
      detailCaptionLabel: "Idle caption",
    });
    expect(Playground.args).not.toHaveProperty("detailCaptionEnabled");
    expect(Playground.argTypes).not.toHaveProperty("detailCaptionEnabled");
    expect(Playground.argTypes.detailTone.options).toEqual(["false", "As designed", "Loud, Highlight"]);
    expect(Playground.argTypes.detailMode.options).toEqual(["Add, Highlight", "Add"]);
    expect(Playground.argTypes.detailCaptionLabel).toEqual({
      name: "Caption / Label",
      type: { name: "string" },
      control: "text",
      table: { category: "Instance / Detail" },
    });

    const canvas = document.createElement("main");
    const context = { hooks: {} };
    const render = async (args: Record<string, string>) => {
      nextRef = 0;
      const wrapper = Playground.render(args, context);
      if (canvas.firstElementChild !== wrapper) canvas.replaceChildren(wrapper);
      await Promise.resolve();
      const component = wrapper.firstElementChild as HTMLElement;
      return {
        wrapper,
        component,
        detail: component.querySelector("section"),
        caption: component.querySelector("span"),
        input: component.querySelector("input"),
      };
    };

    document.body.append(canvas);
    try {
      const idle = await render(Playground.args);
      expect(idle.detail?.getAttribute("data-figma-variant-tone")).toBe("As designed");
      expect(idle.detail?.hasAttribute("data-figma-variant-mode")).toBe(false);
      expect(idle.caption?.hasAttribute("data-figma-variant-enabled")).toBe(false);
      expect(idle.caption?.getAttribute("data-label")).toBe("Idle caption");
      expect(idle.component.getAttribute("data-figma-modes")).toBe("theme-idle");
      expect(idle.component.style.width).toBe("15rem");
      expect(idle.component.style.height).toBe("2.25rem");
      expect(idle.component.style.getPropertyValue("--figmatic-instance-height")).toBe("100%");
      expect(updateArgs).not.toHaveBeenCalled();

      if (!idle.input) throw new Error("Expected to mount a native input");
      idle.input.focus();
      idle.input.value = "Draft text";
      idle.input.setSelectionRange(2, 6);

      const focusedArgs = { ...Playground.args, state: "Focused" };
      const focused = await render(focusedArgs);
      expect(focused.wrapper).toBe(idle.wrapper);
      expect(focused.component).toBe(idle.component);
      expect(focused.detail).toBe(idle.detail);
      expect(focused.caption).toBe(idle.caption);
      expect(focused.input).toBe(idle.input);
      expect(focused.input?.value).toBe("Draft text");
      expect(focused.input?.selectionStart).toBe(2);
      expect(focused.input?.selectionEnd).toBe(6);
      expect(document.activeElement).toBe(idle.input);
      expect(focused.component.hasAttribute("data-figma-modes")).toBe(false);
      expect(focused.component.style.width).toBe("");
      expect(focused.component.style.height).toBe("");
      expect(focused.component.style.getPropertyValue("--figmatic-instance-height")).toBe("");
      expect(focused.detail?.getAttribute("data-figma-variant-tone")).toBe("Loud,Highlight");
      expect(focused.caption?.getAttribute("data-figma-variant-enabled")).toBe("true");
      expect(focused.caption?.getAttribute("data-label")).toBe("Focused caption");
      expect(updateArgs).toHaveBeenLastCalledWith({ detailTone: "Loud, Highlight" });
      await render({ ...focusedArgs, detailTone: "Loud, Highlight" });
      expect(updateArgs).toHaveBeenCalledTimes(1);

      const currentArgs = { ...focusedArgs, detailTone: "false", detailCaptionLabel: "Edited" };
      const manuallySelected = await render(currentArgs);
      expect(manuallySelected.detail?.hasAttribute("data-figma-variant-tone")).toBe(false);
      expect(manuallySelected.caption?.hasAttribute("data-figma-variant-enabled")).toBe(false);
      expect(manuallySelected.caption?.getAttribute("data-label")).toBe("Edited");

      const clearedText = await render({ ...currentArgs, detailCaptionLabel: Playground.args.detailCaptionLabel });
      expect(clearedText.caption?.getAttribute("data-label")).toBe("Component caption");

      const resetParent = await render({ ...currentArgs, state: "Idle" });
      expect(resetParent.detail?.hasAttribute("data-figma-variant-tone")).toBe(false);
      expect(resetParent.caption?.getAttribute("data-label")).toBe("Edited");
      expect(resetParent.component.getAttribute("data-figma-modes")).toBe("theme-idle");
      expect(resetParent.component.style.width).toBe("15rem");
      expect(updateArgs).toHaveBeenCalledTimes(1);

      const reset = await render(Playground.args);
      expect(reset.caption?.getAttribute("data-label")).toBe("Idle caption");
      const afterReset = await render(focusedArgs);
      expect(afterReset.detail?.getAttribute("data-figma-variant-tone")).toBe("Loud,Highlight");
      expect(afterReset.caption?.getAttribute("data-label")).toBe("Focused caption");
      expect(updateArgs).toHaveBeenCalledTimes(2);

      afterReset.wrapper.remove();
      const remounted = await render(Playground.args);
      expect(remounted.wrapper).not.toBe(idle.wrapper);
      expect(remounted.component).not.toBe(idle.component);
      expect(remounted.input?.value).toBe("Original value");
      expect(Playground.render(Playground.args)).not.toBe(Playground.render(Playground.args));
    } finally {
      canvas.remove();
    }
  });

  test("wraps painted stories in a fullscreen canvas with the set's Figma modes and a fixed pseudo-state", () => {
    const backgroundColor = "var(--figma-background)";
    const backgroundImage = "linear-gradient(var(--figma-start), var(--figma-end))";
    const output = generateStories({
      name: "Painted Button",
      module: "painted-button.ts",
      className: "PaintedButton",
      tagName: "figmatic-painted-button",
      background: { "background-color": backgroundColor, "background-image": backgroundImage },
      backgroundModes: "theme-set-dark",
      variants: [{ name: "State=Hover", selections: {}, modes: "theme-variant-light", texts: [], visual: 1 }],
    });
    const { stories } = importStories(output.content, { PaintedButton: { TAG: "figmatic-painted-button-v1" } });
    expect(stories.default).toMatchObject({ title: "Painted Button", parameters: { layout: "fullscreen" } });

    const setProperty = jest.spyOn(CSSStyleDeclaration.prototype, "setProperty");
    const bodyStyle = document.body.getAttribute("style");
    try {
      const canvas = stories.VisualStateHover.render({});
      expect(canvas.hasAttribute("data-figma-story-background")).toBe(true);
      expect(canvas.style.minHeight).toBe("100vh");
      expect(canvas.getAttribute("data-figma-modes")).toBe("theme-set-dark");
      expect(canvas.firstElementChild?.localName).toBe("figmatic-painted-button-v1");
      expect(canvas.firstElementChild?.getAttribute("data-figma-modes")).toBe("theme-variant-light");
      expect(canvas.firstElementChild?.getAttribute("data-figma-visual")).toBe("1");
      expect(stories.Playground.render({}).firstElementChild?.hasAttribute("data-figma-visual")).toBe(false);
      expect(setProperty).toHaveBeenCalledWith("background-color", backgroundColor);
      expect(setProperty).toHaveBeenCalledWith("background-image", backgroundImage);
      expect(document.body.getAttribute("style")).toBe(bodyStyle);
    } finally {
      setProperty.mockRestore();
    }
  });
});
