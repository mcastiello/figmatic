import {
  ExportFormat,
  Figmatic,
  NodeStyles,
  NodeStylesCollection,
  Processor,
  StyleType,
  type DownloadedGraphics,
  type ExportedElement,
  type FigmaComponent,
  type FigmaNode,
  type TypeStyle,
} from "@mcastiello/figmatic";
import type { HtmlExportOptions, HtmlComponentDescription, HtmlAssemblyParsers } from "./types";
import { generateComponent } from "./component-generator";
import { ComponentRegistry } from "./component-registry";
import { GraphicExportParser } from "./parsers/graphic-export-parser";
import { TextParser } from "./nodes/text-parser";
import { generateTokens } from "./utils/tokens";

const componentGraphics = new WeakMap<object, Map<string, Promise<DownloadedGraphics>>>();

/**
 * Loads document-wide assets and hands parsed output to the HTML module renderer.
 */
export class HtmlProcessor extends Processor {
  #registry: ComponentRegistry;
  readonly #packageJsonImport: string | undefined;
  readonly #tokenThemeCollection: string | undefined;

  /**
   * Configures an HTML export with its node parsers.
   * @param {HtmlExportOptions} options Generated module, variant, and token settings.
   * @param {HtmlAssemblyParsers | undefined} parsers Active plugin parsers for module assembly.
   */
  constructor(
    { packageJsonImport, tagPrefix, tokenThemeCollection, variantSeparator, defaultVariant }: HtmlExportOptions = {},
    private readonly parsers?: HtmlAssemblyParsers,
  ) {
    super();
    this.#packageJsonImport = packageJsonImport;
    this.#tokenThemeCollection = tokenThemeCollection;
    this.#registry = this.#createRegistry(variantSeparator, defaultVariant, tagPrefix);
  }

