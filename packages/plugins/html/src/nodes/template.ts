import {
  isTypedNode,
  NodeType,
  type FigmaNode,
  type InstanceNode,
  type ParsedNode,
  type TextNode,
} from "@mcastiello/figmatic";
import { getNodePlacement, getNodeRules } from "../utils";
import { tokenModes, visibilityTokenReference } from "./tokens";

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

type TextLayer = { node: TextNode; parent?: FigmaNode };

const isPlaceholder = ({ node }: TextLayer): boolean =>
  /(^|[^a-z])placeholder([^a-z]|$)/i.test(node.name ?? "") || /^placeholder(?: text)?$/i.test(node.content.trim());

const isLabel = ({ node }: TextLayer): boolean => /(^|[^a-z])label([^a-z]|$)/i.test(node.name ?? "");
const isSupplemental = (layer: TextLayer): boolean =>
  isLabel(layer) ||
  /(^|[^a-z])(caption|helper|description|prefix|suffix|counter|error)([^a-z]|$)/i.test(layer.node.name ?? "");

const isValue = ({ node }: TextLayer): boolean =>
  /^(?:input(?:[\s_-]+(?:text|value))?|text|(?:typed|entered|filled)[\s_-]+text|value)$/i.test(node.name?.trim() ?? "");

function getInputLayers(root: FigmaNode) {
  const layers: TextLayer[] = [];
  const visit = (node: FigmaNode, parent?: FigmaNode): void => {
    if (isTypedNode(node, NodeType.Text)) {
      layers.push({ node, parent });
    } else if (node.type !== NodeType.Instance && node.definition.visible !== false) {
      node.children.forEach((child) => visit(child, node));
    }
  };
  visit(root);

  const visible = layers.filter(({ node }) => node.definition.visible !== false);
  const placeholder = visible.find(isPlaceholder);
  const candidates = visible.filter((layer) => !isPlaceholder(layer) && !isSupplemental(layer));
  const siblings = placeholder ? candidates.filter((layer) => layer.parent === placeholder.parent) : [];
  const value = siblings.find(isValue) ?? siblings[0] ?? candidates.find(isValue) ?? candidates[0];
  const typingStyle = value ?? layers.find((layer) => layer.parent === placeholder?.parent && isValue(layer));
  return {
    anchor: (placeholder ?? value)?.node,
    placeholder: placeholder?.node,
    value: value?.node,
    typography: (typingStyle ?? placeholder)?.node,
    label: visible.find(isLabel)?.node.content.trim() || placeholder?.node.content.trim() || "Input",
  };
}

const inputReset: Record<string, string> = {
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

const isTypography = (property: string): boolean =>
  /^(?:font(?:-|$)|color$|line-height$|letter-spacing$|text-(?:align|decoration|indent|shadow|transform)$)/.test(
    property,
  );

export type TemplateText = {
  label: string;
  value: string;
  target: "text" | "placeholder" | "value";
  nodeId?: string;
};

export type TemplateElement = {
  key: string;
  tag: string;
  attributes: Record<string, string>;
  styles: Record<string, string>;
  content: string;
  children: TemplateElement[];
  text?: TemplateText;
  instanceNodeId?: string;
  placeholderStyles?: Record<string, string>;
};

export function buildTemplate(
  node: FigmaNode,
  getParsedNode: (id: string) => ParsedNode | undefined,
  describeInstance: (node: InstanceNode) => { tag: string; attributes: Record<string, string> },
  options: { input?: boolean } = {},
): TemplateElement | undefined {
  const input = options.input ? getInputLayers(node) : undefined;
  const getStyleRules = (node: FigmaNode) => getParsedNode(node.id)?.definition.styles.rules ?? getNodeRules(node);

  const buildInput = (
    input: ReturnType<typeof getInputLayers>,
    layout: Record<string, string>,
    attributes: Record<string, string> = {},
  ): TemplateElement => {
    const typography = input.typography
      ? Object.fromEntries(
          Object.entries(getStyleRules(input.typography)).filter(([property]) => isTypography(property)),
        )
      : {};
    const inputAttributes = {
      ...attributes,
      type: "text",
      "data-figma-input": "",
      "aria-label": input.label,
    };
    const target = input.placeholder ? "placeholder" : "value";
    const layer = input.placeholder ?? input.value;
    const value = layer?.content ?? "";

    const element: TemplateElement = {
      key: "native-input",
      tag: "input",
      attributes: { ...inputAttributes, [target]: value },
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
      element.placeholderStyles = {
        opacity: "1",
        ...Object.fromEntries(
          Object.entries(getStyleRules(input.placeholder)).filter(
            ([property]) => isTypography(property) || property === "opacity",
          ),
        ),
      };
    }
    return element;
  };

  const root = node;
  const build = (node: FigmaNode, parent?: FigmaNode): TemplateElement | undefined => {
    const hidden =
      node.definition.visible === false && !visibilityTokenReference(node.definition.boundVariables?.visible?.id);
    if (hidden || (input?.placeholder && node === input.value)) {
      return;
    }

    const parsed = getParsedNode(node.id)?.definition;
    const attributes = { ...parsed?.markup.attributes };
    delete attributes.style;
    const modes = tokenModes(node.definition.explicitVariableModes);
    if (modes) attributes["data-figma-modes"] = modes;

    const key = JSON.stringify([node.type, node.name ?? ""]);
    const nodeRules = parsed?.styles.rules ?? getNodeRules(node);
    const placement = parent ? getNodePlacement(node, parent) : {};
    if (input && input.anchor === node) {
      const layout = Object.fromEntries(
        Object.entries(nodeRules).filter(([property]) => !isTypography(property) && property !== "opacity"),
      );
      return buildInput(input, { ...layout, ...placement }, attributes);
    }

    const styles = { ...nodeRules, ...placement };
    if (isTypedNode(node, NodeType.Instance)) {
      const instance = describeInstance(node);
      return {
        key,
        tag: instance.tag,
        attributes: { ...attributes, ...instance.attributes },
        styles,
        content: "",
        children: [],
        instanceNodeId: node.id,
      };
    }

    const textNode = isTypedNode(node, NodeType.Text) ? node : undefined;
    const tag = parsed?.markup.tag || (textNode ? "span" : "div");
    const vector = parsed?.code?.vector?.[0];
    if (vector) {
      const svg = JSON.parse(vector) as TemplateElement;
      return { key, tag, attributes, styles, content: "", children: [svg] };
    }

    const value = parsed?.markup.content ?? textNode?.content ?? "";
    const content = escapeHtml(value);
    const children = node.children.map((child) => build(child, node)).filter((child) => child !== undefined);
    if (node === root && input && !input.anchor) children.push(buildInput(input, { width: "100%" }));

    const element: TemplateElement = { key, tag, attributes, styles, content, children };
    if (textNode) element.text = { label: textNode.name?.trim() || "Text", value, target: "text", nodeId: textNode.id };
    return element;
  };

  return build(node);
}
