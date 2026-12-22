import { readFileSync, readdirSync } from "node:fs";
import { extname, relative, resolve } from "node:path";
import { RolldownMagicString } from "rolldown";
import type { InputOption, Plugin } from "rolldown" with { "resolution-mode": "import" };
import type { ComponentAliases, FigmaticComponentsOptions } from "./types/rolldown";
import { collectTokenDependencies, compactCss, createCssPropertyMap } from "./rolldown/css";
import { emitComponentDeclarations } from "./rolldown/declarations";
import {
  componentIdentifiers,
  declareComponentIdentifiers,
  readComponentIdentifiers,
  reverseComponentAliases,
} from "./rolldown/identifiers";
import { collectAttributes, componentEdits, createAliases } from "./rolldown/source";

export type { FigmaticBuildIdentifiers, FigmaticComponentsOptions } from "./types/rolldown";

const componentRuntime = "@mcastiello/figmatic-html-plugin/component";
const virtualRuntime = "\0figmatic:component";
const componentMarker = ".innerHTML = /* language=HTML */";
const tokensName = "tokens.css";

/**
 * Compiles the HTML plugin's generated sources into a package of compact custom elements.
 * @param {FigmaticComponentsOptions} options Location of the generated sources and size reporting options.
 * @returns {Plugin} Rolldown plugin that supplies entries and transforms their shared assets.
 */
export function figmaticComponents({
  componentsDir,
  packageName,
  log = console.log,
}: FigmaticComponentsOptions): Plugin {
  let directory: string;
  let entries: Map<string, string>;
  let runtime: string;
  let aliases: ComponentAliases;
  let reversedAliases: ComponentAliases;
  let tokenDependencies: ReadonlyMap<string, ReadonlySet<string>>;
  const componentNames = new Map<string, ReturnType<typeof readComponentIdentifiers>>();
  const optimizedSources = new Map<string, string>();

  return {
    name: "figmatic-components",
    /**
     * Adds one named input for each generated component.
     * @param {InputOptions} options Incoming Rolldown settings.
     * @returns {InputOptions} Settings with the generated entries.
     */
    options(options) {
      directory = resolve(options.cwd ?? process.cwd(), componentsDir);
      entries = discoverComponents(directory);
      if (entries.size === 0) this.error("No generated Figmatic components found in " + directory);
      return { ...options, input: componentInputs(options.input, entries) };
    },
    /**
     * Assigns aliases across the build and emits the associated stylesheet.
     * @returns {Promise<void>}
     */
    async buildStart() {
      optimizedSources.clear();
      componentNames.clear();
      const firstEntry = entries.keys().next().value!;
      const resolved = await this.resolve(componentRuntime, firstEntry, { skipSelf: true });
      if (!resolved || resolved.external)
        this.error("The Figmatic component runtime must be bundled: " + componentRuntime);
      runtime = resolved.id;
      const runtimeSource = readFileSync(runtime, "utf8");
      const tokensPath = resolve(directory, tokensName);
      const tokens = readFileSync(tokensPath, "utf8");
      const sources = [...entries.keys()].map((file) => {
        const source = readFileSync(file, "utf8");
        componentNames.set(file, readComponentIdentifiers(source));
        return source;
      });
      const enumValues = Array.from(componentNames.values()).flatMap(({ enumValues }) => [...enumValues]);
      const cssSources = [tokens, runtimeSource, ...sources];

      aliases = {
        attributes: createAliases(collectAttributes(cssSources), "data-f"),
        customProperties: createCssPropertyMap(cssSources),
        enumValues: createAliases(enumValues, "e"),
      };
      const stylesheet = compactCss(tokens, aliases.customProperties, aliases.attributes);
      tokenDependencies = collectTokenDependencies(stylesheet);
      reversedAliases = reverseComponentAliases(aliases);
      this.addWatchFile(directory);
      this.addWatchFile(tokensPath);
      this.emitFile({ type: "asset", fileName: tokensName, originalFileName: tokensPath, source: stylesheet });
    },
    /**
     * Routes generated components to the shared runtime configured for this build.
     * @param {string} source Requested module specifier.
     * @param {string | undefined} importer Requesting module path.
     * @returns {string | undefined} Shared runtime ID when the import belongs to this build.
     */
    resolveId(source, importer) {
      if (source === componentRuntime && importer && entries.has(normalizePath(importer))) return virtualRuntime;
    },
    /**
     * Selects compact host classes before generated elements are registered.
     * @param {string} id Module to load.
     * @returns {string | undefined} JavaScript for the configured runtime entry.
     */
    load(id) {
      if (id !== virtualRuntime) return;
      const specifier = JSON.stringify(normalizePath(runtime));
      return `export * from ${specifier};
import { configureCompactVariantClasses } from ${specifier};
configureCompactVariantClasses();`;
    },
    /**
     * Compiles the embedded markup and styles and rewrites identifiers in the source.
     * @param {string} source Original module text.
     * @param {string} id Module file path.
     * @returns {SourceDescription | undefined} Edited source and its sourcemap.
     */
    transform(source, id) {
      const path = normalizePath(id);
      const isEntry = entries.has(path);
      if (!isEntry && id !== runtime) return;
      const ast = this.parse(source, { lang: id.endsWith(".ts") ? "ts" : "js" });
      const optimized = optimizeModule(source, ast, aliases);
      if (isEntry) optimizedSources.set(path, optimized?.code ?? source);
      return optimized;
    },
    /**
     * Emits declarations and optional identifier files beside the JavaScript entries and reports their sizes.
     * @param {NormalizedOutputOptions} _options Settings of the current output.
     * @param {OutputBundle} bundle Completed files grouped by output path.
     * @returns {void}
     */
    generateBundle(_options, bundle) {
      const outputNames = new Map<string, string>();
      const sizes = Object.values(bundle).flatMap((file) => {
        if (file.type !== "chunk" || !file.isEntry || !file.facadeModuleId) return [];
        const source = normalizePath(file.facadeModuleId);
        const name = entries.get(source);
        if (!name) return [];
        outputNames.set(source, file.fileName);
        const identifiers = componentIdentifiers(
          optimizedSources.get(source)!,
          componentNames.get(source)!,
          reversedAliases,
          tokenDependencies,
        );
        const extension = extname(file.fileName);
        const identifierFile = file.fileName.slice(0, file.fileName.length - extension.length) + ".id";
        this.emitFile({
          type: "asset",
          fileName: identifierFile + ".json",
          source: JSON.stringify(identifiers) + "\n",
        });
        this.emitFile({
          type: "asset",
          fileName: identifierFile + ".d.ts",
          source: declareComponentIdentifiers(identifiers),
        });
        const importPath = packageName ? packageName + "/" + name : name;
        return [importPath + "  " + Buffer.byteLength(file.code) + " B"];
      });
      const declarations = emitComponentDeclarations(optimizedSources, outputNames, runtime);
      for (const [fileName, source] of declarations) this.emitFile({ type: "asset", fileName, source });
      log(["Figmatic component sizes", ...sizes.sort()].join("\n"));
    },
  };
}

