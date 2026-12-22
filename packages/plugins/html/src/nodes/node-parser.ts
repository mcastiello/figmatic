import {
  Parser,
  NodeType,
  type FigmaNode,
  type Markup,
  type NodesMap,
  type ParsedComponent,
  FigmaticSeverity,
} from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import type { CssRules, StyleTokenReferences, TemplateElement } from "../types";
import { getClassName, getNodePlacement, getNodeRules, getNodeStyles, className } from "../utils";
import { escapeHtml } from "../utils/variant-attribute";
import { readHtmlCode, writeHtmlCode } from "../utils/html-code";
import { applyStyleTokens } from "../utils/style-tokens";
import { tokenModes, visibilityTokenReference } from "../utils/tokens";

type NodeCode = { key: string; parentId?: string; placement?: CssRules };
type LayerOptions = {
  renderable: boolean;
  instancePaint?: boolean;
  instanceStyle?: boolean;
  graphic?: boolean;
  styleTokens?: StyleTokenReferences;
};
type ParsedLayer = { element: TemplateElement; placement: CssRules };
type PointerContents = "instance" | "empty" | "other";
type PointerState = "container" | "disabled";

const containerTags = new Set(["div", "section", "article", "aside", "header", "footer", "main", "nav"]);
const paintedProperty = /^(?:background|border(?!-radius)|box-shadow|outline|filter|backdrop-filter|mask)/;

/** Parses the common HTML representation and placement metadata of a Figma layer. */
export class NodeParser<Type extends keyof NodesMap> extends Parser<Type> {
  /**
   * Generates the layer's base styles, markup, and reusable placement metadata.
   * @param {Node} node - The Figma layer.
   * @returns {Promise<ParsedComponent>} The HTML parser result.
   */
  async parse<Node extends NodesMap[Type]>(node: Node): Promise<ParsedComponent> {
    const name = getClassName(node);
    const component: ParsedComponent = {
      styles: { name, rules: getNodeRules(node) },
      markup: this.getMarkup(node, name),
    };
    writeHtmlCode(component, HtmlCode.Node, NodeParser.getNodeCode(node));
    this.log(`Generic Node ${node.name} parsed`, FigmaticSeverity.Debug, component);
    return component;
  }

  /**
   * Creates the default layer tag and attributes.
   * @param {FigmaNode} node - The Figma layer.
   * @param {string} name - The generated CSS class name.
   * @returns {Markup} Untemplated layer markup.
   */
  protected getMarkup(node: FigmaNode, name: string): Markup {
    const classes = getNodeStyles(node.definition).map(({ name }) => className(name));
    const modes = tokenModes(node.definition.explicitVariableModes);
    return {
      tag: "div",
      attributes: { class: [name, ...classes].join(" "), ...(modes ? { "data-figma-modes": modes } : {}) },
    };
  }

  /**
   * Captures the layer's logical key and placement relative to its authored parent.
   * @param {FigmaNode} node - The Figma layer.
   * @returns {NodeCode} Serialized metadata consumed by the HTML composer.
   */
  private static getNodeCode(node: FigmaNode): NodeCode {
    const key = JSON.stringify([node.type, node.name ?? ""]);
    const parent = node.parent;
    return parent ? { key, parentId: parent.id, placement: getNodePlacement(node, parent) } : { key };
  }

  /**
   * Determines whether the source or a visibility variable can show the layer.
   * @param {FigmaNode} node - The Figma layer.
   * @returns {boolean} Whether the layer can be rendered.
   */
  static isRenderable(node: FigmaNode): boolean {
    return (
      node.definition.visible !== false ||
      Boolean(visibilityTokenReference(node.definition.boundVariables?.visible?.id))
    );
  }

