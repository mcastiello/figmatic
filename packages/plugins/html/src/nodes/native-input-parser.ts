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

const inputStyles: CssRules = {
  appearance: "none",
  background: "transparent",
  border: "0",
  "box-sizing": "border-box",
  color: "inherit",
  font: "inherit",
  margin: "0",
  "min-width": "0",
  padding: "0",
};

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
   * Replaces the text anchor with a native input while keeping its placement and typography.
   *
   * @param {InputLayers} input The text input model.
   * @param {TemplateElement} layer The styled text and markup of the input anchor.
   * @param {StyleLookup} getStyles Resolves the text layers' authored styles.
   * @returns {TemplateElement} The native editor and its optional placeholder binding.
   */
  static renderAnchor(input: InputLayers, layer: TemplateElement, getStyles: StyleLookup): TemplateElement {
    const anchorStyles = this.withAuthoredAlignment(input.anchor, layer.styles);
    if (!input.placeholder) return this.renderEditor(layer, anchorStyles, layer.text?.label);

    const { opacity, ...layout } = anchorStyles;
    const typography = input.typography && input.typography !== input.placeholder ? input.typography : undefined;
    const entered = typography ? this.withAuthoredAlignment(typography, getStyles(typography)) : {};
    const editor = this.renderEditor(layer, { ...layout, ...this.typography(entered) }, typography?.name?.trim(), true);
    const alignment = anchorStyles["text-align"];
    return {
      ...editor,
      placeholderText: {
        label: layer.text?.label ?? input.placeholder.name?.trim() ?? "Placeholder",
        value: layer.text?.value ?? input.placeholder.content,
        target: "placeholder",
        nodeId: input.placeholder.id,
      },
      placeholderStyles: {
        color: "inherit",
        ...this.typography(anchorStyles, false),
        opacity: opacity ?? "1",
      },
      ...(alignment && alignment !== editor.styles["text-align"]
        ? { placeholderShownStyles: { "text-align": alignment } }
        : {}),
    };
  }

  /**
   * Adds an empty editor when the component has no text layer to use as an anchor.
   *
   * @param {InputLayers} input The text input model.
   * @returns {TemplateElement} A native input without an authored value.
   */
  static renderEmpty(input: InputLayers): TemplateElement {
    const styles = { width: "100%", "min-height": "1lh" };
    return this.renderEditor(
      {
        key: "editable-value",
        tag: "input",
        attributes: {},
        styles,
        content: "",
        children: [],
      },
      styles,
      input.typography?.name?.trim(),
    );
  }

  /**
   * Creates the single-line native control and its separately supplied value.
   *
   * @param {TemplateElement} layer The authored or empty text layer.
   * @param {CssRules} styles Layer layout and typography.
   * @param {string | undefined} label Authored name of the value field.
   * @param {boolean} [hasPlaceholder] Whether the example starts with an empty value and a placeholder.
   * @returns {TemplateElement} A void input with a reactive value binding.
   */
  private static renderEditor(
    layer: TemplateElement,
    styles: CssRules,
    label: string | undefined,
    hasPlaceholder = false,
  ): TemplateElement {
    return {
      ...layer,
      tag: "input",
      attributes: { ...layer.attributes, type: "text", "data-figma-input": "" },
      styles: {
        ...inputStyles,
        ...(!styles.width || styles.width === "auto" || styles.width === "fit-content"
          ? { "field-sizing": "content" }
          : {}),
        ...styles,
      },
      content: "",
      children: [],
      text: {
        label: label || "Value",
        value: hasPlaceholder ? "" : (layer.text?.value ?? ""),
        target: "value",
        nodeId: hasPlaceholder ? undefined : layer.text?.nodeId,
      },
      textRuns: undefined,
    };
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
   * Extracts typography without copying the source layer's placement.
   *
   * @param {CssRules} rules The source text layer's styles.
   * @param {boolean} [alignment] Whether to keep alignment for the input itself.
   * @returns {CssRules} Text styling for the input or its native placeholder.
   */
  private static typography(rules: CssRules, alignment = true): CssRules {
    return Object.fromEntries(
      Object.entries(rules).filter(([property]) => {
        if (property === "text-align" || property === "align-content") return alignment;
        return TextParser.isTypography(property);
      }),
    );
  }
}
