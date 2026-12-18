import ts from "typescript";
import { generateStories } from "./stories";

type Story = {
  name: string;
  args: Record<string, string>;
  argTypes: Record<string, { name: string; control: string }>;
  render(args: Record<string, string>): HTMLElement;
};

function importStories(
  source: string,
  components: Record<string, { readonly TAG: string }>,
): { stories: Record<string, Story>; load: jest.Mock } {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const stories: Record<string, Story> = {};
  const load = jest.fn(() => components);
  new Function("require", "exports", outputText)(load, stories);
  return { stories, load };
}

describe("generateStories", () => {
  test("emits separate, uniquely named CSF exports with per-variant args", () => {
    const output = generateStories({
      name: "Forms/Search",
      module: "search-field.ts",
      className: "SearchFieldElement",
      tagName: "figmatic-search-field-v3",
      variants: [
        {
          name: "Size=Small",
          selections: { Size: ["Small"] },
          modes: "theme-dark density-compact",
          texts: [
            { id: "label", attribute: "data-label", label: "Label", value: "Search", target: "text" },
            { id: "helper", attribute: "data-helper", label: "Label", value: "Press Enter", target: "text" },
          ],
        },
        { name: "Size Small", selections: { Size: ["Large"] }, texts: [] },
        { name: "9", selections: {}, texts: [] },
        { name: "Component", selections: {}, texts: [] },
      ],
    });
    const { stories, load } = importStories(output.content, {
      SearchFieldElement: { TAG: "figmatic-search-field-v7" },
    });

    expect(output.name).toBe("search-field.stories.js");
    expect(output.content).toContain('import { SearchFieldElement as $Component } from "./search-field.js";');
    expect(load).toHaveBeenCalledWith("./search-field.js");
    expect(stories.default).toEqual({
      id: "figmatic-search-field",
      title: "Forms/Search",
      component: "figmatic-search-field-v7",
    });
    expect(stories.SizeSmall.name).toBe("Size=Small");
    expect(stories.SizeSmall.args).toEqual({ label: "Search", label2: "Press Enter" });
    expect(stories.SizeSmall.argTypes.label2).toEqual({ name: "Label", control: "text" });
    expect(stories.SizeSmall2.args).toEqual({});
    expect(stories.Variant9.name).toBe("9");
    expect(stories.Component.name).toBe("Component");
    const component = stories.SizeSmall.render({ label: "Renamed" });
    expect(component.localName).toBe("figmatic-search-field-v7");
    expect(component.getAttribute("data-figma-variants")).toBe('{"Size":["Small"]}');
    expect(component.getAttribute("data-figma-modes")).toBe("theme-dark density-compact");
    expect(component.getAttribute("data-label")).toBe("Renamed");
    expect(component.hasAttribute("data-helper")).toBe(false);
  });

  test("indexes matching titles separately and supplies a default story for an empty variant list", () => {
    const component = { name: "Search", className: "SearchElement", tagName: "figmatic-search-v2", variants: [] };
    const components = { SearchElement: { TAG: component.tagName } };
    const first = importStories(generateStories({ ...component, module: "search.ts" }).content, components).stories;
    const second = importStories(
      generateStories({ ...component, module: "search-alternate.ts" }).content,
      components,
    ).stories;

    expect(first.default).toMatchObject({ title: "Search", id: "figmatic-search" });
    expect(second.default).toMatchObject({ title: "Search", id: "figmatic-search-alternate" });
    expect(first.Default.name).toBe("Default");
    expect(first.Default.render({}).localName).toBe("figmatic-search-v2");
  });

  test("sets reactive attributes on the owning components before and after mount", async () => {
    const instanceId = 'icon["search"]';
    const marker = document.createElement("span");
    const input = document.createElement("input");

    class IconElement extends HTMLElement {
      static readonly TAG = "figmatic-story-icon-fixture-v4";
      static readonly observedAttributes = ["data-label"];

      attributeChangedCallback(_name: string, _previous: string | null, value: string): void {
        this.textContent = value;
      }
    }
    customElements.define(IconElement.TAG, IconElement);

    const nested = document.createElement(IconElement.TAG);
    nested.setAttribute("data-figma-instance-id", instanceId);
    const otherInstance = document.createElement(IconElement.TAG);
    otherInstance.setAttribute("data-figma-instance-id", "other");
    otherInstance.setAttribute("data-label", "Preserved");

    class SearchElement extends HTMLElement {
      static readonly TAG = "figmatic-story-control-fixture-v4";
      static readonly observedAttributes = ["data-label", "data-placeholder", "data-value"];

      attributeChangedCallback(name: string, _previous: string | null, value: string): void {
        if (name === "data-label") marker.textContent = value;
        if (name === "data-placeholder") input.placeholder = value;
        if (name === "data-value") input.value = value;
      }

      connectedCallback(): void {
        this.replaceChildren(otherInstance, nested, marker, input);
      }
    }
    customElements.define(SearchElement.TAG, SearchElement);

    const output = generateStories({
      name: "Search",
      module: "search.ts",
      className: "SearchElement",
      tagName: SearchElement.TAG,
      variants: [
        {
          name: "Default",
          selections: { State: ["Default"] },
          texts: [
            { id: "label", attribute: "data-label", label: "Label", value: "Search", target: "text" },
            {
              id: "label",
              attribute: "data-label",
              label: "Icon / Label",
              value: "Go",
              target: "text",
              instances: [instanceId],
            },
            {
              id: "native-input",
              attribute: "data-placeholder",
              label: "Placeholder",
              value: "Type here",
              target: "placeholder",
            },
            { id: "native-input", attribute: "data-value", label: "Value", value: "", target: "value" },
          ],
        },
      ],
    });
    const { stories } = importStories(output.content, { SearchElement });
    const content = "<b>Literal text</b>";
    const element = stories.Default.render({
      ...stories.Default.args,
      label: content,
      iconLabel: "Find",
      placeholder: "A new prompt",
      value: "Example",
    });
    expect(element.getAttribute("data-label")).toBe(content);
    expect(element.getAttribute("data-placeholder")).toBe("A new prompt");
    expect(element.getAttribute("data-value")).toBe("Example");
    expect(output.content).not.toContain("textContent");

    document.body.append(element);
    await Promise.resolve();

    expect(marker.textContent).toBe(content);
    expect(marker.children).toHaveLength(0);
    expect(nested.getAttribute("data-label")).toBe("Find");
    expect(nested.textContent).toBe("Find");
    expect(otherInstance.getAttribute("data-label")).toBe("Preserved");
    expect(input.placeholder).toBe("A new prompt");
    expect(input.value).toBe("Example");
    element.remove();
  });
});