  /**
   * Resolves the parsed styles against the export's shared style tokens.
   * @param {FigmaNode} node - The Figma layer.
   * @param {ParsedComponent | undefined} parsed - Previously parsed layer data.
   * @param {StyleTokenReferences | undefined} styleTokens - Available shared style tokens.
   * @returns {CssRules} Styles for this layer.
   */
  static renderRules(node: FigmaNode, parsed?: ParsedComponent, styleTokens?: StyleTokenReferences): CssRules {
    const rules = parsed?.styles.rules ?? getNodeRules(node);
    return styleTokens?.size
      ? applyStyleTokens(node, rules, styleTokens, Boolean(parsed?.code?.[HtmlCode.Vector]?.length))
      : rules;
  }

  /**
   * Applies render-only markers to the parser's markup attributes.
   * @param {FigmaNode} node - The Figma layer.
   * @param {ParsedComponent | undefined} parsed - Previously parsed layer data.
   * @param {LayerOptions} options - Markers requested by the current component.
   * @returns {Record<string, string>} Attributes for the generated layer.
   */
  private static renderAttributes(
    node: FigmaNode,
    parsed: ParsedComponent | undefined,
    options: LayerOptions,
  ): Record<string, string> {
    const attributes = { ...parsed?.markup.attributes };
    delete attributes.style;
    const modes = tokenModes(node.definition.explicitVariableModes);
    if (modes) attributes["data-figma-modes"] = modes;
    if (options.instancePaint) attributes["data-figma-layer"] = node.id;
    if (options.instanceStyle) attributes["data-figma-style-id"] = node.id;
    return attributes;
  }

  /**
   * Selects placement for the actual render parent. Generated roots omit authored page or set placement.
   * @param {FigmaNode} node - The Figma layer.
   * @param {FigmaNode | undefined} parent - Its parent in the generated tree.
   * @param {NodeCode | undefined} code - Cached key and placement.
   * @returns {CssRules} Placement declarations.
   */
  private static renderPlacement(node: FigmaNode, parent: FigmaNode | undefined, code: NodeCode | undefined): CssRules {
    if (!parent) return {};
    return code?.parentId === parent.id && code.placement ? code.placement : getNodePlacement(node, parent);
  }

  /**
   * Materializes the common layer data before the composer attaches children.
   * @param {FigmaNode} node - The Figma layer.
   * @param {FigmaNode | undefined} parent - Its render parent, if any.
   * @param {ParsedComponent | undefined} parsed - Previously parsed layer data.
   * @param {LayerOptions} options - Component-specific rendering metadata.
   * @returns {ParsedLayer} The incomplete template element and its placement declarations.
   */
  static renderLayer(
    node: FigmaNode,
    parent: FigmaNode | undefined,
    parsed: ParsedComponent | undefined,
    options: LayerOptions,
  ): ParsedLayer {
    const code = readHtmlCode<NodeCode>(parsed, HtmlCode.Node);
    const placement = this.renderPlacement(node, parent, code);
    const rules = options.graphic ? getNodeRules(node, true) : this.renderRules(node, parsed, options.styleTokens);
    const element = {
      key: code?.key ?? JSON.stringify([node.type, node.name ?? ""]),
      name: node.name,
      tag: parsed?.markup.tag || (node.type === NodeType.Text ? "span" : "div"),
      attributes: this.renderAttributes(node, parsed, options),
      styles: { ...rules, ...placement, ...(!options.renderable ? { display: "none" } : {}) },
      content: escapeHtml(parsed?.markup.content ?? ""),
      children: [],
    };
    return { element, placement };
  }

  /**
   * Conveys an instance host's sizing behavior to its mounted component root.
   * @param {CssRules} styles - The CSS rules governing the instance host.
   * @param {CssRules} placement - Its parent layout declarations.
   * @returns {CssRules} Per-axis custom properties for the mounted component root.
   */
  static instanceSizing(styles: CssRules, placement: CssRules): CssRules {
    const sizing: CssRules = {};
    for (const axis of ["width", "height"] as const) {
      const size = styles[axis];
      const stretched = placement[axis] === "auto" && placement["align-self"] === "stretch";
      const definite = size !== undefined && size !== "auto" && size !== "fit-content";
      // A Hug instance sizes its root to its contents even if the source component has a fixed size.
      sizing[`--figmatic-instance-${axis}`] =
        definite || stretched ? "100%" : size === "fit-content" ? size : "initial";
    }
    return sizing;
  }

