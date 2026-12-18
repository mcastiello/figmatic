import {
  type ExportedElement,
  type FigmaComponent,
  NodeStyles,
  NodeStylesCollection,
  Processor,
  StyleType,
  type TypeStyle,
} from "@mcastiello/figmatic";
import { className, parseTextStyles } from "../utils";
import {
  ComponentRegistry,
  defaultPackageJsonImport,
  describeComponent,
  generateComponent,
  type HtmlComponentDescription,
} from "./component-generator";
import { generateTokens } from "./tokens";

export type HtmlExportOptions = {
  /** The package.json import relative to each generated component module. */
  packageJsonImport?: string;
};

export class HtmlProcessor extends Processor {
  #registry = new ComponentRegistry();
  readonly #packageJsonImport: string;

  constructor({ packageJsonImport = defaultPackageJsonImport }: HtmlExportOptions = {}) {
    super();
    this.#packageJsonImport = packageJsonImport;
  }

  async generateTokens(): Promise<ExportedElement> {
    this.#registry = new ComponentRegistry();
    return { name: "tokens.css", content: generateTokens() };
  }

  async generateStyles(): Promise<ExportedElement[]> {
    return Array.from(NodeStylesCollection.values())
      .map((value) => {
        const name = className(value.name);
        const styles = NodeStyles.get(value.id);
        let nodeStyle: Map<string, string> = new Map();

        switch (value.styleType) {
          case StyleType.Text:
            if (styles) nodeStyle = parseTextStyles(styles as TypeStyle);
            break;
        }
        const rules: string[] = [];

        if (nodeStyle) {
          nodeStyle.forEach((value, key) => {
            rules.push(`    ${key}: ${value};`);
          });

          if (rules.length > 0) {
            return {
              name,
              content: [`<style id="${name}">`, `  .${name} {`, rules.join("\n"), "  }", "</style>"].join("\n"),
            };
          }
        }
      })
      .filter((value): value is ExportedElement => !!value);
  }

  async generateComponent(definition: FigmaComponent): Promise<ExportedElement> {
    return generateComponent(definition, this.#registry, (id) => this.getParsedNode(id), this.#packageJsonImport);
  }

  protected describeComponent(definition: FigmaComponent): HtmlComponentDescription {
    return describeComponent(definition, this.#registry, (id) => this.getParsedNode(id));
  }
}
