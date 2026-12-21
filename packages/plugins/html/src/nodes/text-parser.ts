import { FigmaticSeverity, NodeType, type ParsedComponent, type TextNode, type TypeStyle } from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import type { StyleTokenReferences, TemplateElement } from "../types";
import { escapeHtml } from "../utils/variant-attribute";
import { className, getNodeTextStyles, getSolidPaintColor, parseTextStyles } from "../utils";
import { readHtmlCode, writeHtmlCode } from "../utils/html-code";
import { NodeParser } from "./node-parser";
import { styleTokenReference } from "../utils/style-tokens";
import { visibilityTokenReference } from "../utils/token-names";

type TextRunCode = {
  content: string;
  styles: Record<string, string>;
  inheritedStyle?: string;
  color?: string;
};

type TextStyleOverride = NonNullable<TextNode["definition"]["styleOverrideTable"]>[number];

/** Parses the text layer and its authored character runs. */
export class TextParser extends NodeParser<NodeType.Text> {
  /**
   * Parses a saved Figma text style for the shared stylesheet.
   * @param {string} name Authored style name.
   * @param {TypeStyle} definition Saved Figma type style.
   * @returns {ParsedComponent} Style selector, properties, and markup container.
   */
  static parseSavedStyle(name: string, definition: TypeStyle): ParsedComponent {
    const selector = className(name);
    return {
      markup: { tag: "style", attributes: { id: selector } },
      styles: { name: selector, rules: Object.fromEntries(parseTextStyles(definition)) },
    };
  }

  /**
   * Generates the text markup, typography, and optional styled-run metadata.
   * @param {TextNode} node - The authored text layer.
   * @returns {Promise<ParsedComponent>} The parsed HTML text data.
   */
  async parse(node: TextNode): Promise<ParsedComponent> {
    const component = await super.parse(node);
    TextParser.addTypography(node, component.styles.rules);
    component.markup.tag = "span";
    component.markup.content = node.content;
    const runs = TextParser.getTextRuns(node);
    if (runs) writeHtmlCode(component, HtmlCode.TextRuns, runs);
    this.log(`Text Node ${node.name} parsed`, FigmaticSeverity.Debug, component);
    return component;
  }

  /**
   * Applies the layer's base text rules to its parsed styles.
   * @param {TextNode} node - The text layer.
   * @param {Record<string, string>} rules - The mutable CSS declarations.
   * @returns {void}
   */
  static addTypography(node: TextNode, rules: Record<string, string>): void {
    const style = { ...getNodeTextStyles(node.definition), ...node.definition.style };
    const bindings = node.definition.boundVariables;

    rules["white-space"] = "pre-wrap";
    for (const [key, value] of parseTextStyles(style, bindings)) {
      rules[key] = key === "display" ? (visibilityTokenReference(bindings?.visible?.id, value) ?? value) : value;
    }
    const textFill = getSolidPaintColor(style.fills, bindings?.textRangeFills ?? bindings?.fills);
    if (textFill && !rules.color) rules.color = textFill;
  }

  /**
   * Identifies CSS declarations shared with text and native input rendering.
   * @param {string} property - The CSS property name.
   * @returns {boolean} Whether the property controls typography.
   */
  static isTypography(property: string): boolean {
    return /^(?:font(?:-|$)|color$|line-height$|letter-spacing$|text-(?:align|decoration|indent|shadow|transform)$)/.test(
      property,
    );
  }

  /**
   * Builds a single authored character run and records the inherited text style separately.
   * @param {string} value - The run text.
   * @param {TextStyleOverride | undefined} override - The optional Figma style override.
   * @returns {TextRunCode} A run that shared style tokens can finish later.
   */
  private static getTextRun(value: string, override?: TextStyleOverride): TextRunCode {
    const content = escapeHtml(value).replaceAll("\n", "&#10;");
    if (!override) return { content, styles: {} };

    const inheritedStyle = override.inheritTextStyleId ?? undefined;
    const style = { ...(inheritedStyle && getNodeTextStyles({ styles: { text: inheritedStyle } })), ...override };
    const styles = Object.fromEntries(
      Array.from(parseTextStyles(style)).filter(
        ([property]) => this.isTypography(property) && property !== "text-align" && property !== "text-indent",
      ),
    );
    return { content, styles, inheritedStyle, color: getSolidPaintColor(style.fills) };
  }

  /**
   * Splits authored text into contiguous runs of equal character style.
   * @param {TextNode} node - The source text layer.
   * @returns {TextRunCode[] | undefined} Rich text metadata for a styled layer.
   */
  private static getTextRuns(node: TextNode): TextRunCode[] | undefined {
    const { characterStyleOverrides, styleOverrideTable } = node.definition;
    if (!styleOverrideTable || !characterStyleOverrides?.some((index) => styleOverrideTable[index])) return;

    const value = node.content;
    const runs: TextRunCode[] = [];
    let start = 0;
    while (start < value.length) {
      const index = characterStyleOverrides[start] ?? 0;
      let end = start + 1;
      while (end < value.length && (characterStyleOverrides[end] ?? 0) === index) end++;
      runs.push(this.getTextRun(value.slice(start, end), styleOverrideTable[index]));
      start = end;
    }
    return runs.some(({ styles, color }) => Object.keys(styles).length || color) ? runs : undefined;
  }

  /**
   * Writes the public text getter and setter for an editable field.
   * @param {string} property Generated text property name.
   * @param {string} attribute Reactive attribute for the field.
   * @returns {string[]} Getter and setter source fragments.
   */
  static sourceAccessors(property: string, attribute: string): string[] {
    const attr = JSON.stringify(attribute);
    return [
      /* language=TypeScript */ `
  /**
   * Reads this text field.
   * @returns {string | undefined} Current text or the active variant's authored value.
   */
  get ${property}(): string | undefined {
    return this.getTextValue(${attr});
  }

  /**
   * Updates this text field.
   * @param {string | null | undefined} value Text or an empty override reset.
   * @returns {void}
   */
  set ${property}(value: string | null | undefined) {
    this.setTextValue(${attr}, value);
  }`,
    ];
  }

  /**
   * Adds text content, its control metadata, and shared style references to a layer.
   * @param {TemplateElement} element - The base template layer.
   * @param {TextNode} node - The source text layer.
   * @param {ParsedComponent | undefined} parsed - Previously parsed text data.
   * @param {StyleTokenReferences | undefined} styleTokens - Shared styles for the active export.
   * @returns {void}
   */
  static renderText(
    element: TemplateElement,
    node: TextNode,
    parsed: ParsedComponent | undefined,
    styleTokens?: StyleTokenReferences,
  ): void {
    const value = parsed?.markup.content ?? node.content;
    element.content = escapeHtml(value);
    element.text = { label: node.name?.trim() || "Text", value, target: "text", nodeId: node.id };
    if (value !== node.content) return;

    const runs = readHtmlCode<TextRunCode[]>(parsed, HtmlCode.TextRuns) ?? this.getTextRuns(node);
    element.textRuns = runs?.map(({ content, styles, inheritedStyle, color }) => ({
      content,
      styles: {
        ...Object.fromEntries(
          Object.entries(styles).map(([property, value]) => [
            property,
            styleTokens ? styleTokenReference(styleTokens, inheritedStyle, property, value) : value,
          ]),
        ),
        ...(color ? { color } : {}),
      },
    }));
  }
}
