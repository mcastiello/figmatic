import { isTypedNode, NodeType, type FigmaNode, type TextNode } from "@mcastiello/figmatic";
import type { CssRules, TemplateElement } from "../types";
import { NodeParser } from "./node-parser";
import { TextParser } from "./text-parser";

type TextLayer = { node: TextNode; parent?: FigmaNode };
type InputLayers = {
  anchor?: TextNode;
  placeholder?: TextNode;
  value?: TextNode;
  typography?: TextNode;
  label: string;
};
type StyleLookup = (node: FigmaNode) => CssRules;

const inputReset: CssRules = {
  appearance: "none",
  "box-sizing": "border-box",
  background: "transparent",
  border: "0",
  padding: "0",
  margin: "0",
  font: "inherit",
  color: "inherit",
  "min-width": "0",
};

/** Selects and renders native input layers for components marked as inputs. */
export class NativeInputParser extends NodeParser<NodeType.Text> {
  /**
   * Identifies the input anchor, placeholder, initial value, and typography layers.
   * @param {FigmaNode} root - The component variant.
   * @returns {InputLayers} The native input model for that variant.
   */
  static describe(root: FigmaNode): InputLayers {
    const layers: TextLayer[] = [];
    this.collectTextLayers(root, layers);

    const visible = layers.filter(({ node }) => node.definition.visible !== false);
    const placeholder = visible.find((layer) => this.isPlaceholder(layer));
    const candidates = visible.filter((layer) => !this.isPlaceholder(layer) && !this.isSupplemental(layer));
    const siblings = placeholder ? candidates.filter((layer) => layer.parent === placeholder.parent) : [];
    const value =
      siblings.find((layer) => this.isValue(layer)) ??
      siblings[0] ??
      candidates.find((layer) => this.isValue(layer)) ??
      candidates[0];
    const typingStyle = value ?? layers.find((layer) => layer.parent === placeholder?.parent && this.isValue(layer));
    return {
      anchor: (placeholder ?? value)?.node,
      placeholder: placeholder?.node,
      value: value?.node,
      typography: (typingStyle ?? placeholder)?.node,
      label:
        visible.find((layer) => this.isLabel(layer))?.node.content.trim() ||
        placeholder?.node.content.trim() ||
        "Input",
    };
  }

  /**
   * Collects text in this component without looking through an instance boundary.
   * @param {FigmaNode} node - The layer to inspect.
   * @param {TextLayer[]} layers - The text layers collected in document order.
   * @param {FigmaNode | undefined} parent - The current layer's parent.
   * @returns {void}
   */
  private static collectTextLayers(node: FigmaNode, layers: TextLayer[], parent?: FigmaNode): void {
    if (isTypedNode(node, NodeType.Text)) {
      layers.push({ node, parent });
    } else if (node.type !== NodeType.Instance && node.definition.visible !== false) {
      node.children.forEach((child) => this.collectTextLayers(child, layers, node));
    }
  }

  /**
   * Checks for a layer named or authored as placeholder text.
   * @param {TextLayer} layer - A candidate text layer.
   * @returns {boolean} Whether the layer supplies the placeholder.
   */
  private static isPlaceholder({ node }: TextLayer): boolean {
    return (
      /(^|[^a-z])placeholder([^a-z]|$)/i.test(node.name ?? "") || /^placeholder(?: text)?$/i.test(node.content.trim())
    );
  }

  /**
   * Checks whether a text layer labels the input.
   * @param {TextLayer} layer - A candidate text layer.
   * @returns {boolean} Whether it supplies an accessible label.
   */
  private static isLabel({ node }: TextLayer): boolean {
    return /(^|[^a-z])label([^a-z]|$)/i.test(node.name ?? "");
  }

  /**
   * Excludes label and supporting text from the input value.
   * @param {TextLayer} layer - A candidate text layer.
   * @returns {boolean} Whether the layer has a supporting role.
   */
  private static isSupplemental(layer: TextLayer): boolean {
    return (
      this.isLabel(layer) ||
      /(^|[^a-z])(caption|helper|description|prefix|suffix|counter|error)([^a-z]|$)/i.test(layer.node.name ?? "")
    );
  }

  /**
   * Gives explicitly named value layers precedence over text fallbacks.
   * @param {TextLayer} layer - A candidate text layer.
   * @returns {boolean} Whether its name indicates entered text.
   */
  private static isValue({ node }: TextLayer): boolean {
    return /^(?:input(?:[\s_-]+(?:text|value))?|text|(?:typed|entered|filled)[\s_-]+text|value)$/i.test(
      node.name?.trim() ?? "",
    );
  }

  /**
   * Converts the chosen text layer into the native input without inheriting placeholder typography.
   * @param {InputLayers} input - The native input model.
   * @param {TemplateElement} layer - The base template of the input anchor.
   * @param {StyleLookup} getStyles - Resolves the text layers' authored styles.
   * @returns {TemplateElement} The native input in the anchor's position.
   */
  static renderAnchor(input: InputLayers, layer: TemplateElement, getStyles: StyleLookup): TemplateElement {
    const layout = Object.fromEntries(
      Object.entries(layer.styles).filter(([property]) => !TextParser.isTypography(property) && property !== "opacity"),
    );
    return this.renderInput(input, layout, getStyles, layer.attributes);
  }

  /**
   * Renders an input with separate entered value and placeholder styles.
   * @param {InputLayers} input - The native input model.
   * @param {CssRules} layout - The positioning and geometry of the input.
   * @param {StyleLookup} getStyles - Resolves the text layers' authored styles.
   * @param {Record<string, string>} attributes - Attributes to retain from the anchor.
   * @returns {TemplateElement} The native text input.
   */
  static renderInput(
    input: InputLayers,
    layout: CssRules,
    getStyles: StyleLookup,
    attributes: Record<string, string> = {},
  ): TemplateElement {
    const typography = input.typography ? this.typography(getStyles(input.typography)) : {};
    const target = input.placeholder ? "placeholder" : "value";
    const layer = input.placeholder ?? input.value;
    const value = layer?.content ?? "";
    const element: TemplateElement = {
      key: "native-input",
      tag: "input",
      attributes: { ...attributes, type: "text", "data-figma-input": "", "aria-label": input.label, [target]: value },
      styles: { ...inputReset, ...layout, ...typography },
      content: "",
      children: [],
      text: {
        label: layer?.name?.trim() || (target === "placeholder" ? "Placeholder" : "Value"),
        value,
        target,
        nodeId: layer?.id,
      },
    };
    if (input.placeholder) {
      element.placeholderStyles = { opacity: "1", ...this.typography(getStyles(input.placeholder), true) };
    }
    return element;
  }

  /**
   * Extracts text styling without carrying layout declarations into an input.
   * @param {CssRules} rules - The source text layer's styles.
   * @param {boolean} includeOpacity - Whether to retain the authored placeholder opacity.
   * @returns {CssRules} The input or placeholder typography.
   */
  private static typography(rules: CssRules, includeOpacity = false): CssRules {
    return Object.fromEntries(
      Object.entries(rules).filter(
        ([property]) => TextParser.isTypography(property) || (includeOpacity && property === "opacity"),
      ),
    );
  }
}
