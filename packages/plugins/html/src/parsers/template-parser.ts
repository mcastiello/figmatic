import { isTypedNode, NodeType, type FigmaNode, type InstanceNode } from "@mcastiello/figmatic";
import type { TemplateElement, ParsedNodeLookup, InstanceTag, StyleTokenReferences } from "../types";
import { InstanceParser } from "../nodes/instance-parser";
import { NativeInputParser } from "../nodes/native-input-parser";
import { NodeParser } from "../nodes/node-parser";
import { TextParser } from "../nodes/text-parser";
import { VectorParser } from "../nodes/vector-parser";

type InstanceDescriptionLookup = (node: InstanceNode, insideSnapshot?: boolean) => InstanceTag;
type TemplateOptions = {
  input?: boolean;
  styleTokens?: StyleTokenReferences;
  instancePaintLayers?: ReadonlySet<string>;
  instanceStyleLayers?: ReadonlySet<string>;
  graphics?: ReadonlyMap<string, TemplateElement>;
};

/**
 * Composes each variant from the registered node parsers.
 */
export class TemplateParser {
  /**
   * Assembles a component variant from the layers produced by the HTML parsers.
   * @param {FigmaNode} root - The component variant to render.
   * @param {ParsedNodeLookup} getParsedNode - Resolves parser output by Figma node ID.
   * @param {InstanceDescriptionLookup} describeInstance - Resolves a mounted component's tag and bindings.
   * @param {TemplateOptions} options - The token, input, and markup context for the variant.
   * @returns {TemplateElement | undefined} The composed template, when the root can be rendered.
   */
  static parse(
    root: FigmaNode,
    getParsedNode: ParsedNodeLookup,
    describeInstance: InstanceDescriptionLookup,
    options: TemplateOptions = {},
  ): TemplateElement | undefined {
    const { styleTokens } = options;
    const input = options.input ? NativeInputParser.describe(root) : undefined;

    /**
     * Resolves the final styles for editable text layers.
     * @param {FigmaNode} node - The layer whose style is requested.
     * @returns {Record<string, string>} The authored styles and saved style references.
     */
    const getStyles = (node: FigmaNode): Record<string, string> =>
      NodeParser.renderRules(node, getParsedNode(node.id)?.definition, styleTokens);

    /**
     * Traverses a component and delegates each layer's template to its parser.
     * @param {FigmaNode} node - The current Figma layer.
     * @param {FigmaNode | undefined} parent - The rendering parent that provides layout context.
     * @param {boolean} insideSnapshot - Whether this layer is inside a fallback instance snapshot.
     * @returns {TemplateElement | undefined} The rendered layer if it participates in the template.
     */
    const build = (node: FigmaNode, parent?: FigmaNode, insideSnapshot = false): TemplateElement | undefined => {
      const renderable = NodeParser.isRenderable(node);
      const instanceStyle = options.instanceStyleLayers?.has(node.id);
      if ((!renderable && !instanceStyle) || (input?.placeholder && node === input.value)) return;

      const parsed = getParsedNode(node.id)?.definition;
      const graphic = options.graphics?.get(node.id);
      const instancePaint = options.instancePaintLayers?.has(node.id);
      const { element, placement } = NodeParser.renderLayer(node, parent, parsed, {
        renderable,
        graphic: Boolean(graphic),
        instanceStyle,
        instancePaint,
        styleTokens,
      });

      if (isTypedNode(node, NodeType.Instance)) {
        const instance = insideSnapshot ? describeInstance(node, true) : describeInstance(node);
        return InstanceParser.renderInstance(node, element, instance, {
          styles: placement,
          visible: renderable,
          insideSnapshot,
          renderChild: (child) => build(child, node, true),
        });
      }

      if (node === root && isTypedNode(node, NodeType.Component)) NodeParser.applyComponentSizing(element);
      if (graphic) return NodeParser.renderGraphic(element, graphic, renderable);
      const vector = VectorParser.renderVector(element, parsed, { instancePaint, instanceStyle, styleTokens });
      if (vector) return vector;

      if (isTypedNode(node, NodeType.Text)) {
        TextParser.renderText(element, node, parsed, styleTokens);
        if (input?.anchor === node) return NativeInputParser.renderAnchor(input, element, getStyles);
        if (input?.labelLayer === node) element.attributes["data-figma-input-label"] = "";
      }
      element.children = node.children
        .map((child) => build(child, node, insideSnapshot))
        .filter((child) => child !== undefined);
      if (node === root && input && !input.anchor) {
        element.children.push(NativeInputParser.renderEmpty(input));
      }
      return element;
    };

    const template = build(root);
    if (template) NodeParser.applyPointerDefaults(template);
    return template;
  }
}
