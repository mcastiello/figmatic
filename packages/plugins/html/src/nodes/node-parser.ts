import { Parser, type NodesMap, type ParsedComponent } from "@mcastiello/figmatic";
import { getClassName, getNodeRules, getNodeStyles, className } from "../utils";

export class NodeParser<Type extends keyof NodesMap> extends Parser<Type> {
  async parse<Node extends NodesMap[Type]>(node: Node): Promise<ParsedComponent> {
    const name = getClassName(node);
    const styles = getNodeStyles(node.definition);
    const styleClasses = styles.map((style) => className(style.name));

    return {
      styles: {
        name,
        rules: getNodeRules(node),
      },
      markup: {
        tag: "div",
        attributes: {
          class: [name, ...styleClasses].join(" "),
        },
      },
    };
  }
}
