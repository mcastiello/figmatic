import {
  NodesCollection,
  NodeType,
  type ExportedElement,
  type ExportPlugin,
  type FigmaComponent,
} from "@mcastiello/figmatic";
import { createHtmlParsers, HtmlProcessor, type HtmlExportOptions } from "@mcastiello/figmatic-html-plugin";
import { StorybookComponentParser } from "./parsers/storybook-parser";
import { assembleStories } from "./stories";
import type { StorybookParsers } from "./types";

class StorybookProcessor extends HtmlProcessor {
  readonly #storybookParsers: StorybookParsers;

  /**
   * Create a Storybook processor using the shared component layout pipeline.
   *
   * @param {HtmlExportOptions | undefined} options Component preparation options.
   * @param {StorybookParsers} storybookParsers Component parsers registered for this plugin.
   * @param {ReturnType<typeof createHtmlParsers>} structuralParsers This plugin's node layout parsers.
   */
  constructor(
    options: HtmlExportOptions | undefined,
    storybookParsers: StorybookParsers,
    structuralParsers: ReturnType<typeof createHtmlParsers>,
  ) {
    super(options, structuralParsers);
    this.#storybookParsers = storybookParsers;
  }

  /**
   * Prepare and assemble the Storybook module for a loaded component.
   *
   * @param {FigmaComponent} definition Component or component set to export.
   * @returns {Promise<ExportedElement>} Generated Storybook module.
   */
  override async generateComponent(definition: FigmaComponent): Promise<ExportedElement> {
    const { name, nodeId } = definition.definition;
    this.log(`Started generating stories for "${name}"`);
    const nodeType = NodesCollection.get(nodeId)?.type;
    const parser =
      this.#storybookParsers[nodeType === NodeType.ComponentSet ? NodeType.ComponentSet : NodeType.Component];
    const parsed = parser.prepare(this.describeComponent(definition));
    const exported = assembleStories(parsed);
    this.log(`Completed generating stories for "${name}"`);
    return exported;
  }
}

/**
 * Create a Storybook plugin with independent parser instances.
 *
 * @param {HtmlExportOptions} [options] Options shared with the HTML component export.
 * @returns {ExportPlugin} Storybook processor and node parsers.
 */
export function createHtmlStorybookPlugin(options?: HtmlExportOptions): ExportPlugin {
  const structuralParsers = createHtmlParsers();
  const storybookParsers: StorybookParsers = {
    [NodeType.Component]: new StorybookComponentParser<NodeType.Component>(structuralParsers[NodeType.Component]),
    [NodeType.ComponentSet]: new StorybookComponentParser<NodeType.ComponentSet>(
      structuralParsers[NodeType.ComponentSet],
    ),
  };
  return {
    parsers: { ...structuralParsers, ...storybookParsers },
    processor: new StorybookProcessor(options, storybookParsers, structuralParsers),
  };
}

export const HtmlStorybookPlugin = createHtmlStorybookPlugin();

export { groupFigmaticVisuals } from "./utils";