/**
 * Compacts generated templates for previews that use the exported source identifiers.
 * @returns {Plugin} Rolldown or Vite plugin for generated component modules.
 */
export function figmaticTemplates(): Plugin {
  const aliases: ComponentAliases = { attributes: new Map(), customProperties: new Map(), enumValues: new Map() };
  return {
    name: "figmatic-templates",
    /**
     * Compiles the embedded HTML and CSS in generated TypeScript modules.
     * @param {string} source Generated module text.
     * @param {string} id Module file path.
     * @returns {{code: string, map: string} | undefined} Edited source and its sourcemap.
     */
    transform(source, id) {
      if (!id.endsWith(".ts") || !source.includes(componentMarker)) return;
      return optimizeModule(source, this.parse(source, { lang: "ts" }), aliases);
    },
  };
}

/**
 * Applies the HTML, CSS, and identifier edits from the component module parser.
 * @param {string} source Original module text.
 * @param {unknown} ast Parsed JavaScript or TypeScript module.
 * @param {ComponentAliases} aliases Identifier mappings used for the build.
 * @returns {{code: string, map: string} | undefined} Edited source and its sourcemap.
 */
function optimizeModule(
  source: string,
  ast: unknown,
  aliases: ComponentAliases,
): { code: string; map: string } | undefined {
  const edits = componentEdits(source, ast, aliases);
  if (!edits.length) return;
  const code = new RolldownMagicString(source);
  for (const edit of edits) code.overwrite(edit.start, edit.end, edit.code);
  return { code: code.toString(), map: code.generateMap({ hires: "boundary" }).toString() };
}

/**
 * Finds generated TypeScript modules and assigns stable entry names using their page folders.
 * @param {string} directory Absolute path to the export directory.
 * @returns {Map<string, string>} Source paths and package-relative entry names.
 */
function discoverComponents(directory: string): Map<string, string> {
  const entries = new Map<string, string>();
  const files = readdirSync(directory, { recursive: true, withFileTypes: true });
  for (const file of files) {
    if (!file.isFile() || extname(file.name) !== ".ts" || file.name.endsWith(".d.ts")) continue;
    const path = resolve(file.parentPath, file.name);
    if (!readFileSync(path, "utf8").includes(componentMarker)) continue;
    entries.set(normalizePath(path), normalizePath(relative(directory, path).slice(0, -3)));
  }
  return entries;
}

/**
 * Combines explicit Rolldown inputs with the discovered public component entries.
 * @param {InputOption | undefined} input Existing entry points for the build.
 * @param {ReadonlyMap<string, string>} entries Generated component paths and their entry names.
 * @returns {Record<string, string>} All named entries.
 */
function componentInputs(input: InputOption | undefined, entries: ReadonlyMap<string, string>): Record<string, string> {
  const explicit =
    typeof input === "string" || Array.isArray(input)
      ? Object.fromEntries(
          [input].flat().map((entry) => [
            entry
              .split(/[\\/]/)
              .at(-1)!
              .replace(/\.[^.]+$/, ""),
            entry,
          ]),
        )
      : (input ?? {});
  return { ...explicit, ...Object.fromEntries(Array.from(entries, ([file, name]) => [name, file])) };
}

/**
 * Uses portable slash-separated paths for Rolldown source IDs and package subpaths.
 * @param {string} path File or module path.
 * @returns {string} Portable module path.
 */
function normalizePath(path: string): string {
  return path.replaceAll("\\", "/");
}
