import { ExportFormat, FigmaticSeverity, type NodesMap, type ParsedComponent } from "../../types";
import { Logger } from "../utilities/log";
import { FigmaApi } from "../utilities/api";

export abstract class Parser<Type extends keyof NodesMap> {
  /**
   * Maps a Figma node into the registered plugin's markup, styles, and code.
   * @param {Node} node Figma node to parse.
   * @returns {Promise<ParsedComponent>} Plugin-specific node definition.
   */
  abstract parse<Node extends NodesMap[Type]>(node: Node): Promise<ParsedComponent>;
  /**
   * Publishes an event from a node parser.
   * @param {string} message Event message.
   * @param {FigmaticSeverity} severity Event severity.
   * @param {unknown} data Optional event details.
   * @returns {void}
   */
  protected log(message: string, severity: FigmaticSeverity = FigmaticSeverity.Info, data?: unknown): void {
    Logger.log(message, severity, Date.now(), data);
  }
}

export abstract class GraphicParser extends Parser<keyof NodesMap> {
  /**
   * Downloads the SVG export for a node.
   * @param {string} id Figma node ID.
   * @param {number} scale Figma export scale.
   * @returns {Promise<string | undefined>} SVG markup when available.
   */
  protected async getSvgData(id: string, scale = 1): Promise<string | undefined> {
    try {
      const exports = await FigmaApi.downloadGraphicNodes([id], ExportFormat.SVG, scale);
      const markup = Object.values(exports).shift();
      if (typeof markup === "string") {
        return markup;
      }
    } catch (error) {
      this.log(`Download of graphic node "${id}" failed`, FigmaticSeverity.Error, { error });
    }
  }

  /**
   * Downloads a raster export for a node.
   * @param {string} id Figma node ID.
   * @param {ExportFormat.JPG | ExportFormat.PNG} format Raster image format.
   * @param {number} scale Figma export scale.
   * @returns {Promise<ArrayBuffer | undefined>} Image bytes when available.
   */
  protected async getImageData(
    id: string,
    format: ExportFormat.JPG | ExportFormat.PNG,
    scale = 1,
  ): Promise<ArrayBuffer | undefined> {
    try {
      const exports = await FigmaApi.downloadGraphicNodes([id], format, scale);
      const data = Object.values(exports).shift();
      if (data instanceof ArrayBuffer) {
        return data;
      }
    } catch (error) {
      this.log(`Download of graphic node "${id}" failed`, FigmaticSeverity.Error, { error });
    }
  }
}
