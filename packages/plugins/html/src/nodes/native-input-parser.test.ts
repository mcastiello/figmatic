import { NodeType, type FigmaNode, type TextNode } from "@mcastiello/figmatic";
import { NativeInputParser } from "./native-input-parser";

test("chooses an authored input value and label without reading through an instance", () => {
  const nestedText = {
    type: NodeType.Text,
    name: "Placeholder",
    content: "Nested placeholder",
    definition: {},
  };
  const instance = {
    type: NodeType.Instance,
    children: [nestedText],
    definition: {},
  } as unknown as FigmaNode;
  const label = {
    type: NodeType.Text,
    name: "Label",
    content: "  Account name  ",
    definition: {},
  } as unknown as TextNode;
  const value = {
    type: NodeType.Text,
    name: "Input text",
    content: "Savings",
    definition: {},
  } as unknown as TextNode;
  const root = {
    type: NodeType.Component,
    children: [instance, label, value],
    definition: {},
  } as unknown as FigmaNode;

  const layers = NativeInputParser.describe(root);

  expect(layers).toMatchObject({ anchor: value, value, typography: value, labelLayer: label });
  expect(layers.placeholder).toBeUndefined();
});

test("preserves the styled placeholder and gives the original field a plain-text editor", () => {
  const placeholder = {
    id: "placeholder",
    type: NodeType.Text,
    name: "Placeholder",
    content: "Enter an amount",
    definition: {},
  } as unknown as TextNode;
  const typography = {
    id: "typography",
    type: NodeType.Text,
    name: "Input text",
    content: "",
    definition: { visible: false },
  } as unknown as TextNode;
  const root = {
    type: NodeType.Component,
    children: [placeholder, typography],
    definition: {},
  } as unknown as FigmaNode;

  const layers = NativeInputParser.describe(root);
  const input = NativeInputParser.renderAnchor(
    layers,
    {
      key: "placeholder",
      tag: "span",
      attributes: { "data-figma-modes": "theme-dark" },
      styles: { width: "7rem", color: "#999999", opacity: "0.5" },
      content: "Enter an amount",
      text: { label: "Placeholder", value: "Enter an amount", target: "text", nodeId: placeholder.id },
      textRuns: [{ length: 5, styles: { "font-weight": "700" } }],
      children: [],
    },
    (layer): Record<string, string> =>
      layer === typography
        ? { color: "#111111", "font-size": "1rem", width: "20rem" }
        : { color: "#555555", "font-size": "0.875rem", opacity: "0.8" },
  );

  expect(layers).toMatchObject({ anchor: placeholder, placeholder, typography });
  expect(layers.value).toBeUndefined();
  expect(input).toMatchObject({
    key: "placeholder",
    tag: "span",
    attributes: { "data-figma-modes": "theme-dark" },
    styles: { width: "7rem", color: "#999999" },
  });
  const [field] = input.children;
  expect(field.attributes).toEqual({ "data-figma-input-field": "" });
  const [editor, hint] = field.children;
  expect(editor).toMatchObject({
    tag: "span",
    attributes: {
      "data-figma-input": "",
      contenteditable: "plaintext-only",
      role: "textbox",
      "aria-multiline": "false",
    },
    styles: { color: "#111111", "font-size": "1rem" },
    text: { value: "", target: "value" },
  });
  expect(editor.styles.width).toBeUndefined();
  expect(input.styles.opacity).toBeUndefined();
  expect(hint).toMatchObject({
    tag: "span",
    attributes: { "data-figma-placeholder": "", "aria-hidden": "true" },
    styles: { opacity: "0.5", visibility: "var(--figmatic-placeholder-visibility, visible)" },
    text: { label: "Placeholder", value: "Enter an amount", target: "placeholder", nodeId: "placeholder" },
    textRuns: [{ length: 5, styles: { "font-weight": "700" } }],
  });
});

test("keeps the original markup and text runs when an authored value is editable", () => {
  const layer = {
    key: "value",
    tag: "span",
    attributes: { "data-figma-text-style": "type-style" },
    styles: { opacity: "0.7", width: "fit-content", "font-size": "0.875rem", "text-transform": "uppercase" },
    content: "Savings",
    text: { label: "Value", value: "Savings", target: "text" as const, nodeId: "value" },
    textRuns: [{ length: 7, styles: { "font-weight": "700" } }],
    children: [],
  };

  const editor = NativeInputParser.renderAnchor({}, layer, () => ({}));

  expect(editor).toMatchObject({
    key: layer.key,
    tag: layer.tag,
    styles: layer.styles,
    content: layer.content,
    text: { ...layer.text, target: "value" },
    textRuns: layer.textRuns,
    attributes: { "data-figma-text-style": "type-style" },
  });
  expect(editor.attributes["aria-label"]).toBeUndefined();
  expect(editor.attributes["aria-placeholder"]).toBeUndefined();
});
