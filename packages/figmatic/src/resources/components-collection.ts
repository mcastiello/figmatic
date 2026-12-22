import { FigmaComponent } from "./parse/component";
import type { ExportPlugin } from "./parse";
import { type ExportedElement, FigmaticSeverity } from "../types";
import { Logger } from "./utilities/log";

class ComponentsCollectionMap extends Map<string, FigmaComponent> {
  private plugins: Map<string, ExportPlugin> = new Map();

  registerExportPlugin(plugin: ExportPlugin, name = "default") {
    this.plugins.set(name, plugin);
  }

  getPlugin(name: string): ExportPlugin | undefined {
    return this.plugins.get(name);
  }

  async generateExport(
    pluginName: string = "default",
    isCurrent: () => boolean = () => true,
  ): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    const plugin = this.plugins.get(pluginName);
    let sharedStyles: ExportedElement[] = [];

    if (plugin) {
      try {
        Logger.log(`Export tokens`, FigmaticSeverity.Debug);
        const exported = await plugin.processor.generateTokens();
        result[exported.name] = exported.content;
      } catch (error) {
        Logger.log(`Error while generating tokens`, FigmaticSeverity.Error, Date.now(), { error });
      }
      if (!isCurrent()) return {};
      try {
        Logger.log(`Export shared styles`, FigmaticSeverity.Debug);
        sharedStyles = await plugin.processor.generateStyles();
      } catch (error) {
        Logger.log(`Error while generating tokens`, FigmaticSeverity.Error, Date.now(), { error });
      }
      for (const component of this.values()) {
        if (!isCurrent()) return {};
        try {
          if (plugin.processor.shouldExportComponent?.(component) === false) continue;
          Logger.log(`Export component "${component.definition.name}"`, FigmaticSeverity.Debug);
          const exported = await plugin.processor.generateComponent(component, sharedStyles);
          result[exported.name] = exported.content;
        } catch (error) {
          Logger.log(
            `Error while exporting component "${component.definition.name}"`,
            FigmaticSeverity.Error,
            Date.now(),
            { error },
          );
        }
      }
    }

    return isCurrent() ? result : {};
  }
}

export const ComponentsCollection = new ComponentsCollectionMap();
