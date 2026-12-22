import type { ParsedComponent } from "../../types";
import { ParsedNodesCollection } from "../utilities/maps";

export class ParsedNode {
  private readonly data: ParsedComponent;
  private readonly childrenIds: string[];

  /**
   * Stores a plugin's parsed output and the IDs of its children.
   * @param {ParsedComponent} data Parser output for this node.
   * @param {string[]} childrenIds Child node IDs in document order.
   */
  constructor(data: ParsedComponent, childrenIds: string[]) {
    this.data = data;
    this.childrenIds = childrenIds;
  }

  /**
   * Resolves the parsed children available in the active export.
   * @returns {ParsedNode[]} Parsed children in document order.
   */
  get children(): ParsedNode[] {
    return this.childrenIds.map((id) => ParsedNodesCollection.get(id)).filter((data): data is ParsedNode => !!data);
  }

  /**
   * Reads the style name assigned by the plugin.
   * @returns {string} Parsed style name.
   */
  get name(): string {
    return this.data.styles.name;
  }

  /**
   * Reads the markup, styles, and code for this node.
   * @returns {ParsedComponent} Parser output for this node.
   */
  get definition(): ParsedComponent {
    return this.data;
  }
}
