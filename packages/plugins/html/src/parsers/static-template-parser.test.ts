import type { TemplateElement, TemplateText } from "../types";
import { StaticTemplateParser } from "./static-template-parser";
import { escapeHtml } from "../utils/variant-attribute";

function layer(key: string, styles: Record<string, string> = {}, content = ""): TemplateElement {
  return { key, tag: "div", attributes: {}, styles, content, children: [] };
}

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
  const first = { ...layer("first"), children: [layer("title", fill, "First"), layer("mark", fill)] };
  const second = { ...layer("second"), children: [layer("title", fill, "Second")] };
  const { html, css } = StaticTemplateParser.parse("figmatic-demo", [first, second]);
  const template = document.createElement("template");
  template.innerHTML = html;

  expect(template.content.children).toHaveLength(1);
  expect(template.content.firstElementChild?.children).toHaveLength(2);
  const alternateTexts = template.content.firstElementChild?.firstElementChild?.children ?? [];
  expect(Array.from(alternateTexts, (element) => element.textContent)).toEqual(["First", "Second"]);
  expect(html).toMatch(/\n {4}<span[^>]+>First<\/span>\n {4}<span[^>]+>Second<\/span>/);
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

test("marks shared text on its existing layer and gives empty and escaped branches their own controls", () => {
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
  expect(new Set([empty.id, filled.id, sharedFirst.id]).size).toBe(3);

  expect(template.content.querySelector(`span[data-figma-text="${empty.id}"]`)?.textContent).toBe("");
  expect(template.content.querySelector(`span[data-figma-text="${filled.id}"]`)?.textContent).toBe(sample);
  expect(template.content.querySelector(`div[data-figma-text="${sharedFirst.id}"]`)?.textContent).toBe("Shared");
  expect(template.content.querySelector("strong")).toBeNull();
  expect(css).toContain("display: contents;");
  expect(css).toContain("display: none !important;");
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
