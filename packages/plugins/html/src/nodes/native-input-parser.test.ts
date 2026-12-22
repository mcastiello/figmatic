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
      styles: { width: "7rem", color: "#999999", opacity: "0.5", "text-align": "center", "align-content": "center" },
      content: "Enter an amount",
      text: { label: "Placeholder", value: "Enter an amount", target: "text", nodeId: placeholder.id },
      textRuns: [{ length: 5, styles: { "font-weight": "700" } }],
      children: [],
    },
    (layer): Record<string, string> =>
      layer === typography
        ? { color: "#111111", "font-size": "1rem", width: "20rem", "text-align": "left" }
        : { color: "#555555", "font-size": "0.875rem", opacity: "0.8" },
  );

  expect(layers).toMatchObject({ anchor: placeholder, placeholder, typography });
  expect(layers.value).toBeUndefined();
  expect(input).toMatchObject({
    key: "placeholder",
    tag: "input",
    attributes: { type: "text", "data-figma-input": "", "data-figma-modes": "theme-dark" },
    styles: {
      appearance: "none",
      width: "7rem",
      color: "#111111",
      "font-size": "1rem",
      "text-align": "left",
      "align-content": "center",
    },
    placeholderStyles: { color: "#999999", opacity: "0.5" },
    placeholderShownStyles: { "text-align": "center" },
    text: { value: "", target: "value" },
    placeholderText: { label: "Placeholder", value: "Enter an amount", target: "placeholder", nodeId: "placeholder" },
    content: "",
    children: [],
  });
  expect(input.styles.opacity).toBeUndefined();
  expect(input.attributes.contenteditable).toBeUndefined();
  expect(input.textRuns).toBeUndefined();
});

test("preserves dimensions and typography for a wide or content-sized native editor", () => {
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
    tag: "input",
    styles: { ...layer.styles, "field-sizing": "content" },
    content: "",
    text: { ...layer.text, target: "value" },
    attributes: { type: "text", "data-figma-input": "", "data-figma-text-style": "type-style" },
  });
  expect(editor.attributes["aria-label"]).toBeUndefined();
  expect(editor.attributes["aria-placeholder"]).toBeUndefined();
  expect(editor.textRuns).toBeUndefined();
  const empty = NativeInputParser.renderEmpty({});
  expect(empty).toMatchObject({ tag: "input", styles: { width: "100%", "min-height": "1lh" }, children: [] });
  expect(empty.styles["field-sizing"]).toBeUndefined();
});
