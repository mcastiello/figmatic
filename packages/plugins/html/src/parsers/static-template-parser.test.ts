import type { TemplateElement, TemplateText } from "../types";
import { StaticTemplateParser } from "./static-template-parser";
import { escapeHtml } from "../utils/variant-attribute";

function layer(key: string, styles: Record<string, string> = {}, content = ""): TemplateElement {
  return { key, tag: "div", attributes: {}, styles, content, children: [] };
}

test("detects owned native inputs and stops at child instances", () => {
  const input = { ...layer("input"), tag: "input", attributes: { "data-figma-input": "" } };
  const group = { ...layer("group"), children: [input] };
  const instance = { ...group, attributes: { "data-figma-instance": "Child" } };

  expect(StaticTemplateParser.containsInput(group)).toBe(true);
  expect(StaticTemplateParser.containsInput(instance)).toBe(false);
  expect(StaticTemplateParser.containsInput({ ...input, tag: "span" })).toBe(false);
});

test("formats nested markup and scoped declarations with two spaces and preserves text whitespace", () => {
  const value = "  First line\n  Second line  ";
  const label = { ...layer("label", {}, value), tag: "span" };
  const placeholder = "Search ".repeat(18).trim();
  const input = {
    ...layer("input"),
    tag: "input",
    attributes: { type: "text", placeholder },
  };
  const root = {
    ...layer("root", { "font-family": '"Family; Name"', "white-space": "pre-wrap" }),
    children: [{ ...layer("group"), children: [label, input] }],
  };
  const { html, css } = StaticTemplateParser.parse("figmatic-demo", [root]);

  expect(html).toBe(
    [
      '<div class="f0">',
      "  <div>",
      `    <span>${value}</span>`,
      "    <input",
      `      placeholder="${placeholder}"`,
      '      type="text"',
      "    >",
      "  </div>",
      "</div>",
    ].join("\n"),
  );
  expect(css).toBe(
    [
      "@scope (figmatic-demo) to (:scope [data-figma-instance] > *) {",
      "  .f0 {",
      '    font-family: "Family; Name";',
      "    white-space: pre-wrap;",
      "  }",
      "}",
    ].join("\n"),
  );

  const template = document.createElement("template");
  template.innerHTML = html;
  expect(template.content.querySelector("span")?.textContent).toBe(value);
  expect(template.content.querySelector("input")?.placeholder).toBe(placeholder);
});

