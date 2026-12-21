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

  expect(layers).toMatchObject({ anchor: value, value, typography: value, label: "Account name" });
  expect(layers.placeholder).toBeUndefined();
});

test("preserves anchor layout and styles placeholder and entered text independently", () => {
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
    tag: "input",
    attributes: {
      type: "text",
      "aria-label": "Enter an amount",
      placeholder: "Enter an amount",
      "data-figma-modes": "theme-dark",
    },
    styles: { width: "7rem", color: "#111111", "font-size": "1rem" },
    placeholderStyles: { color: "#555555", "font-size": "0.875rem", opacity: "0.8" },
    text: { label: "Placeholder", value: "Enter an amount", target: "placeholder", nodeId: "placeholder" },
  });
  expect(input.attributes.value).toBeUndefined();
  expect(input.styles.opacity).toBeUndefined();
});
