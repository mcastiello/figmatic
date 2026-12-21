import { type ExportedElement, FigmaticSeverity } from "../../types";
import type { ParsedNode } from "./parsed-node";
import type { FigmaComponent } from "./component";
import { Logger } from "../utilities/log";
import { ParsedNodesCollection } from "../utilities/maps";

export abstract class Processor {
  /**
   * Prepares the document-wide token output.
   * @returns {Promise<ExportedElement>} Generated token file.
   */
  abstract generateTokens(): Promise<ExportedElement>;
  /**
   * Prepares styles shared by the generated components.
   * @returns {Promise<ExportedElement[]>} Shared style output.
   */
  abstract generateStyles(): Promise<ExportedElement[]>;
  /**
   * Generates one component from the registered node parsers' output.
   * @param {FigmaComponent} definition Component and its Figma variants.
   * @param {ExportedElement[]} sharedStyles Style output available to the plugin.
   * @returns {Promise<ExportedElement>} Generated component file.
   */
  abstract generateComponent(definition: FigmaComponent, sharedStyles: ExportedElement[]): Promise<ExportedElement>;
  /**
   * Checks whether a component produces output for this plugin.
   * @param {FigmaComponent} definition Component to check.
   * @returns {boolean} Whether to generate a file for the component.
   */
  shouldExportComponent?(definition: FigmaComponent): boolean;

  /**
   * Publishes an event from an export processor.
   * @param {string} message Event message.
   * @param {FigmaticSeverity} severity Event severity.
   * @param {unknown} data Optional event details.
   * @returns {void}
   */
  protected log(message: string, severity: FigmaticSeverity = FigmaticSeverity.Info, data?: unknown): void {
    Logger.log(message, severity, Date.now(), data);
  }
  /**
   * Looks up a node parsed by the active plugin.
   * @param {string} id Figma node ID.
   * @returns {ParsedNode | undefined} Node parser output when available.
   */
  protected getParsedNode(id: string): ParsedNode | undefined {
    return ParsedNodesCollection.get(id);
  }
}