test("merges shared layers, interns identical rules, and scopes variants to the component", () => {
  const fill = { "background-color": "#f00" };
  const title = (value: string): TemplateElement => ({
    ...layer("title", fill, value),
    text: { label: "title", value, target: "text" },
  });
  const first = { ...layer("first"), children: [title("First"), layer("mark", fill)] };
  const second = { ...layer("second"), children: [title("Second")] };
  const { html, css } = StaticTemplateParser.parse("figmatic-demo", [first, second]);
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(template.content.children).toHaveLength(1);
  const visibleLayers = Array.from(template.content.firstElementChild?.children ?? []).filter(
    (layer) => layer.tagName === "DIV",
  );
  expect(template.content.querySelectorAll("template")).toHaveLength(0);
  expect(visibleLayers).toHaveLength(2);
  expect(visibleLayers[0].textContent).toBe("");
  expect(visibleLayers[0].hasAttribute("data-figma-text")).toBe(true);
  expect(template.content.querySelectorAll("[style]")).toHaveLength(0);
  expect(css.match(/background-color: #f00;/g)).toHaveLength(1);
  expect(css).toContain("@scope (figmatic-demo) to (:scope [data-figma-instance] > *)");
  expect(css).toContain("display: none !important;");
});

test("uses hover, focus, and active selectors for shared styles and conditional layers", () => {
  const idle = ".fv0:not(:hover):not(:focus-visible):not(:active)";
  const hover = ".fv0:hover:not(:focus-visible):not(:active)";
  const focus = ".fv0:focus-visible:not(:active)";
  const active = ".fv0:active";
  const variant = (key: string, color: string, showRing = false): TemplateElement => ({
    ...layer(key, { color, "box-sizing": "border-box" }),
    children: [layer("label", {}, "Save"), ...(showRing ? [layer("ring", {}, "Ring")] : [])],
  });
  const { html, css } = StaticTemplateParser.parse(
    "figmatic-demo",
    [
      variant("idle", "#000"),
      variant("hover", "#246", true),
      variant("focus", "#246", true),
      variant("active", "#900"),
    ],
    [[idle], [hover], [focus], [active]],
  );
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(template.content.children).toHaveLength(1);
  expect(template.content.firstElementChild?.children).toHaveLength(2);
  expect(template.content.firstElementChild?.children[0].textContent).toBe("Save");
  expect(template.content.firstElementChild?.children[1].textContent).toBe("Ring");
  expect(css.match(/box-sizing: border-box;/g)).toHaveLength(1);
  expect(css).toContain(`:scope:is(${hover}, ${focus}) .f`);
  expect(css).toContain("color: #246;");
  expect(css).toMatch(/:scope\.fv0:active \.f\w+ \{\n {4}color: #900;\n {2}\}/);
  expect(css).toContain(`:scope:is(${idle}, ${active}) .f`);
  expect(css).toContain("display: none !important;");
  expect(css).not.toContain(".fv1");
});

test("shares layer classes with visual-only CSS without markers for styling-only states", () => {
  const { html, css, visualCss, tracksVariantState } = StaticTemplateParser.parse(
    "figmatic-demo",
    [layer("default", { color: "red" }), layer("hover", { color: "blue" })],
    [[".v0:not(:hover)"], [".v0:hover"]],
    [['[data-figma-story-variant="0"]'], ['[data-figma-story-variant="1"]']],
    [{ baseline: 0, index: 1, selector: ".v0:hover" }],
  );

  expect(html).toBe('<div class="f0 f1"></div>');
  expect(tracksVariantState).toBeUndefined();
  expect(css).not.toContain("--figmatic-active-variant");
  expect(css).toContain(":scope.v0:hover .f1 {\n    color: blue;");
  expect(css).not.toContain("data-figma-story-variant");
  expect(visualCss).toContain("@scope (__FIGMATIC_STORY_HOST__)");
  expect(visualCss).toContain(':scope[data-figma-story-variant="1"] .f1 {\n    color: blue;');
  expect(visualCss).not.toContain(":scope.v0");
});

test("marks only the baselines where a CSS state changes a shared attribute", () => {
  const withMode = (mode: string): TemplateElement => ({
    ...layer("surface"),
    attributes: { "data-figma-modes": mode },
  });
  const { css, tracksVariantState, instanceAttributes } = StaticTemplateParser.parse(
    "figmatic-demo",
    [withMode("dark"), withMode("light"), withMode("dark")],
    [[".v0:not(:hover)"], [".v1:not(:hover)"], [".v0:hover", ".v1:hover"]],
    undefined,
    [
      { baseline: 0, index: 2, selector: ".v0:hover" },
      { baseline: 1, index: 2, selector: ".v1:hover" },
    ],
  );

  expect(tracksVariantState).toBe(true);
  expect(instanceAttributes?.[2]).toEqual(instanceAttributes?.[0]);
  expect(css).toContain("--figmatic-active-variant: initial;");
  expect(css).toContain(":scope.v1:hover {\n    --figmatic-active-variant: 2;");
  expect(css).not.toContain(":scope.v0:hover {");
  expect(css).not.toMatch(/--figmatic-active-variant: [01];/);
});

test("tracks child availability but ignores different Figma IDs for the same mounted child", () => {
  const withChild = (id: string, color: string): TemplateElement => ({
    ...layer("parent", { color }),
    children: [
      {
        ...layer("icon"),
        tag: "figmatic-icon",
        attributes: { "data-figma-instance": "Icon" },
        instanceNodeId: id,
      },
    ],
  });
  const { css, tracksVariantState } = StaticTemplateParser.parse(
    "figmatic-demo",
    [withChild("resting", "blue"), withChild("hover", "red"), layer("parent")],
    [[".v0:not(:hover):not(:active)"], [".v0:hover:not(:active)"], [".v0:active"]],
    undefined,
    [
      { baseline: 0, index: 1, selector: ".v0:hover:not(:active)" },
      { baseline: 0, index: 2, selector: ".v0:active" },
    ],
  );

  expect(tracksVariantState).toBe(true);
  expect(css).toContain(":scope.v0:active {\n    --figmatic-active-variant: 2;");
  expect(css).not.toContain("--figmatic-active-variant: 1;");
});

test.each(["data-figma-input", "data-figma-placeholder", "data-figma-input-label"])(
  "tracks a different active %s slot",
  (part) => {
    const withInputPart = (name: string): TemplateElement => ({
      ...layer("parent"),
      children: [{ ...layer(name), tag: "span", attributes: { [part]: "" } }],
    });
    const { css, tracksVariantState } = StaticTemplateParser.parse(
      "figmatic-demo",
      [withInputPart("resting"), withInputPart("active")],
      [[".v0:not(:focus-within)"], [".v0:focus-within"]],
      undefined,
      [{ baseline: 0, index: 1, selector: ".v0:focus-within" }],
    );

    expect(tracksVariantState).toBe(true);
    expect(css).toContain(":scope.v0:focus-within {\n    --figmatic-active-variant: 1;");
  },
);

test("uses deduplicated state selectors for placeholder styling on one shared input", () => {
  const input = (opacity: string): TemplateElement => ({
    ...layer("input"),
    tag: "input",
    attributes: { type: "text", placeholder: "Search" },
    placeholderStyles: { opacity },
  });
  const { html, css } = StaticTemplateParser.parse(
    "figmatic-demo",
    [input("0.5"), input("1")],
    [[".fv0:not(:hover):not(:focus-visible)"], [".fv0:hover", ".fv0:focus-visible", ".fv0:hover"]],
  );
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(template.content.querySelectorAll("input")).toHaveLength(1);
  expect(template.content.querySelector("input")?.getAttribute("placeholder")).toBe("Search");
  expect(css).toMatch(/:scope:is\(\.fv0:hover, \.fv0:focus-visible\) \.f\w+::placeholder \{\n {4}opacity: 1;\n {2}\}/);
  expect(css).toMatch(
    /:scope\.fv0:not\(:hover\):not\(:focus-visible\) \.f\w+::placeholder \{\n {4}opacity: 0\.5;\n {2}\}/,
  );
});

test("skips declarations and visibility rules that have no reachable selector", () => {
  const live = { ...layer("live", { color: "#111" }), children: [layer("reachable", {}, "Visible")] };
  const unreachable = { ...layer("unreachable", { color: "#f00" }), children: [layer("hidden", {}, "Hidden")] };
  const { css } = StaticTemplateParser.parse("figmatic-demo", [live, unreachable], [[".fv0"], []]);

  expect(css).toMatch(/:scope\.fv0 \.f\w+ \{\n {4}color: #111;\n {2}\}/);
  expect(css).not.toContain("#f00");
  expect(css).not.toContain(":is()");
  expect(css.match(/display: none !important;/g)).toHaveLength(1);
});

test("keeps stable nested instances and restricts alternatives to their parent variants", () => {
  const instance = (value: string): TemplateElement => ({
    ...layer("icon"),
    tag: "figmatic-icon",
    attributes: { "data-figma-instance": "Icon & Label", "data-figma-variants": JSON.stringify({ Value: [value] }) },
  });
  const first = { ...layer("first"), children: [instance("Shared")] };
  const second = { ...layer("second"), children: [instance("Shared")] };
  const third = { ...layer("third"), children: [instance("Different")] };
  const { html } = StaticTemplateParser.parse("figmatic-demo", [first, second, third]);
  const template = document.createElement("template");
  template.innerHTML = html;
  const instances = Array.from(template.content.querySelectorAll("figmatic-icon"));

  expect(instances.map((instance) => instance.getAttribute("data-figma-active")?.split(" "))).toEqual(
    expect.arrayContaining([["0", "1"], ["2"]]),
  );
  expect(instances).toHaveLength(2);
  expect(instances.every((instance) => instance.getAttribute("data-figma-instance") === "Icon & Label")).toBe(true);
});

test("shares an empty text marker and retains authored alternatives in description metadata", () => {
  const text = (key: string, value: string, nodeId: string): TemplateElement => ({
    ...layer(key, {}, escapeHtml(value)),
    text: { label: key, value, target: "text", nodeId },
  });
  const first = { ...layer("first"), children: [text("Title", "", "title-1"), text("Label", "Shared", "label-1")] };
  const sample = "<strong>Example</strong> & label";
  const second = {
    ...layer("second"),
    children: [text("Title", sample, "title-2"), text("Label", "Shared", "label-2")],
  };
  const { html, css, texts } = StaticTemplateParser.parse("figmatic-demo", [first, second]);
  const template = document.createElement("template");
  template.innerHTML = html;

  const [[empty, sharedFirst], [filled, sharedSecond]] = texts;
  expect(empty).toMatchObject({
    label: "Title",
    value: "",
    target: "text",
    nodeId: "title-1",
    attribute: "data-text-title",
    property: "textTitle",
  });
  expect(filled).toMatchObject({
    label: "Title",
    value: sample,
    target: "text",
    nodeId: "title-2",
    attribute: empty.attribute,
    property: empty.property,
  });
  expect(sharedFirst.id).toBe(sharedSecond.id);
  expect(sharedSecond.nodeId).toBe("label-2");
  expect(sharedSecond).toMatchObject({ attribute: "data-label", property: "label" });
  expect(empty.id).toBe(filled.id);
  expect(empty.id).not.toBe(sharedFirst.id);

  expect(template.content.querySelectorAll("[data-figma-text]")).toHaveLength(2);
  const title = template.content.querySelector("[data-figma-text]");
  expect(title?.textContent).toBe("");
  expect(template.content.querySelectorAll("template")).toHaveLength(0);
  expect(template.content.textContent?.trim()).toBe("");
  expect(css).not.toContain("display: contents;");
  expect(StaticTemplateParser.parse("figmatic-demo", [first, second]).texts).toEqual(texts);
});

test("names duplicate and colliding layers by their occurrence across variants", () => {
  const control = (label: string, value: string): TemplateElement => ({
    ...layer(label, {}, value),
    text: { label, value, target: "text" },
  });
  const duplicate = control("Content Value", "Default");
  const first = {
    ...layer("first"),
    children: [duplicate, duplicate, control("content-value", "Alternate")],
  };
  const second = {
    ...layer("second"),
    children: [control("content-value", "Active alternate"), control("Content Value", "Active first")],
  };
  const { texts } = StaticTemplateParser.parse("figmatic-demo", [first, second]);

  expect(texts[0].map(({ attribute, property }) => [attribute, property])).toEqual([
    ["data-content-value", "contentValue"],
    ["data-content-value-2", "contentValue2"],
    ["data-content-value-3", "contentValue3"],
  ]);
  expect(texts[0][0].id).not.toBe(texts[0][1].id);
  expect(new Map(texts[1].map(({ value, property }) => [value, property]))).toEqual(
    new Map([
      ["Active first", "contentValue"],
      ["Active alternate", "contentValue3"],
    ]),
  );
});

test("keeps reactive names clear of native properties, runtime methods, and Figma metadata", () => {
  const labels = [
    "Set Variant",
    "Get Text Value",
    "Text Bindings",
    "Observed Attributes",
    "Attribute Changed Callback",
    "Inner HTML",
    "On click",
    "Figma Text",
    "72px Label",
    "Résumé",
    "🪄",
  ];
  const root = {
    ...layer("root"),
    children: labels.map((label) => ({
      ...layer(label, {}, "Sample"),
      text: { label, value: "Sample", target: "text" as const },
    })),
  };
  const {
    texts: [fields],
  } = StaticTemplateParser.parse("figmatic-demo", [root]);

  expect(fields.map(({ attribute, property }) => [attribute, property])).toEqual([
    ["data-text-set-variant", "textSetVariant"],
    ["data-text-get-text-value", "textGetTextValue"],
    ["data-text-text-bindings", "textTextBindings"],
    ["data-text-observed-attributes", "textObservedAttributes"],
    ["data-text-attribute-changed-callback", "textAttributeChangedCallback"],
    ["data-text-inner-html", "textInnerHtml"],
    ["data-text-on-click", "textOnClick"],
    ["data-text-figma-text", "textFigmaText"],
    ["data-text-72px-label", "text72pxLabel"],
    ["data-resume", "resume"],
    ["data-text", "text"],
  ]);
});

test("links placeholder and value controls to their native input copies", () => {
  const input = (target: TemplateText["target"], value: string): TemplateElement => ({
    ...layer("input"),
    tag: "input",
    attributes: { type: "text", [target]: value },
    text: { label: target, value, target },
  });
  const value = 'A "quoted" & value';
  const { html, texts } = StaticTemplateParser.parse("figmatic-demo", [
    { ...layer("first"), children: [input("placeholder", "")] },
    { ...layer("second"), children: [input("value", value)] },
  ]);
  const template = document.createElement("template");
  template.innerHTML = html;
  const [[placeholder], [defaultValue]] = texts;

  expect(placeholder.target).toBe("placeholder");
  expect(defaultValue.target).toBe("value");
  expect(placeholder.id).not.toBe(defaultValue.id);
  const placeholderInput = template.content.querySelector(`input[data-figma-text="${placeholder.id}"]`);
  expect(placeholderInput?.getAttribute("placeholder")).toBe("");
  expect(template.content.querySelector(`input[data-figma-text="${defaultValue.id}"]`)?.getAttribute("value")).toBe(
    value,
  );
});

test("keeps native input slots distinct when their logical fields differ", () => {
  const input = (label: string): TemplateElement => ({
    ...layer("native-input"),
    tag: "input",
    attributes: { type: "text", value: "Shared" },
    text: { label, value: "Shared", target: "value" },
  });
  const { html, texts } = StaticTemplateParser.parse("figmatic-demo", [
    { ...layer("first"), children: [input("Search Value")] },
    { ...layer("second"), children: [input("Filter Value")] },
    { ...layer("third"), children: [input("Search Value")] },
  ]);
  const [[search], [filter], [sharedSearch]] = texts;
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(search).toMatchObject({ attribute: "data-search-value", property: "searchValue" });
  expect(filter).toMatchObject({ attribute: "data-filter-value", property: "filterValue" });
  expect(search.id).toBe(sharedSearch.id);
  expect(search.id).not.toBe(filter.id);
  expect(template.content.querySelectorAll("input")).toHaveLength(2);
  expect(template.content.querySelector(`input[data-figma-text="${search.id}"]`)).not.toBeNull();
  expect(template.content.querySelector(`input[data-figma-text="${filter.id}"]`)).not.toBeNull();
});

test("tracks repeated instance names as separate stable slots with source IDs per variant", () => {
  const instance = (nodeId: string): TemplateElement => ({
    ...layer("icon"),
    tag: "figmatic-icon",
    attributes: { "data-figma-instance": "Icon" },
    instanceNodeId: nodeId,
  });
  const first = { ...layer("first"), children: [instance("one-left"), instance("one-right")] };
  const second = { ...layer("second"), children: [instance("two-left"), instance("two-right")] };
  const { html, instances } = StaticTemplateParser.parse("figmatic-demo", [first, second]);
  const template = document.createElement("template");
  template.innerHTML = html;
  const markers = Array.from(template.content.querySelectorAll("figmatic-icon"), (element) =>
    element.getAttribute("data-figma-instance-id"),
  );

  expect(markers).toEqual(["i0", "i1"]);
  expect(instances).toEqual([
    [
      { id: "i0", name: "Icon", nodeId: "one-left" },
      { id: "i1", name: "Icon", nodeId: "one-right" },
    ],
    [
      { id: "i0", name: "Icon", nodeId: "two-left" },
      { id: "i1", name: "Icon", nodeId: "two-right" },
    ],
  ]);
});
test("shares an instance slot and keeps its placement styles and authored overrides by parent variant", () => {
  const textInput = (id: string, width: string, attributes: Record<string, string>): TemplateElement => ({
    ...layer("Text Input", { width }),
    tag: "figmatic-text-input",
    attributes: { "data-figma-instance": "Text Input", "data-figma-variant-tone": "Quiet", ...attributes },
    instanceNodeId: id,
  });
  const wrap = (input: TemplateElement) => ({
    ...layer("Stepper"),
    children: [{ ...layer("Input Cell"), children: [input] }],
  });
  const { html, css, instances, instanceAttributes } = StaticTemplateParser.parse("figmatic-select-stepper", [
    wrap(textInput("20:1", "10rem", {})),
    wrap(
      textInput("20:2", "12rem", {
        "data-figma-style-id": "20:2",
        "data-figma-variant-state": "Focused",
        "data-figma-paint-label": "var(--focused)",
      }),
    ),
    wrap(
      textInput("20:3", "10rem", {
        "data-figma-style-id": "20:3",
        "data-figma-modes": "theme-dark",
        "data-figma-svg-fill": "#333",
      }),
    ),
  ]);
  const template = document.createElement("template");
  template.innerHTML = html;
  const slots = template.content.querySelectorAll("figmatic-text-input");

  expect(slots).toHaveLength(1);
  expect(slots[0].hasAttribute("data-figma-style-id")).toBe(false);
  expect(slots[0].getAttribute("data-figma-variant-tone")).toBe("Quiet");
  expect(slots[0].hasAttribute("data-figma-active")).toBe(false);
  expect(slots[0].hasAttribute("data-figma-variant-state")).toBe(false);
  expect(slots[0].hasAttribute("data-figma-paint-label")).toBe(false);
  expect(slots[0].hasAttribute("data-figma-modes")).toBe(false);
  expect(slots[0].hasAttribute("data-figma-svg-fill")).toBe(false);
  expect(css).toContain(":scope:not(.fv1) .f");
  expect(css).toContain("width: 10rem;");
  expect(css).toContain(":scope.fv1 .f");
  expect(css).toContain("width: 12rem;");
  expect(instances).toEqual([
    [{ id: "i0", nodeId: "20:1", name: "Text Input" }],
    [{ id: "i0", nodeId: "20:2", name: "Text Input" }],
    [{ id: "i0", nodeId: "20:3", name: "Text Input" }],
  ]);
  expect(instanceAttributes).toEqual({
    1: {
      i0: {
        tag: "figmatic-text-input",
        attributes: {
          "data-figma-style-id": "20:2",
          "data-figma-variant-state": "Focused",
          "data-figma-paint-label": "var(--focused)",
        },
      },
    },
    2: {
      i0: {
        tag: "figmatic-text-input",
        attributes: {
          "data-figma-style-id": "20:3",
          "data-figma-modes": "theme-dark",
          "data-figma-svg-fill": "#333",
        },
      },
    },
  });
});

test("keeps identically named instances in separate slots when their parent or component changes", () => {
  const instance = (nodeId: string, tag: string) => ({
    ...layer("Input"),
    tag,
    attributes: { "data-figma-instance": "Input" },
    instanceNodeId: nodeId,
  });
  const root = (child: TemplateElement, parent: string) => ({
    ...layer("root"),
    children: [{ ...layer(parent), children: [child] }],
  });
  const { html, instances, instanceAttributes } = StaticTemplateParser.parse("figmatic-demo", [
    root(instance("one", "figmatic-text-input"), "Left"),
    root(instance("two", "figmatic-select-input"), "Left"),
    root(instance("three", "figmatic-text-input"), "Right"),
  ]);
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(template.content.querySelectorAll("[data-figma-instance-id]")).toHaveLength(3);
  expect(new Set(instances.flat().map(({ id }) => id)).size).toBe(3);
  expect(instanceAttributes).toBeUndefined();
});

test("shares an editable layer across variant text and source-style changes", () => {
  const inputVariant = (index: number, value: string, placeholder: string): TemplateElement => ({
    ...layer("root"),
    attributes: { "data-figma-style-id": "outer:" + index },
    children: [
      {
        ...layer("child"),
        attributes: { "data-figma-modes": "theme-" + index },
        children: [
          {
            ...layer("Value"),
            tag: "input",
            attributes: {
              type: "text",
              "data-figma-input": "",
              "data-figma-style-id": "editor:" + index,
            },
            text: { label: "Value", target: "value", value },
            placeholderText: { label: "Placeholder", target: "placeholder", value: placeholder },
          },
          {
            ...layer("Label"),
            tag: "span",
            attributes: { "data-figma-input-label": "" },
            text: { label: "Label", target: "text", value: placeholder },
          },
        ],
      },
    ],
  });
  const { html, hasInput, texts, instanceAttributes } = StaticTemplateParser.parse("figmatic-demo", [
    inputVariant(0, "First", "Choose"),
    inputVariant(1, "Second", "Search"),
  ]);
  const template = document.createElement("template");
  template.innerHTML = html;
  const parts = (marker: string) =>
    Array.from(template.content.querySelectorAll("[" + marker + "]"), (element) => [
      element.textContent,
      element.getAttribute("data-figma-active"),
    ]);

  expect(hasInput).toBe(true);
  expect(template.content.children).toHaveLength(1);
  expect(parts("data-figma-input")).toEqual([["", null]]);
  expect(parts("data-figma-input-label")).toEqual([["", null]]);
  const editor = template.content.querySelector<HTMLInputElement>("input[data-figma-input]");
  expect(editor?.value).toBe("");
  expect(editor?.placeholder).toBe("");
  expect(editor?.getAttribute("aria-label")).toBeNull();
  expect(editor?.getAttribute("data-figma-style-id")).toBeNull();
  expect(texts[0].slice(0, 2)).toMatchObject([
    { attribute: "data-value", property: "textValue", id: "t0", target: "value", value: "First" },
    { attribute: "data-placeholder", id: "t0", target: "placeholder", value: "Choose" },
  ]);
  expect(texts[1].slice(0, 2)).toMatchObject([
    { attribute: "data-value", property: "textValue", id: "t0", target: "value", value: "Second" },
    { attribute: "data-placeholder", id: "t0", target: "placeholder", value: "Search" },
  ]);

  expect(template.content.querySelectorAll("template")).toHaveLength(0);
  expect(instanceAttributes).toEqual({
    0: {
      l0: { tag: "div", attributes: { "data-figma-style-id": "outer:0" } },
      l1: { tag: "div", attributes: { "data-figma-modes": "theme-0" } },
      l2: { tag: "input", attributes: { "data-figma-style-id": "editor:0" } },
    },
    1: {
      l0: { tag: "div", attributes: { "data-figma-style-id": "outer:1" } },
      l1: { tag: "div", attributes: { "data-figma-modes": "theme-1" } },
      l2: { tag: "input", attributes: { "data-figma-style-id": "editor:1" } },
    },
  });
});

test("shares ordinary flex children and uses CSS order for layout changes", () => {
  const amount = (value: string): TemplateElement => ({
    ...layer("Amount", {}, value),
    tag: "span",
    text: { label: "Amount", value, target: "text" },
  });
  const caption = { ...layer("Currency", {}, "USD"), tag: "span" };
  const quote = (children: TemplateElement[]) => ({ ...layer("Price Box", { display: "flex" }), children });
  const { html, css, texts } = StaticTemplateParser.parse("figmatic-price-box", [
    quote([caption, amount("23.45"), { ...layer("Bottom Price"), children: [layer("Spread", {}, "Spread")] }]),
    quote([layer("Bottom Price"), amount("14.72"), caption]),
  ]);
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(template.content.querySelectorAll("template")).toHaveLength(0);
  expect(template.content.querySelectorAll("span")).toHaveLength(2);
  expect(
    Array.from(template.content.firstElementChild?.children ?? []).filter(({ localName }) => localName === "div"),
  ).toHaveLength(1);
  expect(texts[0][0]).toMatchObject({ attribute: "data-amount", value: "23.45" });
  expect(texts[1][0]).toMatchObject({ id: texts[0][0].id, attribute: "data-amount", value: "14.72" });
  expect(css).toContain("order: 0;");
  expect(css).toContain("order: 1;");
  expect(css).toContain("display: none !important;");
});

test("keeps a structural text accessor when an earlier occurrence is absent", () => {
  const caption = (name: string, value: string): TemplateElement => ({
    ...layer(name),
    children: [{ ...layer("Label", {}, value), text: { label: "Label", value, target: "text" } }],
  });
  const { texts } = StaticTemplateParser.parse("figmatic-demo", [
    { ...layer("main"), children: [caption("Left", "Buy"), caption("Right", "Sell")] },
    { ...layer("main"), children: [caption("Right", "Stop")] },
  ]);

  expect(texts[0].map(({ attribute }) => attribute)).toEqual(["data-label", "data-label-2"]);
  expect(texts[1]).toEqual([expect.objectContaining({ id: texts[0][1].id, attribute: "data-label-2", value: "Stop" })]);
});

test("shares synthetic SVG geometry while keeping geometry, source markers, and paint assigned by variant", () => {
  const vector = (key: string, id: string, d: string, viewBox: string): TemplateElement => ({
    ...layer(key),
    name: "Arrow",
    attributes: { "data-figma-style-id": id, "data-figma-layer": id },
    children: [
      {
        ...layer("svg"),
        tag: "svg",
        attributes: { viewBox },
        children: [
          {
            ...layer("fill-0-0"),
            tag: "path",
            attributes: { d, fill: id === "1:1" ? "#000" : "#fff", ...(id === "1:2" && { "data-figma-fill": "" }) },
          },
        ],
      },
    ],
  });
  const { html, instanceAttributes } = StaticTemplateParser.parse("figmatic-demo", [
    { ...layer("main"), children: [vector("LINE", "1:1", "M0 0 L12 12", "0 0 12 12")] },
    { ...layer("main"), children: [vector("VECTOR", "1:2", "M0 0 L20 20", "0 0 20 20")] },
  ]);
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(template.content.querySelectorAll("svg")).toHaveLength(1);
  expect(template.content.querySelectorAll("svg path")).toHaveLength(1);
  expect(instanceAttributes?.[1]).toEqual({
    l0: { tag: "div", attributes: { "data-figma-style-id": "1:2", "data-figma-layer": "1:2" } },
    l1: { tag: "svg", attributes: { viewBox: "0 0 20 20" } },
    l2: { tag: "path", attributes: { d: "M0 0 L20 20", fill: "#fff", "data-figma-fill": "" } },
  });
});

test("aligns optional non-flex siblings when every variant can use one DOM order", () => {
  const shape = (...names: string[]) => ({
    ...layer("root"),
    children: names.map((name) => layer(name, {}, name)),
  });
  const { html, css } = StaticTemplateParser.parse("figmatic-demo", [
    shape("A", "B", "C"),
    shape("D", "C"),
    shape("A", "D", "C"),
  ]);
  const template = document.createElement("template");
  template.innerHTML = html;
  const nodes = template.content.firstElementChild?.children ?? [];

  expect(Array.from(nodes, (node) => node.textContent)).toEqual(["A", "B", "D", "C"]);
  expect(css).toContain("display: none !important;");
  expect(css).not.toContain("order:");
});

test("preserves conflicting non-flex orders with separate positional slots", () => {
  const shape = (...names: string[]) => ({
    ...layer("root"),
    children: names.map((name) => layer(name, {}, name)),
  });
  const { html, css } = StaticTemplateParser.parse("figmatic-demo", [shape("A", "B"), shape("B", "A")]);
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(Array.from(template.content.firstElementChild?.children ?? [], (node) => node.textContent)).toEqual([
    "A",
    "B",
    "A",
  ]);
  expect(css).toContain("display: none !important;");
  expect(css).not.toContain("order:");
});
