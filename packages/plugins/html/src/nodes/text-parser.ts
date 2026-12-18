import { FigmaticSeverity, NodeType, type ParsedComponent, type TextNode } from "@mcastiello/figmatic";
import { NodeParser } from "./node-parser";
import { visibilityTokenReference } from "./tokens";
import { getNodeTextStyles, getSolidPaintColor, parseTextStyles } from "../utils";

export class TextParser extends NodeParser<NodeType.Text> {
  async parse(node: TextNode): Promise<ParsedComponent> {
    const component = await super.parse(node);
    const style = { ...getNodeTextStyles(node.definition), ...node.definition.style };
    const bindings = node.definition.boundVariables;
    const rules = component.styles.rules;

    rules["white-space"] = "pre-wrap";
    for (const [key, value] of parseTextStyles(style, bindings)) {
      rules[key] = key === "display" ? (visibilityTokenReference(bindings?.visible?.id, value) ?? value) : value;
    }
    const textFill = getSolidPaintColor(style.fills, bindings?.textRangeFills ?? bindings?.fills);
    if (textFill && !rules.color) rules.color = textFill;

    component.markup.tag = "span";
    component.markup.content = node.content;

    this.log("Text Node Parsed", FigmaticSeverity.Debug, component);

    return component;
  }
}
