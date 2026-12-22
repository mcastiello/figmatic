import type { ExportedElement, ParsedComponent } from "@mcastiello/figmatic";
import { HtmlCode } from "./types";
import { joinHtmlCode, requireHtmlCode } from "./utils/html-code";

export { defaultPackageJsonImport } from "./parsers/component-module-parser";
export type { HtmlComponentDescription } from "./types";

/**
 * Renders the parser's code fragments into the shared Web Component module template.
 * @param {ParsedComponent} parsed Component module prepared by the parser.
 * @returns {ExportedElement} Generated TypeScript module.
 */
export function generateComponent(parsed: ParsedComponent): ExportedElement {
  const className = requireHtmlCode(parsed, HtmlCode.ClassName);
  const templateName = requireHtmlCode(parsed, HtmlCode.TemplateName);
  const stylesName = requireHtmlCode(parsed, HtmlCode.StylesName);
  const variantType = requireHtmlCode(parsed, HtmlCode.VariantType);
  const childType = requireHtmlCode(parsed, HtmlCode.ChildType);
  const runtimeClass = requireHtmlCode(parsed, HtmlCode.RuntimeClass);

  const content = /* language=TypeScript */ `${joinHtmlCode(parsed, HtmlCode.Imports)}
${joinHtmlCode(parsed, HtmlCode.Declarations)}const $name = ${requireHtmlCode(parsed, HtmlCode.TagName)};
const $version = ($manifest as { version?: string }).version?.trim() || "1";
const $tag = getComponentTag($name, $version);
${joinHtmlCode(parsed, HtmlCode.Locals)}
export const ${templateName}: HTMLTemplateElement = document.createElement("template");
${templateName}.innerHTML = /* language=HTML */ ${requireHtmlCode(parsed, HtmlCode.Html)};
export const ${stylesName} = /* language=CSS */ ${requireHtmlCode(parsed, HtmlCode.Css)};

${joinHtmlCode(parsed, HtmlCode.VariantOptions)}export class ${className} extends ${runtimeClass}<${variantType}, ${childType}> {
  static readonly NAME = $name;
  static readonly VERSION = $version;
  static readonly TAG = $tag;
  static readonly tagName = this.TAG;
${joinHtmlCode(parsed, HtmlCode.Attributes)}
  /**
   * Returns the versioned custom element tag for use in HTML templates.
   * @returns {string} Registered tag name.
   */
  static toString(): string {
    return this.TAG;
  }

  /**
   * Creates the component with its authored defaults.
   */
  constructor() {
${joinHtmlCode(parsed, HtmlCode.Defaults)}  }${joinHtmlCode(parsed, HtmlCode.InputMethods, "")}${joinHtmlCode(parsed, HtmlCode.TextMethods, "")}

  /**
   * Reads the shared template to clone when the element connects.
   * @returns {HTMLTemplateElement} Shared component template.
   */
  protected override get template(): HTMLTemplateElement {
    return ${templateName};
  }

  /**
   * Reads the shared stylesheet for this component.
   * @returns {string} Scoped component CSS.
   */
  protected override get styles(): string {
    return ${stylesName};
  }${joinHtmlCode(parsed, HtmlCode.VariantMethods, "")}
}

if (!customElements.get(${className}.TAG)) {
  customElements.define(${className}.TAG, ${className});
}
`;

  return { name: requireHtmlCode(parsed, HtmlCode.Module), content };
}
