import { Parser, type NodesMap, type ParsedComponent } from "@mcastiello/figmatic";
import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";
import type { ParsedStory, StoryNodeType } from "../types";
import { StorybookModuleParser } from "./storybook-module-parser";

export class StorybookComponentParser<Type extends StoryNodeType> extends Parser<Type> {
  readonly #structuralParser: Parser<Type>;
  readonly #moduleParser = new StorybookModuleParser();

  /**
   * Create a Storybook parser with the matching HTML structural parser.
   *
   * @param {Parser<Type>} structuralParser Shared layout parser for this Figma node type.
   */
  constructor(structuralParser: Parser<Type>) {
    super();
    this.#structuralParser = structuralParser;
  }

  /**
   * Parse the node structure used by both the generated component and its stories.
   *
   * @param {Node} node Figma component or component set.
   * @returns {Promise<ParsedComponent>} Structural markup and styles.
   */
  override parse<Node extends NodesMap[Type]>(node: Node): Promise<ParsedComponent> {
    return this.#structuralParser.parse(node);
  }

  /**
   * Prepare the Storybook source sections after component and instance IDs are resolved.
   *
   * @param {HtmlComponentDescription} description Shared description of the generated component.
   * @returns {ParsedStory} Parsed Storybook source sections.
   */
  prepare(description: HtmlComponentDescription): ParsedStory {
    return this.#moduleParser.parse(description);
  }
}