  /**
   * Generates the shared token stylesheet and prepares assets used by the parsers.
   * @returns {Promise<ExportedElement>} CSS token stylesheet.
   */
  async generateTokens(): Promise<ExportedElement> {
    const name = "tokens.css";
    this.log(`Started generating ${name}`);
    const { defaultVariant, tagPrefix, variantSeparator } = this.#registry;
    const registry = this.#createRegistry(variantSeparator, defaultVariant, tagPrefix);
    this.#registry = registry;
    const content = generateTokens(registry.styleTokens, this.#tokenThemeCollection);
    const file = Figmatic.fileData;
    if (file) await this.#prepareAssets(registry, file);
    this.log(`Completed generating ${name}`);
    return { name, content };
  }

  /**
   * Generates a shared CSS snippet for each supported saved text style.
   * @returns {Promise<ExportedElement[]>} Shared style snippets.
   */
  async generateStyles(): Promise<ExportedElement[]> {
    const exported: ExportedElement[] = [];
    for (const style of NodeStylesCollection.values()) {
      if (style.styleType !== StyleType.Text) continue;
      const definition = NodeStyles.get(style.id);
      if (!definition) continue;
      const parsed = TextParser.parseSavedStyle(style.name, definition as TypeStyle);
      const properties = Object.entries(parsed.styles.rules);
      if (!properties.length) continue;

      this.log(`Started generating shared style "${style.name}"`);
      const name = parsed.styles.name;
      const rules = properties.map(([key, value]) => `    ${key}: ${value};`);
      const content = /* language=HTML */ `<style id="${name}">
  .${name} {
${rules.join("\n")}
  }
</style>`;
      exported.push({ name, content });
      this.log(`Completed generating shared style "${style.name}"`);
    }
    return exported;
  }

  /**
   * Checks whether a component parser prepared a visible template.
   * @param {FigmaComponent} definition Component to check.
   * @returns {boolean} Whether the export should emit a module.
   */
  override shouldExportComponent(definition: FigmaComponent): boolean {
    return Boolean(this.#registry.prepare(definition, (id) => this.getParsedNode(id)).template.html);
  }

  /**
   * Generates the TypeScript module for a parsed Web Component.
   * @param {FigmaComponent} definition Component to export.
   * @returns {Promise<ExportedElement>} Generated module.
   */
  async generateComponent(definition: FigmaComponent): Promise<ExportedElement> {
    const { name } = definition.definition;
    this.log(`Started generating component "${name}"`);
    const parsed = this.#registry
      .parserFor(definition)
      .parseModule(definition, this.#registry, (id) => this.getParsedNode(id), this.#packageJsonImport);
    const exported = generateComponent(parsed);
    this.log(`Completed generating component "${name}"`);
    return exported;
  }

  /**
   * Reads story metadata from the same parsed template as the HTML module.
   * @param {FigmaComponent} definition Component to describe.
   * @returns {HtmlComponentDescription} Mounted text and instance slots and authored variants.
   */
  protected describeComponent(definition: FigmaComponent): HtmlComponentDescription {
    const parser = this.#registry.parserFor(definition);
    return parser.describe(definition, this.#registry, (id) => this.getParsedNode(id));
  }

  /**
   * Prepares graphics, raster fills, and instance styles used during node composition.
   * @param {ComponentRegistry} registry Export state to populate.
   * @param {NonNullable<typeof Figmatic.fileData>} file Loaded Figma document.
   * @returns {Promise<void>}
   */
  async #prepareAssets(registry: ComponentRegistry, file: NonNullable<typeof Figmatic.fileData>): Promise<void> {
    const candidates = GraphicExportParser.candidates(file, (node) => registry.hasInteractiveContent(node));
    if (candidates.length) {
      const graphics = await this.#downloadGraphics(
        file,
        candidates.map(({ node }) => node),
      );
      for (const { node, scope } of candidates) {
        const source = graphics[node.id];
        const graphic = source && GraphicExportParser.prepare(source, node, registry.styleTokens, scope);
        if (!graphic) continue;
        registry.graphics.set(node.id, graphic);
        for (const { sourceId, attribute } of GraphicExportParser.fillBindings(graphic)) {
          const attributes = registry.graphicFillAttributes.get(sourceId) ?? new Set<string>();
          attributes.add(attribute);
          registry.graphicFillAttributes.set(sourceId, attributes);
        }
      }
    }
    registry.imageFills = await Figmatic.downloadImageFills();
    registry.prepareInstanceStyles((id) => this.getParsedNode(id), this.#tokenThemeCollection);
  }

  /**
   * Shares SVG downloads across exports requesting the same nodes from a loaded file.
   * @param {NonNullable<typeof Figmatic.fileData>} file Loaded Figma document.
   * @param {FigmaNode[]} nodes Layers with graphic export settings.
   * @returns {Promise<DownloadedGraphics>} Downloaded SVG sources by node ID.
   */
  #downloadGraphics(file: NonNullable<typeof Figmatic.fileData>, nodes: FigmaNode[]): Promise<DownloadedGraphics> {
    const key = JSON.stringify(nodes.map(({ id }) => id).sort());
    const downloads = componentGraphics.get(file) ?? new Map<string, Promise<DownloadedGraphics>>();
    componentGraphics.set(file, downloads);

    const pending = downloads.get(key);
    if (pending) return pending;

    const download = Figmatic.downloadGraphics(nodes, ExportFormat.SVG, 1, { svgIncludeNodeId: true }).then(
      (graphics) => {
        if (!Object.keys(graphics).length) downloads.delete(key);
        return graphics;
      },
      (error) => {
        downloads.delete(key);
        throw error;
      },
    );
    downloads.set(key, download);
    return download;
  }

  /**
   * Creates fresh document-wide export state.
   * @param {string | undefined} variantSeparator Separator for authored variant values.
   * @param {string | undefined} defaultVariant Preferred baseline variant.
   * @param {string | undefined} tagPrefix Prefix for component tags.
   * @returns {ComponentRegistry} New document export registry.
   */
  #createRegistry(variantSeparator?: string, defaultVariant?: string, tagPrefix?: string): ComponentRegistry {
    return new ComponentRegistry(
      variantSeparator,
      defaultVariant,
      tagPrefix,
      (id) => this.getParsedNode(id),
      this.parsers,
    );
  }
}
