import { isTypedNode, NodeType, TextAlignVertical, type FigmaNode, type TextNode } from "@mcastiello/figmatic";
import type { CssRules, TemplateElement } from "../types";
import { getNodeTextStyles, parseTextStyles } from "../utils";
import { NodeParser } from "./node-parser";
import { TextParser } from "./text-parser";

type TextLayer = { node: TextNode; parent?: FigmaNode };
type InputLayers = {
  anchor?: TextNode;
  placeholder?: TextNode;
  value?: TextNode;
  typography?: TextNode;
  labelLayer?: TextNode;
};
type StyleLookup = (node: FigmaNode) => CssRules;

/** Selects and renders text editors for components marked as inputs. */
export class NativeInputParser extends NodeParser<NodeType.Text> {
  /**
   * Identifies the input anchor, placeholder, initial value, and typography layers.
   * @param {FigmaNode} root - The component variant.
   * @returns {InputLayers} The text input model for that variant.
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
    const labelLayer = visible.find((layer) => this.isLabel(layer))?.node;
    return {
      anchor: (placeholder ?? value)?.node,
      placeholder: placeholder?.node,
      value: value?.node,
      typography: (typingStyle ?? placeholder)?.node,
      labelLayer,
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
   * Makes the existing text layer editable and keeps its authored content and styles.
   *
   * @param {InputLayers} input The text input model.
   * @param {TemplateElement} layer The styled text and markup of the input anchor.
   * @param {StyleLookup} getStyles Resolves the text layers' authored styles.
   * @returns {TemplateElement} The text editor or its placeholder container.
   */
  static renderAnchor(input: InputLayers, layer: TemplateElement, getStyles: StyleLookup): TemplateElement {
    const anchor = { ...layer, styles: this.withAuthoredAlignment(input.anchor, layer.styles) };
    return input.placeholder ? this.renderPlaceholderField(input, anchor, getStyles) : this.renderEditor(input, anchor);
  }

  /**
   * Adds an empty editor when the component has no text layer to use as an anchor.
   *
   * @param {InputLayers} input The text input model.
   * @returns {TemplateElement} An accessible editor with no authored value.
   */
  static renderEmpty(input: InputLayers): TemplateElement {
    return this.renderEditor(input, {
      key: "editable-value",
      tag: "span",
      attributes: {},
      styles: { width: "100%", "min-height": "1lh" },
      content: "",
      children: [],
    });
  }

  /**
   * Adds the editable behavior to a text span.
   *
   * @param {InputLayers} input The text input model.
   * @param {TemplateElement} layer The authored or empty text span.
   * @returns {TemplateElement} A single-line plain-text editor.
   */
  private static renderEditor(input: InputLayers, layer: TemplateElement): TemplateElement {
    const value = layer.text?.value ?? "";
    return {
      ...layer,
      attributes: {
        ...layer.attributes,
        "data-figma-input": "",
        contenteditable: "plaintext-only",
        role: "textbox",
        "aria-multiline": "false",
      },
      text: {
        label: layer.text?.label ?? input.typography?.name?.trim() ?? "Value",
        value,
        target: "value",
        nodeId: layer.text?.nodeId,
      },
    };
  }

  /**
   * Keeps the styled placeholder and editor in the same position while maintaining their own typography.
   *
   * @param {InputLayers} input The text input model.
   * @param {TemplateElement} layer The authored placeholder span and its text runs.
   * @param {StyleLookup} getStyles Resolves the text layers' authored styles.
   * @returns {TemplateElement} The original layout layer containing the editor and placeholder.
   */
  private static renderPlaceholderField(
    input: InputLayers,
    layer: TemplateElement,
    getStyles: StyleLookup,
  ): TemplateElement {
    const { opacity, ...layout } = layer.styles;
    const typography = input.typography
      ? this.withAuthoredAlignment(input.typography, getStyles(input.typography))
      : {};
    const field = {
      key: "editable-field",
      tag: "span",
      attributes: { "data-figma-input-field": "" },
      styles: { display: "grid", "min-width": "0" },
      content: "",
      children: [
        this.renderEditor(input, {
          key: "editable-value",
          tag: layer.tag,
          attributes: {},
          styles: { ...this.typography(typography), "grid-area": "1 / 1", "min-height": "1lh" },
          content: "",
          children: [],
        }),
        {
          key: "editable-placeholder",
          tag: layer.tag,
          attributes: { "data-figma-placeholder": "", "aria-hidden": "true" },
          styles: {
            "grid-area": "1 / 1",
            "pointer-events": "none",
            visibility: "var(--figmatic-placeholder-visibility, visible)",
            ...(opacity === undefined ? {} : { opacity }),
          },
          content: layer.content,
          children: layer.children,
          text: layer.text && { ...layer.text, target: "placeholder" as const },
          textRuns: layer.textRuns,
        },
      ],
    };
    return { ...layer, content: "", styles: layout, text: undefined, textRuns: undefined, children: [field] };
  }

  /**
   * Preserves text alignment set directly on this layer when it differs from its saved style.
   *
   * @param {TextNode | undefined} node Figma text layer whose alignment is rendered.
   * @param {CssRules} styles Existing styles, including shared style and variable references.
   * @returns {CssRules} Styles with any local alignment overriding the saved style.
   */
  private static withAuthoredAlignment(node: TextNode | undefined, styles: CssRules): CssRules {
    const local = node?.definition.style;
    if (!node || !local) return styles;
    const shared = getNodeTextStyles(node.definition);
    const horizontal =
      local.textAlignHorizontal !== shared?.textAlignHorizontal ? local.textAlignHorizontal : undefined;
    const vertical = local.textAlignVertical !== shared?.textAlignVertical ? local.textAlignVertical : undefined;
    if (!horizontal && !vertical) return styles;
    const alignment = parseTextStyles({ textAlignHorizontal: horizontal, textAlignVertical: vertical });
    if (vertical === TextAlignVertical.Top) alignment.set("align-content", "start");
    return { ...styles, ...Object.fromEntries(alignment) };
  }

  /**
   * Extracts entered-text styling without copying the source layer's placement.
   *
   * @param {CssRules} rules The source text layer's styles.
   * @returns {CssRules} The entered text typography.
   */
  private static typography(rules: CssRules): CssRules {
    return Object.fromEntries(
      Object.entries(rules).filter(([property]) => TextParser.isTypography(property) || property === "align-content"),
    );
  }
}
