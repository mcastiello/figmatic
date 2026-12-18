import type { ExportedElement, ExportPlugin, FigmaComponent } from "@mcastiello/figmatic";
import { HtmlPlugin, HtmlProcessor } from "@mcastiello/figmatic-html-plugin";
import { generateStories } from "./stories";

class StorybookProcessor extends HtmlProcessor {
  override async generateComponent(definition: FigmaComponent): Promise<ExportedElement> {
    return generateStories(this.describeComponent(definition));
  }
}

export const HtmlStorybookPlugin: ExportPlugin = {
  parsers: HtmlPlugin.parsers,
  processor: new StorybookProcessor(),
};