  /**
   * Lets an instance host override the authored component-root dimensions.
   * @param {TemplateElement} element - The component's root element.
   * @returns {void}
   */
  static applyComponentSizing(element: TemplateElement): void {
    const { styles } = element;
    for (const axis of ["width", "height"] as const) {
      if (styles[axis]) styles[axis] = `var(--figmatic-instance-${axis}, ${styles[axis]})`;
    }
  }

  /**
   * Creates the outer box for a downloaded SVG whose inner layout and paint are already rendered.
   * @param {TemplateElement} layer - The parsed outer layer.
   * @param {TemplateElement} graphic - The sanitized SVG.
   * @param {boolean} renderable - Whether the graphic is visible.
   * @returns {TemplateElement} The graphic and its wrapper.
   */
  static renderGraphic(layer: TemplateElement, graphic: TemplateElement, renderable: boolean): TemplateElement {
    for (const property of ["opacity", "filter", "box-shadow", "padding"]) delete layer.styles[property];
    if (renderable) layer.styles.display = "block";
    return { ...layer, tag: "div", content: "", children: [graphic] };
  }

  /**
   * Makes instance-only wrappers transparent to hit testing while preserving their interactive children.
   * @param {TemplateElement} root - A composed component variant.
   * @returns {void}
   */
  static applyPointerDefaults(root: TemplateElement): void {
    const passthrough = new Set<TemplateElement>();
    this.classifyPointerContents(root, passthrough);
    if (passthrough.size) this.restoreInstancePointers(root, passthrough);
  }

  /**
   * Distinguishes mounted instances, empty layout, and other interactive or painted contents.
   * @param {TemplateElement} element - The layer to classify.
   * @param {Set<TemplateElement>} passthrough - Containers assigned pointer transparency.
   * @returns {PointerContents} The contents this layer contributes to its parent.
   */
  private static classifyPointerContents(element: TemplateElement, passthrough: Set<TemplateElement>): PointerContents {
    const children = element.children.map((child) => this.classifyPointerContents(child, passthrough));
    if ("data-figma-instance" in element.attributes) return "instance";
    const interactive = Object.keys(element.attributes).some(
      (name) => name.startsWith("on") || name === "role" || name === "tabindex" || name === "contenteditable",
    );
    if (
      !containerTags.has(element.tag) ||
      interactive ||
      element.content ||
      element.text ||
      element.styles["pointer-events"] !== undefined ||
      children.includes("other")
    )
      return "other";

    if (children.includes("instance")) {
      element.styles["pointer-events"] = "none";
      passthrough.add(element);
      return "instance";
    }
    return Object.keys(element.styles).some((property) => paintedProperty.test(property)) ? "other" : "empty";
  }

  /**
   * Restores child hit testing only across parser-generated transparent containers.
   * @param {TemplateElement} element - The current layer.
   * @param {Set<TemplateElement>} passthrough - Containers assigned pointer transparency.
   * @param {PointerState | undefined} inherited - The parent pointer behavior.
   * @returns {void}
   */
  private static restoreInstancePointers(
    element: TemplateElement,
    passthrough: Set<TemplateElement>,
    inherited?: PointerState,
  ): void {
    const pointerEvents = element.styles["pointer-events"];
    let state: PointerState | undefined;
    if (passthrough.has(element)) state = inherited === "disabled" ? inherited : "container";
    else if (pointerEvents === "none") state = "disabled";
    else if (pointerEvents === undefined) state = inherited;

    if (state === "container" && "data-figma-instance" in element.attributes) {
      element.styles["pointer-events"] = "auto";
      state = undefined;
    }
    for (const child of element.children) this.restoreInstancePointers(child, passthrough, state);
  }
}
