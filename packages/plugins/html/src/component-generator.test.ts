import { HtmlCode } from "./types";
import { execFileSync } from "node:child_process";
import { posix, resolve, sep } from "node:path";
import {
  ExportFormat,
  Figmatic,
  LayoutMode,
  NodeType,
  TextAlignHorizontal,
  TextAlignVertical,
  type ExportedElement,
  type ExportPlugin,
  type FigmaComponent,
} from "@mcastiello/figmatic";
import ts from "typescript";
import {
  escapeVariantAttributeValue,
  FigmaticComponent,
  FigmaticInputComponent,
  formatVariantAttributeValue,
  getComponentTag,
} from "./component";
import { createHtmlParsers, createHtmlPlugin, HtmlPlugin, HtmlProcessor, type HtmlComponentDescription } from "./index";
import { ComponentParser } from "./nodes/component-parser";

import { InstanceParser } from "./nodes/instance-parser";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
const defaultManifestImport = "../../../package.json";
const alias = (id: string) => ({ type: "VARIABLE_ALIAS", id });

type Manifest = { version?: string };

class InspectableHtmlProcessor extends HtmlProcessor {
  readonly descriptions = new Map<string, HtmlComponentDescription>();

  /**
   * Records the Storybook metadata alongside the generated module.
   * @param {FigmaComponent} definition The component or variant set being exported.
   * @returns {Promise<ExportedElement>} The generated HTML component module.
   */
  override async generateComponent(definition: FigmaComponent): Promise<ExportedElement> {
    const module = await super.generateComponent(definition);
    this.descriptions.set(module.name, this.describeComponent(definition));
    return module;
  }
}

type GeneratedInput = FigmaticInputComponent & { readonly input: HTMLInputElement | undefined };

type GeneratedElement<Element extends HTMLElement = HTMLElement> = {
  new (): Element;
  readonly NAME: string;
  readonly VERSION: string;
  readonly TAG: string;
  readonly tagName: string;
  toString(): string;
};

function label(id: string, characters: string) {
  return { id, name: "Label", type: NodeType.Text, characters };
}

function iconInstance(id: string, tone: "Quiet" | "Loud") {
  return {
    id,
    name: "Icon & Label",
    type: NodeType.Instance,
    componentId: "icon-quiet",
    componentProperties: {
      Tone: { type: "VARIANT", value: tone },
      Label: { type: "TEXT", value: "Preview icon override" },
    },
    children: [label(`${id}-override`, "Instance override sentinel")],
  };
}

function metadata(name: string, componentSetId?: string) {
  return { name, description: "", key: name, componentSetId };
}

const fixture = {
  version: "42",
  document: {
    id: "document",
    type: NodeType.Document,
    children: [
      {
        id: "page",
        name: "Components",
        type: NodeType.Canvas,
        children: [
          {
            id: "button-set",
            name: "Demo Button",
            type: NodeType.ComponentSet,
            componentPropertyDefinitions: {
              State: { type: "VARIANT", defaultValue: "Idle", variantOptions: ["Idle", "Expanded"] },
            },
            children: [
              {
                id: "button-idle",
                name: "State=Idle",
                type: NodeType.Component,
                children: [
                  { ...label("idle-label", "Idle button"), name: "Content value" },
                  { id: "wrapper", type: NodeType.Frame, children: [iconInstance("idle-icon", "Loud")] },
                  { id: "idle-visual", name: "Visual", type: NodeType.Instance, componentId: "icon-quiet" },
                ],
              },
              {
                id: "button-active",
                name: "State=Expanded",
                type: NodeType.Component,
                children: [
                  { ...label("active-label", "Expanded button"), name: "Content value" },
                  iconInstance("active-icon", "Quiet"),
                  { id: "active-visual", name: "Visual", type: NodeType.Instance, componentId: "spark" },
                ],
              },
            ],
          },
          {
            id: "icon-set",
            name: "Demo Icon",
            type: NodeType.ComponentSet,
            children: [
              {
                id: "icon-quiet",
                name: "Tone=Quiet",
                type: NodeType.Component,
                children: [
                  { ...label("quiet-label", "Quiet icon"), componentPropertyReferences: { characters: "Label" } },
                ],
              },
              {
                id: "icon-loud",
                name: "Tone=Loud",
                type: NodeType.Component,
                children: [
                  { ...label("loud-label", "Loud icon"), componentPropertyReferences: { characters: "Label" } },
                  { id: "spark-instance", name: "Spark detail", type: NodeType.Instance, componentId: "spark" },
                ],
              },
            ],
          },
          { id: "spark", name: "Demo Spark", type: NodeType.Component, children: [label("spark-label", "Spark")] },
          {
            id: "field",
            name: "Demo Field",
            type: NodeType.Component,
            layoutMode: LayoutMode.Horizontal,
            paddingLeft: 8,
            fills: [
              {
                type: "SOLID",
                color: { r: 0, g: 0, b: 1, a: 1 },
                boundVariables: { color: alias("field-fill") },
              },
            ],
            boundVariables: { paddingLeft: alias("field-inset") },
            children: [
              { ...label("field-label", "Search catalog"), name: "Search Label" },
              {
                ...label("field-placeholder", "Search products"),
                name: "Placeholder",
                style: {
                  fontSize: 12,
                  textAlignHorizontal: TextAlignHorizontal.Center,
                  textAlignVertical: TextAlignVertical.Center,
                },
              },
              {
                ...label("field-text", "Example text"),
                name: "Input text",
                style: {
                  fontSize: 14,
                  textAlignHorizontal: TextAlignHorizontal.Center,
                  textAlignVertical: TextAlignVertical.Center,
                },
              },
            ],
          },
        ],
      },
    ],
  },
  components: {
    "button-idle": metadata("State=Idle", "button-set"),
    "button-active": metadata("State=Expanded", "button-set"),
    "icon-quiet": metadata("Tone=Quiet", "icon-set"),
    "icon-loud": metadata("Tone=Loud", "icon-set"),
    spark: metadata("Demo Spark"),
    field: { ...metadata("Demo Field"), description: "An INPUT for searching the catalog." },
  },
  componentSets: {
    "button-set": metadata("Demo Button"),
    "icon-set": metadata("Demo Icon"),
  },
  styles: {},
};

const designTokens = {
  meta: {
    variableCollections: {
      collection: {
        id: "collection",
        name: "Forms",
        defaultModeId: "default",
        modes: [{ modeId: "default", name: "Default" }],
        variableIds: ["field-fill", "field-inset"],
      },
    },
    variables: {
      "field-fill": {
        id: "field-fill",
        name: "Field fill",
        variableCollectionId: "collection",
        valuesByMode: { default: { r: 0, g: 0, b: 1, a: 1 } },
      },
      "field-inset": {
        id: "field-inset",
        name: "Field inset",
        variableCollectionId: "collection",
        valuesByMode: { default: 8 },
      },
    },
  },
};

async function exportFixture(key: string, document: object, plugin: ExportPlugin = HtmlPlugin, pages = ["Components"]) {
  const fileUrl = `https://api.figma.com/v1/files/${key}`;
  const originalFetch = globalThis.fetch;
  const mockFetch = jest.fn(async (url: string) => {
    if (url === fileUrl) return { ok: true, json: async () => document };
    if (url === `${fileUrl}/variables/local`) return { ok: true, json: async () => designTokens };
    if (url === `${fileUrl}/variables/published`) return { ok: false };
    throw new Error(`Unexpected request ${url}`);
  });

  try {
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await Figmatic.load(key, "dummy-test-token", pages);
    Figmatic.registerExportPlugin(plugin, "html");
    const files = await Figmatic.generateExport("html");
    expect(mockFetch).toHaveBeenCalledWith(fileUrl, expect.any(Object));
    return files;
  } finally {
    globalThis.fetch = originalFetch;
    Figmatic.clear();
  }
}

function loadGenerated(
  files: Record<string, string>,
  entry: string,
  manifest: Manifest = { version: "1.2.3" },
  manifestImport = defaultManifestImport,
): Record<string, unknown> {
  const modules = new Map<string, Record<string, unknown>>([
    [runtimeImport, { escapeVariantAttributeValue, FigmaticComponent, FigmaticInputComponent, getComponentTag }],
    [posix.join(posix.dirname(entry), manifestImport), manifest],
  ]);
  const load = (specifier: string, directory = "."): Record<string, unknown> => {
    const fileName = posix.join(directory, specifier).replace(/\.js$/, ".ts");
    const cached = modules.get(specifier) ?? modules.get(fileName);
    if (cached) return cached;

    const source = files[fileName];
    if (source === undefined) throw new Error(`Missing generated module ${fileName}`);

    const moduleExports = {};
    modules.set(fileName, moduleExports);
    const script = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    new Function("require", "exports", script)((child: string) => load(child, posix.dirname(fileName)), moduleExports);
    return moduleExports;
  };

  return load(entry);
}

/**
 * Reads generated variant classes without the placement classes supplied by a parent component.
 * @param {Element | undefined} element A generated component instance.
 * @returns {string[]} Sorted readable classes and compact selectors.
 */
function variantClasses(element?: Element): string[] {
  return [...(element?.classList ?? [])].filter((name) => /^(?:variant-|v\d+$|fv[0-9a-z]+$)/.test(name)).sort();
}

type BundledArtifact = { fileName: string; type: "chunk" | "asset"; content: string };
type ProductionBundle = {
  baselineBytes: number;
  compact: BundledArtifact[];
  preview: BundledArtifact[];
  logs: string[];
};

/**
 * Bundles generated fixtures with the native Rolldown process and returns its outputs for DOM testing.
 * @param {Record<string, string>} files Generated component and token sources.
 * @returns {ProductionBundle} Production and preview bundles, shared assets, logs, and baseline script bytes.
 */
function buildProductionFixture(files: Record<string, string>): ProductionBundle {
  const script = /* language=JavaScript */ `
    import assert from "node:assert/strict";
    import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
    import { tmpdir } from "node:os";
    import { dirname, join, resolve, sep } from "node:path";
    import { rolldown } from "rolldown";
    import { figmaticComponents, figmaticTemplates } from "./packages/plugins/html/src/rolldown.ts";

    const files = JSON.parse(readFileSync(0, "utf8"));
    const tempRoot = realpathSync(tmpdir());
    const directory = realpathSync(mkdtempSync(join(tempRoot, "figmatic-bundle-test-")));
    const componentsDir = join(directory, "src", "generated");
    const runtimeFile = resolve("packages/plugins/html/src/component.ts");
    const runtimeResolver = {
      name: "fixture-runtime",
      resolveId(source) {
        if (source === "@mcastiello/figmatic-html-plugin/component") return runtimeFile;
      },
    };

    async function bundle(input, plugins) {
      const build = await rolldown({
        input,
        platform: "browser",
        plugins: [...plugins, runtimeResolver],
        checks: { bundlerTimings: false },
      });
      try {
        const { output } = await build.generate({
          format: "cjs",
          entryFileNames: "[name].cjs",
          chunkFileNames: "chunks/[name].cjs",
          minify: true,
        });
        return output.map((artifact) => ({
          fileName: artifact.fileName,
          type: artifact.type,
          content: artifact.type === "chunk" ? artifact.code : Buffer.from(artifact.source).toString("utf8"),
        }));
      } finally {
        await build.close();
      }
    }

    try {
      const inputs = {};
      writeFileSync(join(directory, "package.json"), JSON.stringify({ version: "8.4.0" }));
      for (const [file, contents] of Object.entries(files)) {
        const target = resolve(componentsDir, file);
        assert.ok(target.startsWith(componentsDir + sep));
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, contents);
        if (file.endsWith(".ts")) inputs[file.slice(0, -3)] = target;
      }
      const baseline = await bundle(inputs, []);
      const baselineBytes = baseline
        .filter(({ type }) => type === "chunk")
        .reduce((bytes, { content }) => bytes + Buffer.byteLength(content), 0);
      const logs = [];
      const compact = await bundle(undefined, [
        figmaticComponents({ componentsDir, packageName: "@example/components", log: (line) => logs.push(line) }),
      ]);
      // Give the preview its own custom element registrations when both graphs run in jsdom.
      writeFileSync(join(directory, "package.json"), JSON.stringify({ version: "8.4.2" }));
      const preview = await bundle(inputs, [figmaticTemplates()]);
      process.stdout.write(JSON.stringify({ baselineBytes, compact, preview, logs }));
    } finally {
      assert.equal(dirname(realpathSync(directory)), tempRoot);
      rmSync(directory, { recursive: true });
    }
  `;
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", script], {
    cwd: resolve(__dirname, "../../../.."),
    input: JSON.stringify(files),
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  return JSON.parse(output) as ProductionBundle;
}

/**
 * Loads the CommonJS graph emitted for a consumer application into the test DOM.
 * @param {readonly BundledArtifact[]} artifacts Rolldown bundles and static assets.
 * @returns {(entry: string) => Record<string, unknown>} Loader for an emitted component entry.
 */
function loadProductionComponents(artifacts: readonly BundledArtifact[]) {
  const sources = new Map(
    artifacts.filter(({ type }) => type === "chunk").map(({ fileName, content }) => [fileName, content]),
  );
  const modules = new Map<string, { exports: Record<string, unknown> }>();
  const load = (file: string): Record<string, unknown> => {
    const cached = modules.get(file);
    if (cached) return cached.exports;
    const code = sources.get(file);
    if (code === undefined) throw new Error("Missing bundle " + file);
    const module = { exports: {} };
    modules.set(file, module);
    new Function("require", "module", "exports", code)(
      (specifier: string) => load(posix.join(posix.dirname(file), specifier)),
      module,
      module.exports,
    );
    return module.exports;
  };
  return load;
}

const buttonConsumer = `
    import { DemoButton, DemoButtonChildName, DemoButtonChildInstances, DemoButtonVariantType, DemoButtonVariants, DemoButtonStateValue } from "./components/demo-button.js";
    import { DemoIcon, DemoIconToneValue, DemoIconVariantType } from "./components/demo-icon.js";
    import { DemoSpark } from "./components/demo-spark.js";
    import { DemoField } from "./components/demo-field.js";
    import type { FigmaticInputComponent } from "${runtimeImport}";

    const field = new DemoField();
    const input: HTMLInputElement | undefined = field.input;
    input?.setSelectionRange(0, 1);
    const baseField: FigmaticInputComponent = field;
    // @ts-expect-error Only the generated type exposes its native input.
    baseField.input;
    // @ts-expect-error The field has no ordinary variants.
    field.getVariant("State");
    // @ts-expect-error The field has no child instances.
    field.getChildInstance("Icon & Label");
    // @ts-expect-error Generated constructors accept no arguments.
    new DemoField({ State: [] });

    const button = new DemoButton();
    // @ts-expect-error A component without an owned input has no input getter.
    button.input;
    const markup: string = \`<\${DemoButton}></\${DemoButton}>\`;
    const icon: DemoIcon | undefined = button.getChildInstance(DemoButtonChildName.IconLabel);
    icon?.setVariant(DemoIconVariantType.Tone, [DemoIconToneValue.Loud]);
    const visual: DemoIcon | DemoSpark | undefined = button.getChildInstance("Visual");
    // @ts-expect-error The same child name can refer to an icon or a spark depending on the variant.
    const narrow: DemoIcon | undefined = button.getChildInstance(DemoButtonChildName.Visual);
    const constructors: readonly [typeof DemoIcon, typeof DemoSpark] =
      DemoButtonChildInstances[DemoButtonChildName.Visual]();
    const states = DemoButtonVariants[DemoButtonVariantType.State];
    button.setVariant(DemoButtonVariantType.State, [states.Expanded, states.Idle]);
    const state: DemoButtonStateValue[] = button.getVariant("State");
    button.contentValue = "Updated text";
    const content: string | undefined = button.contentValue;
    button.contentValue = null;
    button.contentValue = undefined;
    // @ts-expect-error Text properties accept strings or an empty attribute reset.
    button.contentValue = 1;
    // @ts-expect-error The nested instance belongs to the icon.
    button.getChildInstance("Spark detail");
    // @ts-expect-error The button's State dimension accepts only button state values.
    button.setVariant(DemoButtonVariantType.State, [DemoIconToneValue.Loud]);
  `;

function checkGeneratedTypes(files: Record<string, string>, consumer = buttonConsumer) {
  const sources = new Map(
    Object.entries({ ...files, "generated-consumer.ts": consumer })
      .filter(([name]) => name.endsWith(".ts"))
      .map(([name, source]) => [resolve(__dirname, name), source]),
  );
  const entryFiles = [...sources.keys()];
  sources.set(resolve(__dirname, "components", defaultManifestImport), JSON.stringify({ version: "1.2.3" }));
  checkTypeScriptSources(sources, entryFiles, {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    resolveJsonModule: true,
    types: [],
    paths: { [runtimeImport]: [resolve(__dirname, "component.ts")] },
  });
}

/**
 * Checks virtual consumer files with normal TypeScript module and package resolution.
 * @param {ReadonlyMap<string, string>} sources Absolute fixture paths and file contents.
 * @param {readonly string[]} entryFiles Files to type-check.
 * @param {ts.CompilerOptions} options TypeScript settings used by the consumer.
 * @returns {void}
 */
function checkTypeScriptSources(
  sources: ReadonlyMap<string, string>,
  entryFiles: readonly string[],
  options: ts.CompilerOptions,
): void {
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile, directoryExists } = host;
  const sourcePaths = [...sources.keys()];
  host.directoryExists = (folder) =>
    sourcePaths.some((file) => file.startsWith(resolve(folder) + sep)) || directoryExists?.(folder) === true;
  host.fileExists = (file) => sources.has(resolve(file)) || fileExists(file);
  host.readFile = (file) => sources.get(resolve(file)) ?? readFile(file);
  host.getSourceFile = (file, languageVersion, onError, createNewSourceFile) => {
    const source = sources.get(resolve(file));
    return source === undefined
      ? getSourceFile(file, languageVersion, onError, createNewSourceFile)
      : ts.createSourceFile(file, source, languageVersion);
  };
  const program = ts.createProgram([...entryFiles], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  expect(diagnostics.map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"))).toEqual([]);
}

type CompactComponentLiterals = {
  childName: string;
  toneType: string;
  loudTone: string;
  toneAttribute: string;
  panelFill: string;
  loudClass: string;
};

/**
 * Type-checks compiled components and identifier maps through CommonJS and ESM package exports.
 * @param {readonly BundledArtifact[]} artifacts Production JavaScript and declaration files.
 * @param {CompactComponentLiterals} literals The compact names from the running JavaScript bundle.
 * @returns {void}
 */
function checkProductionTypes(artifacts: readonly BundledArtifact[], literals: CompactComponentLiterals): void {
  const project = resolve(__dirname, "production-consumer");
  const packageDir = resolve(project, "node_modules/@example/components");
  const consumer = resolve(project, "consumer.cts");
  const identifierConsumer = resolve(project, "identifier-consumer.mts");
  const sources = new Map(artifacts.map(({ fileName, content }) => [resolve(packageDir, "dist", fileName), content]));
  sources.set(
    resolve(packageDir, "package.json"),
    JSON.stringify({
      name: "@example/components",
      type: "module",
      exports: {
        "./*.id.json": { types: "./dist/*.id.d.ts", default: "./dist/*.id.json" },
        "./*": { types: "./dist/*.d.cts", default: "./dist/*.cjs" },
      },
    }),
  );
  sources.set(
    consumer,
    /* language=TypeScript */ `
    import {
      BundleShowcasePanel,
      BundleShowcasePanelChildInstances,
      BundleShowcasePanelChildName,
    } from "@example/components/components/bundle-showcase-panel";
    import {
      BundleSignalBadge,
      BundleSignalBadgeToneValue,
      BundleSignalBadgeVariantType,
    } from "@example/components/components/bundle-signal-badge";
    import { DemoField } from "@example/components/components/demo-field";
    import type { FigmaticInputComponent } from "${runtimeImport}";

    const childName: \`\${BundleShowcasePanelChildName.PlacedSignalBadge}\` = ${JSON.stringify(literals.childName)};
    const toneType: \`\${BundleSignalBadgeVariantType.Tone}\` = ${JSON.stringify(literals.toneType)};
    const tone: \`\${BundleSignalBadgeToneValue.LoudDesktopTone}\` = ${JSON.stringify(literals.loudTone)};

    const panel = new BundleShowcasePanel();
    panel.panelHeading = "Localized heading";
    const child: BundleSignalBadge | undefined = panel.getChildInstance(BundleShowcasePanelChildName.PlacedSignalBadge);
    child?.setVariant(BundleSignalBadgeVariantType.Tone, [BundleSignalBadgeToneValue.LoudDesktopTone]);
    const tones: BundleSignalBadgeToneValue[] | undefined = child?.getVariant(BundleSignalBadgeVariantType.Tone);
    const children: readonly [typeof BundleSignalBadge] =
      BundleShowcasePanelChildInstances[BundleShowcasePanelChildName.PlacedSignalBadge]();

    const field = new DemoField();
    field.value = "Localized input";
    const input: HTMLInputElement | undefined = field.input;
    input?.setSelectionRange(0, 1);
    const baseField: FigmaticInputComponent = field;
    // @ts-expect-error Only the generated type exposes its native input.
    baseField.input;
    // @ts-expect-error A component without an owned input has no input getter.
    panel.input;
    // @ts-expect-error The named child is the generated badge, not an editable field.
    const wrongChild: DemoField | undefined = panel.getChildInstance(BundleShowcasePanelChildName.PlacedSignalBadge);
    // @ts-expect-error The built component still restricts variant values to its generated enum.
    child?.setVariant(BundleSignalBadgeVariantType.Tone, ["unknown"]);
    // @ts-expect-error Invalid names do not belong to the generated child map.
    panel.getChildInstance("Unknown Child");
  `,
  );
  sources.set(
    identifierConsumer,
    /* language=TypeScript */ `
    import panelIds from "@example/components/components/bundle-showcase-panel.id.json" with { type: "json" };
    import badgeIds from "@example/components/components/bundle-signal-badge.id.json" with { type: "json" };
    import fieldIds from "@example/components/components/demo-field.id.json" with { type: "json" };

    const childName: ${JSON.stringify(literals.childName)} = panelIds.enumValues["Placed Signal Badge"];
    const fill: ${JSON.stringify(literals.panelFill)} = panelIds.customProperties["--figma-forms-field-fill"];
    const tone: ${JSON.stringify(literals.loudTone)} = badgeIds.enumValues["Loud Desktop Tone"];
    const toneType: ${JSON.stringify(literals.toneType)} = badgeIds.enumValues.Tone;
    const attribute: ${JSON.stringify(literals.toneAttribute)} = badgeIds.attributes["data-figma-variant-tone"];
    const className: ${JSON.stringify(literals.loudClass)} = badgeIds.variantClasses["variant-tone-loud-desktop-tone"];
    const placeholder: string = fieldIds.attributes["data-placeholder"];

    // @ts-expect-error Identifier records are readonly.
    panelIds.attributes = panelIds.attributes;
    // @ts-expect-error Individual aliases are readonly.
    badgeIds.attributes["data-figma-variant-tone"] = attribute;
    // @ts-expect-error An identifier from another component is outside this map.
    badgeIds.attributes["data-panel-heading"];
  `,
  );
  checkTypeScriptSources(sources, [consumer, identifierConsumer], {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    resolveJsonModule: false,
    types: [],
    paths: { [runtimeImport]: [resolve(__dirname, "component.ts")] },
  });
}

test("assembles modules from the registered node parsers and their keyed code", async () => {
  const plugin = createHtmlPlugin();
  const component = plugin.parsers[NodeType.Component];
  const componentSet = plugin.parsers[NodeType.ComponentSet];
  const instance = plugin.parsers[NodeType.Instance];
  if (!(component instanceof ComponentParser) || !(componentSet instanceof ComponentParser)) {
    throw new Error("Expected HTML component parsers");
  }
  if (!(instance instanceof InstanceParser)) throw new Error("Expected the HTML instance parser");

  const parseComponent = jest.spyOn(component, "parseModule");
  const parseComponentSet = jest.spyOn(componentSet, "parseModule");
  const composeInstance = jest.spyOn(instance, "compose");
  const files = await exportFixture("parser-owned-modules", fixture, plugin);

  const parsed = parseComponentSet.mock.results[0].value;
  const path = "components/demo-button.ts";
  expect(parseComponent.mock.results[0].value.code[HtmlCode.Module]).toEqual(["components/demo-spark.ts"]);
  expect(parsed.code[HtmlCode.Module]).toEqual([path]);
  expect(parsed.code[HtmlCode.Declarations].join("\n")).toContain("enum DemoButtonStateValue");
  expect(parsed.markup.content).toContain("data-figma-instance");
  expect(composeInstance).toHaveBeenCalled();
  expect(files[path]).toContain(parsed.code[HtmlCode.Html][0]);
});

test("assigns short duplicate suffixes while preserving explicitly named components", async () => {
  const name = "Counter Tile";
  const reservedName = "Counter Tile-v1";
  const components = {
    "20034:11080": metadata(name),
    "20034:11081": metadata(name),
    "20034:11082": metadata("counter-tile"),
    "20034:11083": metadata(reservedName),
  };
  const page = {
    ...fixture.document.children[0],
    children: Object.entries(components).map(([id, definition]) => ({
      id,
      name: definition.name,
      type: NodeType.Component,
      children: [label(`${id}-label`, id)],
    })),
  };
  const parsers = createHtmlParsers();
  const processor = new InspectableHtmlProcessor({}, parsers);
  const files = await exportFixture(
    "collision-suffixes",
    {
      ...fixture,
      document: { ...fixture.document, children: [page] },
      components,
      componentSets: {},
    },
    { parsers, processor },
  );

  expect(Object.keys(files).sort()).toEqual([
    "components/counter-tile-v1.ts",
    "components/counter-tile-v2.ts",
    "components/counter-tile-v3.ts",
    "components/counter-tile.ts",
    "tokens.css",
  ]);
  const preview = (name: string) => processor.descriptions.get(name)?.variants[0].texts[0].value;
  expect(preview("components/counter-tile.ts")).toBe("20034:11080");
  expect(preview("components/counter-tile-v1.ts")).toBe("20034:11083");
  expect(preview("components/counter-tile-v2.ts")).toBe("20034:11081");
  expect(preview("components/counter-tile-v3.ts")).toBe("20034:11082");
});

test("preserves generated class names in imports and aliases only colliding bindings", async () => {
  const component = (id: string, name: string) => ({
    id,
    name,
    type: NodeType.Component,
    children: [label(`${id}-label`, name)],
  });
  const targets = [
    component("same-name", "Naming Sample"),
    component("first-pin", "Pin Glyph"),
    component("second-pin", "Pin Glyph"),
    component("authored-pin", "Pin Glyph2"),
    component("template", "Naming Sample Template"),
    component("utility", "Record"),
  ];
  const parent = {
    ...component("parent", "Naming Sample"),
    children: targets.map(({ id }) => ({
      id: `instance-${id}`,
      name: id,
      type: NodeType.Instance,
      componentId: id,
    })),
  };
  const nodes = [parent, ...targets];
  const page = { ...fixture.document.children[0], children: nodes };
  const files = await exportFixture("component-class-bindings", {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components: Object.fromEntries(nodes.map(({ id, name }) => [id, metadata(name)])),
    componentSets: {},
  });
  const source = files["components/naming-sample.ts"];
  expect(source).toContain("export class NamingSample extends FigmaticComponent");
  expect(source).toContain('import { NamingSample as NamingSample2 } from "./naming-sample-v1.js";');
  expect(source).toContain('import { PinGlyph } from "./pin-glyph.js";');
  expect(source).toContain('import { PinGlyph as PinGlyph3 } from "./pin-glyph-v1.js";');
  expect(source).toContain('import { PinGlyph2 } from "./pin-glyph2.js";');
  expect(source).toContain(
    'import { NamingSampleTemplate as NamingSampleTemplate2 } from "./naming-sample-template.js";',
  );
  expect(source).toContain('import { Record2 } from "./record.js";');
  expect(source).toContain("<${PinGlyph3}");
  expect(files["components/pin-glyph-v1.ts"]).toContain("export class PinGlyph extends FigmaticComponent");

  checkGeneratedTypes(
    files,
    `
    import { NamingSample } from "./components/naming-sample.js";
    import { NamingSample as NestedNamingSample } from "./components/naming-sample-v1.js";
    import { PinGlyph } from "./components/pin-glyph-v1.js";
    const parent = new NamingSample();
    const sameName: NestedNamingSample | undefined = parent.getChildInstance("same-name");
    const pin: PinGlyph | undefined = parent.getChildInstance("second-pin");
  `,
  );
});

test("synchronizes instance content with Fill and fixed host dimensions while keeping Hug intrinsic", async () => {
  const tile = {
    id: "size-tile",
    name: "Size Tile",
    type: NodeType.Component,
    size: { x: 48, y: 12 },
    layoutSizingHorizontal: "FIXED",
    layoutSizingVertical: "HUG",
    layoutMode: LayoutMode.Horizontal,
    children: [label("tile-label", "Size it")],
  };
  const host = {
    id: "size-host",
    name: "Size Host",
    type: NodeType.Component,
    size: { x: 220, y: 100 },
    layoutMode: LayoutMode.Horizontal,
    layoutWrap: "WRAP",
    children: [
      {
        id: "size-first",
        name: "Flexible tile",
        type: NodeType.Instance,
        componentId: tile.id,
        size: { x: 100, y: 12 },
        layoutSizingHorizontal: "FILL",
        layoutSizingVertical: "HUG",
      },
      {
        id: "size-second",
        name: "Stretch tile",
        type: NodeType.Instance,
        componentId: tile.id,
        size: { x: 76, y: 20 },
        layoutSizingHorizontal: "FIXED",
        layoutSizingVertical: "FILL",
      },
      {
        id: "size-third",
        name: "Intrinsic tile",
        type: NodeType.Instance,
        componentId: tile.id,
        size: { x: 30, y: 12 },
        layoutSizingHorizontal: "HUG",
        layoutSizingVertical: "FIXED",
      },
    ],
  };
  const page = { ...fixture.document.children[0], children: [tile, host] };
  const files = await exportFixture("instance-host-sizing", {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components: { [tile.id]: metadata(tile.name), [host.id]: metadata(host.name) },
    componentSets: {},
  });
  const tileSource = files["components/size-tile.ts"];
  expect(tileSource).toContain("width: var(--figmatic-instance-width, 3rem);");
  expect(tileSource).toContain("height: var(--figmatic-instance-height, fit-content);");
  const hostSource = files["components/size-host.ts"];
  expect(hostSource).toContain("--figmatic-instance-width: 100%;\n    --figmatic-instance-height: fit-content;");
  expect(hostSource).toContain("--figmatic-instance-width: fit-content;\n    --figmatic-instance-height: 100%;");
  expect(hostSource).toContain("height: auto;");
  expect(hostSource).toContain("--figmatic-instance-width: 100%;\n    --figmatic-instance-height: 100%;");
});

test("skips missing or hidden definitions and sets without variants while preserving rendered layouts", async () => {
  const hiddenSpacer = {
    id: "hidden-spacer",
    name: "Layout Spacer",
    type: NodeType.Component,
    visible: false,
  };
  const spacer = {
    id: "spacer",
    name: "Layout Spacer",
    type: NodeType.Component,
    absoluteBoundingBox: { x: 0, y: 0, width: 48, height: 12 },
  };
  const mixed = {
    id: "mixed",
    name: "Mixed Layout",
    type: NodeType.ComponentSet,
    children: [
      {
        id: "shown",
        name: "State=Shown",
        type: NodeType.Component,
        children: [label("shown-content", "Visible layout")],
      },
      {
        id: "concealed",
        name: "State=Concealed",
        type: NodeType.Component,
        visible: false,
        children: [label("concealed-content", "Hidden content")],
      },
    ],
  };
  const hiddenSet = {
    id: "hidden-set",
    name: "Hidden Set",
    type: NodeType.ComponentSet,
    children: [{ id: "hidden-member", name: "State=Hidden", type: NodeType.Component, visible: false }],
  };
  const emptySet = {
    id: "empty-set",
    name: "Empty Set",
    type: NodeType.ComponentSet,
    absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 48 },
  };
  const holder = {
    id: "holder",
    name: "Instance Holder",
    type: NodeType.Component,
    children: [
      {
        id: "hidden-instance",
        name: "Hidden reference",
        type: NodeType.Instance,
        componentId: hiddenSpacer.id,
      },
      {
        id: "empty-instance",
        name: "Empty set reference",
        type: NodeType.Instance,
        componentId: emptySet.id,
      },
    ],
  };

  const files = await exportFixture("synthetic-renderable-html-only", {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "page",
          name: "Components",
          type: NodeType.Canvas,
          children: [hiddenSpacer, spacer, mixed, hiddenSet, emptySet, holder],
        },
      ],
    },
    components: {
      missing: metadata("Missing component"),
      [hiddenSpacer.id]: metadata(hiddenSpacer.name),
      [spacer.id]: metadata(spacer.name),
      shown: metadata("State=Shown", mixed.id),
      concealed: metadata("State=Concealed", mixed.id),
      "hidden-member": metadata("State=Hidden", hiddenSet.id),
      [holder.id]: metadata(holder.name),
    },
    componentSets: {
      [mixed.id]: metadata(mixed.name),
      [hiddenSet.id]: metadata(hiddenSet.name),
      [emptySet.id]: metadata(emptySet.name),
    },
  });

  expect(Object.keys(files).sort()).toEqual([
    "components/instance-holder.ts",
    "components/layout-spacer.ts",
    "components/mixed-layout.ts",
    "tokens.css",
  ]);
  expect(files["components/layout-spacer.ts"]).toContain("width: var(--figmatic-instance-width, 3rem);");
  expect(files["components/layout-spacer.ts"]).toContain("height: var(--figmatic-instance-height, 0.75rem);");
  expect(files["components/mixed-layout.ts"]).toContain("Concealed");
  expect(files["components/mixed-layout.ts"]).toContain(".v1");
  expect(files["components/mixed-layout.ts"]).not.toContain("Hidden content");

  const { InstanceHolderTemplate } = loadGenerated(files, "./components/instance-holder.js") as {
    InstanceHolderTemplate: HTMLTemplateElement;
  };
  const instances = [...InstanceHolderTemplate.content.querySelectorAll("[data-figma-instance]")];
  expect(instances.map((instance) => instance.getAttribute("data-figma-instance"))).toEqual([
    "Hidden reference",
    "Empty set reference",
  ]);
  expect(instances.every((instance) => instance.localName.startsWith("figmatic-external-"))).toBe(true);
});

test("exports live light-DOM components with variant enums and typed first-level instances", async () => {
  const parsers = createHtmlParsers();
  const processor = new InspectableHtmlProcessor({}, parsers);
  const files = await exportFixture("synthetic-html-export", fixture, { parsers, processor });
  expect(Object.keys(files)).toEqual(
    expect.arrayContaining(["components/demo-button.ts", "components/demo-icon.ts", "components/demo-spark.ts"]),
  );
  expect(files["components/demo-button.ts"]).toContain('from "../../../package.json" with { type: "json" };');
  expect(files["components/demo-button.ts"]).toContain("/* language=HTML */ `\n<div");
  expect(files["components/demo-button.ts"]).toContain(
    "/* language=CSS */ `\n@scope (${$tag}) to (:scope [data-figma-instance] > *) {\n  ",
  );
  expect(files["components/demo-button.ts"]).toContain("as const satisfies Record<DemoButtonVariantType,");
  expect(files["components/demo-button.ts"]).toContain("as const satisfies Record<DemoButtonChildName,");
  expect(files["components/demo-button.ts"]).toContain('import { DemoIcon, DemoIconToneValue } from "./demo-icon.js";');
  expect(files["components/demo-button.ts"]).toContain('data-figma-variant-tone="${DemoIconToneValue.Loud}"');
  expect(files["components/demo-button.ts"].match(/data-figma-variant-tone=/g)).toHaveLength(1);
  expect(files["components/demo-button.ts"]).not.toContain("data-figma-variants=");
  expect(files["components/demo-button.ts"]).toContain("<${DemoIcon}");
  expect(files["components/demo-button.ts"]).toContain("</${DemoIcon}>");
  const modules = Object.entries(files)
    .filter(([name]) => name.endsWith(".ts"))
    .map(([, source]) => source)
    .join("\n");
  for (const preview of [
    "Idle button",
    "Expanded button",
    "Quiet icon",
    "Loud icon",
    "Search catalog",
    "Search products",
    "Example text",
    "Preview icon override",
    "Instance override sentinel",
  ]) {
    expect(modules).not.toContain(preview);
  }
  expect(modules).not.toMatch(/data-figma-(?:layer|input)-content|hasVariantContent/);
  const buttonDescription = processor.descriptions.get("components/demo-button.ts");
  expect(buttonDescription?.variants[0].texts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ attribute: "data-content-value", value: "Idle button" }),
      expect.objectContaining({
        attribute: "data-label",
        value: "Preview icon override",
        instances: expect.any(Array),
      }),
    ]),
  );
  expect(buttonDescription?.variants[1].texts).toEqual(
    expect.arrayContaining([expect.objectContaining({ attribute: "data-content-value", value: "Expanded button" })]),
  );
  const fieldDescription = processor.descriptions.get("components/demo-field.ts");
  expect(fieldDescription?.variants[0].texts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ attribute: "data-search-label", value: "Search catalog", target: "text" }),
      expect.objectContaining({ attribute: "data-placeholder", value: "Search products", target: "placeholder" }),
    ]),
  );
  expect(files["tokens.css"]).toContain("--figma-forms-field-fill: rgba(0, 0, 255, 1);");
  expect(files["tokens.css"]).toContain("--figma-forms-field-inset: 8;");
  expect(files["components/demo-field.ts"]).toContain("background-color: var(--figma-forms-field-fill, #0000ff);");
  expect(files["components/demo-field.ts"]).toContain(
    "padding: 0rem 0rem 0rem calc(var(--figma-forms-field-inset, 8) * 0.0625rem);",
  );
  expect(files["components/demo-field.ts"]).not.toMatch(
    /DemoField(?:Variants|VariantType|ChildInstances|ChildName)|variantOptions/,
  );
  checkGeneratedTypes(files);

  const fieldModule = loadGenerated(files, "./components/demo-field.js") as {
    DemoField: GeneratedElement<GeneratedInput>;
    DemoFieldTemplate: HTMLTemplateElement;
    DemoFieldStyles: string;
  };
  const field = new fieldModule.DemoField();
  expect(FigmaticInputComponent.prototype).not.toHaveProperty("input");
  expect(Object.getOwnPropertyDescriptor(fieldModule.DemoField.prototype, "input")?.get).toEqual(expect.any(Function));
  expect(field.input).toBeUndefined();
  document.body.append(field);
  try {
    const input = field.querySelector<HTMLInputElement>("input[data-figma-input]");
    if (!input) throw new Error("Expected a native input in the generated field");
    expect(field.input).toBe(input);
    expect(input.type).toBe("text");
    expect(input.hasAttribute("contenteditable")).toBe(false);
    expect(field.querySelector("[data-figma-placeholder]")).toBeNull();
    const inputLabel = field.querySelector("[data-figma-input-label]");
    expect(field.placeholder).toBe("");
    expect(input.placeholder).toBe("");
    expect(inputLabel?.textContent).toBe("");
    field.setAttribute("data-search-label", "Catalogue");
    field.setAttribute("data-placeholder", "Rechercher des produits");
    expect(inputLabel?.textContent).toBe("Catalogue");
    expect(input.getAttribute("aria-labelledby")).toBe(inputLabel?.id);
    expect(field.placeholder).toBe("Rechercher des produits");
    expect(input.placeholder).toBe("Rechercher des produits");
    field.placeholder = "Chercher un article";
    expect(input.placeholder).toBe("Chercher un article");
    field.removeAttribute("placeholder");
    field.removeAttribute("data-placeholder");
    expect(input.placeholder).toBe("");
    field.setAttribute("aria-label", "Rechercher dans le catalogue");
    expect(input.getAttribute("aria-label")).toBe("Rechercher dans le catalogue");
    expect(input.hasAttribute("aria-labelledby")).toBe(false);
    expect(fieldModule.DemoFieldTemplate).toBeInstanceOf(HTMLTemplateElement);
    expect(fieldModule.DemoFieldStyles).toContain("font-size: 0.875rem;");
    expect(fieldModule.DemoFieldStyles).toContain("text-align: center;");
    expect(fieldModule.DemoFieldStyles).toContain("::placeholder");
    expect(field.value).toBe("");
    field.required = true;
    expect(input.required).toBe(true);
    expect(input.validity.valueMissing).toBe(true);
    field.value = "One product";
    expect(input.value).toBe("One product");
    expect(input.validity.valueMissing).toBe(false);
    field.readOnly = true;
    expect(input.readOnly).toBe(true);
    field.disabled = true;
    expect(input.disabled).toBe(true);
  } finally {
    field.remove();
  }

  type Icon = FigmaticComponent<{ Tone: "Quiet" | "Loud" }, { "Spark detail": HTMLElement }>;
  type Button = FigmaticComponent<{ State: "Idle" | "Expanded" }, { "Icon & Label": Icon }> & {
    get contentValue(): string | undefined;
    set contentValue(value: string | null | undefined);
  };
  const buttonModule = loadGenerated(files, "./components/demo-button.js") as {
    DemoButton: GeneratedElement<Button>;
    DemoButtonChildName: { IconLabel: "Icon & Label"; Visual: "Visual" };
    DemoButtonChildInstances: Record<"Icon & Label" | "Visual", () => readonly CustomElementConstructor[]>;
    DemoButtonVariantType: { State: "State" };
    DemoButtonVariants: Record<"State", { Idle: "Idle"; Expanded: "Expanded" }>;
    DemoButtonStateValue: { Expanded: "Expanded" };
    DemoButtonStyles: string;
  };
  const { DemoButton, DemoButtonChildName, DemoButtonVariantType, DemoButtonStateValue, DemoButtonStyles } =
    buttonModule;
  expect(DemoButton.NAME).toBe("figmatic-demo-button");
  expect(DemoButton.VERSION).toBe("1.2.3");
  expect(DemoButton.TAG).toBe("figmatic-demo-button-v1-2-3");
  expect(DemoButton.tagName).toBe(DemoButton.TAG);
  expect(String(DemoButton)).toBe(DemoButton.TAG);
  expect(DemoButtonStyles).toContain("@scope (figmatic-demo-button-v1-2-3)");
  expect(buttonModule.DemoButtonVariants[DemoButtonVariantType.State]).toBe(DemoButtonStateValue);
  expect(buttonModule.DemoButtonChildInstances[DemoButtonChildName.Visual]()).toEqual([
    customElements.get("figmatic-demo-icon-v1-2-3"),
    customElements.get("figmatic-demo-spark-v1-2-3"),
  ]);
  const button = new DemoButton();
  document.body.append(button);
  try {
    expect(button.shadowRoot).toBeNull();
    expect(button).not.toHaveProperty("input");
    expect([...button.classList].sort()).toEqual(["v0", "variant-state-idle"]);
    expect(button.textContent?.trim()).toBe("");
    expect(button.getVariant(DemoButtonVariantType.State)).toEqual(["Idle"]);
    expect(button.contentValue).toBeUndefined();
    expect(Object.values(DemoButtonChildName)).toEqual(["Icon & Label", "Visual"]);

    const icon = button.getChildInstance(DemoButtonChildName.IconLabel);
    expect(icon).toBeInstanceOf(customElements.get("figmatic-demo-icon-v1-2-3"));
    expect(icon?.getVariant("Tone")).toEqual(["Loud"]);
    expect(icon?.textContent?.trim()).toBe("");
    const iconText = "Ic\u00f4ne du bouton";
    icon?.setAttribute("data-label", iconText);
    expect(icon?.textContent?.trim()).toBe(iconText);
    expect(icon?.getChildInstance("Spark detail")).toBeInstanceOf(customElements.get("figmatic-demo-spark-v1-2-3"));

    const templateNodes = Array.from(button.children);
    button.setVariant(DemoButtonVariantType.State, [DemoButtonStateValue.Expanded]);
    expect([...button.classList].sort()).toEqual(["v1", "variant-state-expanded"]);
    expect(button.children).toHaveLength(templateNodes.length);
    templateNodes.forEach((node, index) => expect(button.children[index]).toBe(node));
    expect(button.getVariant(DemoButtonVariantType.State)).toEqual(["Expanded"]);
    expect(button.contentValue).toBeUndefined();
    const activeIcon = button.getChildInstance(DemoButtonChildName.IconLabel);
    expect(activeIcon?.getVariant("Tone")).toEqual(["Quiet"]);
    expect(variantClasses(activeIcon)).toEqual(["v0", "variant-tone-quiet"]);
    button.setVariant(DemoButtonVariantType.State, ["Idle"]);
    expect(button.getChildInstance(DemoButtonChildName.IconLabel)).toBe(icon);

    const textCopies = Array.from(button.querySelectorAll("[data-figma-text]")).filter(
      (element) => !element.closest("[data-figma-instance]"),
    );
    const copiedValues = () => textCopies.map((element) => element.textContent);
    const value = "<b>Literal value</b>";
    button.contentValue = value;
    expect(button.getAttribute("data-content-value")).toBe(value);
    expect(copiedValues()).toEqual([value]);
    expect(button.querySelector("b")).toBeNull();
    expect(icon?.textContent?.trim()).toBe(iconText);

    button.setVariant(DemoButtonVariantType.State, [DemoButtonStateValue.Expanded]);
    expect(button.contentValue).toBe(value);
    button.setAttribute("data-content-value", "");
    expect(button.contentValue).toBe("");
    expect(copiedValues()).toEqual([""]);
    button.removeAttribute("data-content-value");
    expect(copiedValues()).toEqual([""]);
    expect(button.contentValue).toBeUndefined();

    button.contentValue = "Updated content";
    button.contentValue = null;
    expect(button.hasAttribute("data-content-value")).toBe(false);
    expect(copiedValues()).toEqual([""]);
  } finally {
    button.remove();
  }
});

test("bundles compact HTML components while preserving variant, child, text, and paint APIs", async () => {
  const id = "bundle-badge";
  const tones = ["Quiet Desktop Tone", "Loud Desktop Tone"];
  const variants = tones.map((tone, index) => ({
    id: id + "-" + index,
    name: "Tone=" + tone,
    type: NodeType.Component,
    children: [
      {
        ...label("badge-label-" + index, "Figma display text"),
        name: "Status Message",
        fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }],
      },
    ],
  }));
  const badge = { id, name: "Bundle Signal Badge", type: NodeType.ComponentSet, children: variants };
  const instanceId = "bundle-instance";
  const placedLabel = variants[1].children[0];
  const placedLabelId = "I" + instanceId + ";" + placedLabel.id;
  const graphicDescription = "\n  Graphic description\n    Second line  ";
  const graphic = {
    id: "bundle-graphic",
    name: "Description Graphic",
    type: NodeType.Vector,
    size: { x: 8, y: 8 },
    exportSettings: [{ format: ExportFormat.SVG }],
  };
  const parent = {
    id: "bundle-panel",
    name: "Bundle Showcase Panel",
    type: NodeType.Component,
    fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 1, a: 1 }, boundVariables: { color: alias("field-fill") } }],
    children: [
      { ...label("bundle-panel-heading", "Figma heading"), name: "Panel Heading" },
      graphic,
      {
        id: instanceId,
        name: "Placed Signal Badge",
        type: NodeType.Instance,
        componentId: variants[1].id,
        componentProperties: { Tone: { type: "VARIANT", value: tones[1] } },
        children: [
          { ...placedLabel, id: placedLabelId, fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0, a: 1 } }] },
        ],
        overrides: [{ id: placedLabelId, overriddenFields: ["fills"] }],
      },
    ],
  };
  const [page] = fixture.document.children;
  const download = jest.spyOn(Figmatic, "downloadGraphics").mockResolvedValue({
    [graphic.id]: /* language=SVG */ `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8"><desc>${graphicDescription}</desc><path d="M1 1L4 1L4 4Z" fill="#000000"/></svg>`,
  });
  const files = await exportFixture("production-component-bundle", {
    ...fixture,
    document: {
      ...fixture.document,
      children: [{ ...page, children: [badge, parent, ...page.children.filter(({ id }) => id === "field")] }],
    },
    components: {
      field: fixture.components.field,
      [parent.id]: metadata(parent.name),
      ...Object.fromEntries(variants.map((row) => [row.id, metadata(row.name, id)])),
    },
    componentSets: { [id]: metadata(badge.name) },
  }).finally(() => download.mockRestore());
  files["tokens.css"] += /* language=CSS */ `
    :root {
      --figma-light-fill: var(--figma-foundation-fill);
      --figma-foundation-fill: #eeeeee;
      --figma-dark-fill: #333333;
    }
    [data-figma-theme="light"] { --figma-forms-field-fill: var(--figma-light-fill); }
    [data-figma-theme="dark"] { --figma-forms-field-fill: var(--figma-dark-fill); }
  `;
  const source = files["components/bundle-showcase-panel.ts"];
  expect(source).toMatch(/\.innerHTML = \/\* language=HTML \*\/ `\n<div[\s\S]+\n {2}<span[\s\S]+\n`;/);
  expect(source).toMatch(
    /BundleShowcasePanelStyles = \/\* language=CSS \*\/ `\n@scope[\s\S]+\n {2}\.f\w+ \{\n {4}[^\n]+;[\s\S]+\n`;/,
  );
  expect(source).not.toMatch(/`\.(?:trim|replace)\(/);
  const generated = loadGenerated(files, "./components/bundle-showcase-panel.js", { version: "8.4.1" }) as {
    BundleShowcasePanelTemplate: HTMLTemplateElement;
  };
  expect(generated.BundleShowcasePanelTemplate.innerHTML).toMatch(/>\n {2}<span/);
  expect(generated.BundleShowcasePanelTemplate.content.querySelector("desc")?.textContent).toBe(graphicDescription);
  const { baselineBytes, compact, preview, logs } = buildProductionFixture(files);
  const bytes = compact
    .filter(({ type }) => type === "chunk")
    .reduce((total, { content }) => total + Buffer.byteLength(content), 0);
  expect(bytes).toBeLessThan(baselineBytes);
  expect(logs.join("\n")).toMatch(/@example\/components\/components\/bundle-showcase-panel +\d+ B/);
  const panelChunk = compact.find(({ fileName }) => fileName === "components/bundle-showcase-panel.cjs");
  expect(panelChunk).toBeDefined();
  expect(panelChunk?.content).not.toContain(".trim().replace(/>\\n");
  const assets = new Map(
    compact.filter(({ type }) => type === "asset").map(({ fileName, content }) => [fileName, content]),
  );
  expect(assets.has("identifiers.json")).toBe(false);
  const stems = ["bundle-showcase-panel", "bundle-signal-badge", "demo-field"];
  const identifierFiles = stems.map((stem) => "components/" + stem + ".id.json");
  expect([...assets.keys()].filter((name) => name.endsWith(".id.json")).sort()).toEqual(identifierFiles.sort());
  expect([...assets.keys()].filter((name) => name.endsWith(".id.d.ts")).sort()).toEqual(
    identifierFiles.map((name) => name.replace(/\.json$/, ".d.ts")),
  );
  const readIdentifiers = (stem: string) =>
    JSON.parse(assets.get("components/" + stem + ".id.json")!) as {
      attributes: Record<string, string>;
      customProperties: Record<string, string>;
      enumValues: Record<string, string>;
      variantClasses: Record<string, string>;
    };
  const panelIds = readIdentifiers("bundle-showcase-panel");
  const badgeIds = readIdentifiers("bundle-signal-badge");
  const fieldIds = readIdentifiers("demo-field");
  const fill = "--figma-forms-field-fill";
  const compactFill = panelIds.customProperties[fill];
  expect(compactFill).toMatch(/^--/);
  expect(compactFill.length).toBeLessThan(fill.length);
  const tokenStyles = assets.get("tokens.css");
  expect(tokenStyles).toContain(compactFill + ":");
  expect(tokenStyles).not.toContain(fill);
  expect(fieldIds.customProperties["--figma-forms-field-inset"]).toMatch(/^--/);
  expect(panelIds.customProperties).not.toHaveProperty("--figma-forms-field-inset");
  for (const dependency of [fill, "--figma-light-fill", "--figma-dark-fill", "--figma-foundation-fill"]) {
    const alias = panelIds.customProperties[dependency];
    expect(alias).toMatch(/^--/);
    expect(fieldIds.customProperties[dependency]).toBe(alias);
    expect(tokenStyles).toContain(alias + ":");
    expect(badgeIds.customProperties).not.toHaveProperty(dependency);
  }
  const variantAttribute = "data-figma-variant-tone";
  const paintAttribute = "data-figma-paint-status-message-color";
  for (const name of [variantAttribute, paintAttribute]) {
    expect(panelIds.attributes[name]).toBe(badgeIds.attributes[name]);
    expect(badgeIds.attributes[name].length).toBeLessThan(name.length);
    expect(fieldIds.attributes).not.toHaveProperty(name);
  }
  expect(badgeIds.attributes["data-status-message"]).toMatch(/^data-/);
  expect(panelIds.attributes).not.toHaveProperty("data-status-message");
  expect(badgeIds.attributes).not.toHaveProperty("data-panel-heading");
  expect(panelIds.attributes).not.toHaveProperty("data-placeholder");
  const compiledCode = compact
    .filter(({ type }) => type === "chunk")
    .map(({ content }) => content)
    .join("\n");
  for (const original of [...tones, "Placed Signal Badge"]) expect(compiledCode).not.toContain(original);

  type Badge = FigmaticComponent<Record<string, string>> & { statusMessage: string };
  type Panel = FigmaticComponent<Record<never, never>, Record<string, Badge>> & { panelHeading: string };
  const loadPreview = loadProductionComponents(preview);
  const { BundleShowcasePanelTemplate: previewTemplate, BundleShowcasePanelStyles: previewStyles } = loadPreview(
    "components/bundle-showcase-panel.cjs",
  ) as { BundleShowcasePanelTemplate: HTMLTemplateElement; BundleShowcasePanelStyles: string };
  expect(previewTemplate.innerHTML).not.toMatch(/>\n +</);
  expect(previewTemplate.content.querySelector("desc")?.textContent).toBe(graphicDescription);
  const previewChild = previewTemplate.content.querySelector('[data-figma-instance="Placed Signal Badge"]');
  expect(previewChild?.getAttribute("data-figma-variant-tone")).toBe(tones[1]);
  expect(previewStyles).toContain("var(" + fill);
  expect(previewStyles).not.toContain("\n");

  const load = loadProductionComponents(compact);
  const { BundleShowcasePanel, BundleShowcasePanelChildName, BundleShowcasePanelStyles, BundleShowcasePanelTemplate } =
    load("components/bundle-showcase-panel.cjs") as {
      BundleShowcasePanel: GeneratedElement<Panel>;
      BundleShowcasePanelChildName: Record<"PlacedSignalBadge", string>;
      BundleShowcasePanelStyles: string;
      BundleShowcasePanelTemplate: HTMLTemplateElement;
    };
  const { BundleSignalBadge, BundleSignalBadgeToneValue, BundleSignalBadgeVariantType } = load(
    "components/bundle-signal-badge.cjs",
  ) as {
    BundleSignalBadge: GeneratedElement<Badge>;
    BundleSignalBadgeToneValue: Record<"QuietDesktopTone" | "LoudDesktopTone", string>;
    BundleSignalBadgeVariantType: Record<"Tone", string>;
  };
  expect(BundleShowcasePanel.TAG).toBe("figmatic-bundle-showcase-panel-v8-4-0");
  expect(String(BundleShowcasePanel)).toBe(BundleShowcasePanel.TAG);
  expect(BundleShowcasePanelStyles).toContain("var(" + compactFill);
  expect(BundleShowcasePanelStyles).not.toContain(fill);
  expect(BundleShowcasePanelStyles).not.toContain("\n");
  expect(BundleShowcasePanelTemplate.innerHTML).not.toMatch(/>\s+</);
  expect(BundleShowcasePanelTemplate.content.querySelector("desc")?.textContent).toBe(graphicDescription);
  expect(BundleSignalBadgeToneValue.LoudDesktopTone.length).toBeLessThan(tones[1].length);
  expect(BundleShowcasePanelChildName.PlacedSignalBadge.length).toBeLessThan("Placed Signal Badge".length);
  expect(panelIds.enumValues["Placed Signal Badge"]).toBe(BundleShowcasePanelChildName.PlacedSignalBadge);
  expect(panelIds.enumValues).not.toHaveProperty(tones[0]);
  expect(panelIds.enumValues).not.toHaveProperty(tones[1]);
  expect(panelIds.enumValues).not.toHaveProperty("Tone");
  expect(badgeIds.enumValues.Tone).toBe(BundleSignalBadgeVariantType.Tone);
  expect(badgeIds.enumValues[tones[0]]).toBe(BundleSignalBadgeToneValue.QuietDesktopTone);
  expect(badgeIds.enumValues[tones[1]]).toBe(BundleSignalBadgeToneValue.LoudDesktopTone);
  expect(badgeIds.enumValues).not.toHaveProperty("Placed Signal Badge");
  expect(fieldIds.enumValues).not.toHaveProperty(tones[1]);
  const loudClass = badgeIds.variantClasses["variant-tone-loud-desktop-tone"];
  const quietClass = badgeIds.variantClasses["variant-tone-quiet-desktop-tone"];
  expect(loudClass).toMatch(/^v\d+$/);
  expect(quietClass).toMatch(/^v\d+$/);
  expect(quietClass).not.toBe(loudClass);
  expect(panelIds.variantClasses).not.toHaveProperty("variant-tone-loud-desktop-tone");
  const declaration = assets.get("components/bundle-signal-badge.d.cts");
  expect(declaration).toContain(JSON.stringify(BundleSignalBadgeToneValue.LoudDesktopTone));
  expect(declaration).not.toContain(tones[1]);
  checkProductionTypes(compact, {
    childName: BundleShowcasePanelChildName.PlacedSignalBadge,
    toneType: BundleSignalBadgeVariantType.Tone,
    loudTone: BundleSignalBadgeToneValue.LoudDesktopTone,
    toneAttribute: badgeIds.attributes[variantAttribute],
    panelFill: compactFill,
    loudClass,
  });

  const host = new BundleShowcasePanel();
  document.body.append(host);
  try {
    const child = host.getChildInstance(BundleShowcasePanelChildName.PlacedSignalBadge);
    if (!child) throw new Error("Expected the nested signal badge");
    expect(child).toBeInstanceOf(BundleSignalBadge);
    const { Tone } = BundleSignalBadgeVariantType;
    const { LoudDesktopTone, QuietDesktopTone } = BundleSignalBadgeToneValue;
    expect(child.getVariant(Tone)).toEqual([LoudDesktopTone]);
    expect(child.getAttribute(panelIds.attributes[variantAttribute])).toBe(LoudDesktopTone);
    expect(child.classList.contains(loudClass)).toBe(true);
    expect(child.classList.contains("variant-tone-loud-desktop-tone")).toBe(false);
    const label = child.querySelector<HTMLElement>(`[${badgeIds.attributes["data-figma-text"]}]`);
    expect(label?.style.color).toBe("rgb(255, 0, 0)");
    child.setAttribute(badgeIds.attributes[paintAttribute], "#112233");
    expect(label?.style.color).toBe("rgb(17, 34, 51)");
    host.panelHeading = "Localized heading";
    child.statusMessage = "Localized message";
    expect(host.textContent).toContain("Localized heading");
    expect(label?.textContent).toBe("Localized message");
    child.setAttribute(badgeIds.attributes["data-status-message"], "Dynamic text");
    expect(child.statusMessage).toBe("Dynamic text");
    child.setAttribute(badgeIds.attributes[variantAttribute], QuietDesktopTone);
    expect(child.getVariant(Tone)).toEqual([QuietDesktopTone]);
    expect(child.classList.contains(quietClass)).toBe(true);
    expect(child.classList.contains(loudClass)).toBe(false);
    child.setVariant(Tone, [LoudDesktopTone]);
    expect(child.getVariant(Tone)).toEqual([LoudDesktopTone]);
    expect(child.classList.contains(loudClass)).toBe(true);
    host.style.setProperty(compactFill, "#112233");
    expect(host.style.getPropertyValue(compactFill)).toBe("#112233");
  } finally {
    host.remove();
  }

  const { DemoField } = load("components/demo-field.cjs") as { DemoField: GeneratedElement<GeneratedInput> };
  const field = new DemoField();
  field.setAttribute("aria-label", "Find a product");
  field.placeholder = "Search";
  document.body.append(field);
  try {
    const input = field.querySelector<HTMLInputElement>("input");
    expect(input).toBeInstanceOf(HTMLInputElement);
    expect(field.input).toBe(input);
    expect(input?.type).toBe("text");
    expect(input?.getAttribute("aria-label")).toBe("Find a product");
    expect(input?.placeholder).toBe("Search");
    field.value = "One product";
    expect(input?.value).toBe("One product");
  } finally {
    field.remove();
  }
}, 30_000);

test("exposes text from a fallback instance snapshot on the enclosing component", async () => {
  const id = "external-copy-host";
  const preview = "External instance preview";
  const host = {
    id,
    name: "External Copy Host",
    type: NodeType.Component,
    children: [
      {
        id: "external-instance",
        name: "External Instance",
        type: NodeType.Instance,
        componentId: "missing-definition",
        children: [{ ...label("Iexternal-instance;external-caption", preview), name: "Caption" }],
      },
    ],
  };
  const [page] = fixture.document.children;
  const parsers = createHtmlParsers();
  const processor = new InspectableHtmlProcessor({}, parsers);
  const files = await exportFixture(
    "external-copy-snapshot",
    {
      ...fixture,
      document: { ...fixture.document, children: [{ ...page, children: [host] }] },
      components: { [id]: metadata(host.name) },
      componentSets: {},
    },
    { parsers, processor },
  );
  const moduleName = "components/external-copy-host.ts";
  expect(files[moduleName]).not.toContain(preview);
  expect(processor.descriptions.get(moduleName)?.variants[0].texts).toEqual([
    expect.objectContaining({ attribute: "data-caption", value: preview }),
  ]);

  const { ExternalCopyHost } = loadGenerated(files, "./components/external-copy-host.js") as {
    ExternalCopyHost: GeneratedElement;
  };
  const element = new ExternalCopyHost();
  document.body.append(element);
  try {
    const copy = element.querySelector("[data-figma-instance-snapshot] [data-figma-text]");
    expect(copy?.textContent).toBe("");
    element.setAttribute("data-caption", "Localized external copy");
    expect(copy?.textContent).toBe("Localized external copy");
    element.removeAttribute("data-caption");
    expect(copy?.textContent).toBe("");
  } finally {
    element.remove();
  }
});

test("registers different consuming package versions from the same generated component modules", async () => {
  const version = "Figma revision 43";
  const files = await exportFixture("synthetic-html-package-versions", { ...fixture, version });
  expect(files["components/demo-button.ts"]).not.toContain(version);
  const first = loadGenerated(files, "./components/demo-button.js", { version: "4.5.6" })
    .DemoButton as GeneratedElement;
  const second = loadGenerated(files, "./components/demo-button.js", { version: "7.8.9" })
    .DemoButton as GeneratedElement;
  expect(first.VERSION).toBe("4.5.6");
  expect(first.TAG).toBe("figmatic-demo-button-v4-5-6");
  expect(second.VERSION).toBe("7.8.9");
  expect(second.TAG).toBe("figmatic-demo-button-v7-8-9");
  expect(customElements.get(first.TAG)).toBe(first);
  expect(customElements.get(second.TAG)).toBe(second);

  const container = document.createElement("div");
  container.innerHTML = /* language=HTML */ `<${first}></${first}><${second}></${second}>`;
  document.body.append(container);
  try {
    expect(container.children[0]).toBeInstanceOf(first);
    expect(container.children[1]).toBeInstanceOf(second);
    expect(container.children[0].querySelector("figmatic-demo-icon-v4-5-6")).toBeInstanceOf(
      customElements.get("figmatic-demo-icon-v4-5-6"),
    );
    expect(container.children[1].querySelector("figmatic-demo-icon-v7-8-9")).toBeInstanceOf(
      customElements.get("figmatic-demo-icon-v7-8-9"),
    );
  } finally {
    container.remove();
  }
});

test("supports a configurable consuming package manifest import", async () => {
  const manifestImport = "../build-manifest.json";
  const files = await exportFixture(
    "synthetic-html-manifest-path",
    fixture,
    createHtmlPlugin({ packageJsonImport: manifestImport }),
  );
  expect(files["components/demo-button.ts"]).toContain(`from "${manifestImport}" with { type: "json" };`);
  const { DemoButton } = loadGenerated(files, "./components/demo-button.js", { version: "2.0.0" }, manifestImport) as {
    DemoButton: GeneratedElement;
  };
  expect(DemoButton.TAG).toBe("figmatic-demo-button-v2-0-0");
});

test("exports simultaneous variant values and moves interaction labels into CSS", async () => {
  const names = [
    "Mode=Compact",
    "Mode=Compact; Detailed",
    "Mode=Compact; Detailed, Interaction=Hover",
    "Mode=Compact; Detailed, Interaction=Active",
    "Mode=Compact; Detailed, Interaction=Hover; active",
  ];
  const variants = names.map((name, index) => ({
    id: `card-${index}`,
    name,
    type: NodeType.Component,
    explicitVariableModes: { palette: index === 0 ? "compact" : "detailed" },
    children: [{ ...label(`card-label-${index}`, name), name: "Card text", style: { fontSize: 12 + index } }],
  }));
  const files = await exportFixture("synthetic-combined-variants", {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "page",
          name: "Components",
          type: NodeType.Canvas,
          children: [
            {
              id: "card",
              name: "Combo Card",
              type: NodeType.ComponentSet,
              children: variants,
              componentPropertyDefinitions: {
                Mode: { type: "VARIANT", defaultValue: "Compact", variantOptions: ["Compact", "Compact; Detailed"] },
                Interaction: { type: "VARIANT", defaultValue: "Hover", variantOptions: ["Hover", "Active"] },
              },
            },
          ],
        },
      ],
    },
    components: Object.fromEntries(variants.map(({ id, name }) => [id, metadata(name, "card")])),
    componentSets: { card: metadata("Combo Card") },
  });
  const emitted = loadGenerated(files, "./components/combo-card.js") as {
    ComboCard: GeneratedElement<FigmaticComponent<{ Mode: "Compact" | "Detailed" }>>;
    ComboCardVariantType: Record<string, string>;
    ComboCardModeValue: Record<string, string>;
    ComboCardStyles: string;
  };
  const source = files["components/combo-card.ts"];
  expect(source).not.toMatch(/ComboCard(?:ChildInstances|ChildName)|variantSelectors|data-figma-visual/);
  expect(emitted.ComboCardVariantType).toEqual({ Mode: "Mode" });
  expect(emitted.ComboCardModeValue).toEqual({ Compact: "Compact", Detailed: "Detailed" });
  expect(emitted.ComboCardStyles).toContain(".v0.v1:hover");
  expect(emitted.ComboCardStyles).toContain(".v0.v1:active:hover");
  expect(emitted.ComboCardStyles).not.toContain(".variant-");
  expect(source).toContain("instanceAttributes");
  expect(source).not.toMatch(/--figmatic-active-variant|hasInteractiveVariants/);
  const card = new emitted.ComboCard();
  card.classList.add("checkout-card", "visible");
  document.body.append(card);
  try {
    expect([...card.classList].sort()).toEqual(["checkout-card", "fv0", "v0", "variant-mode-compact", "visible"]);
    expect(card.firstElementChild?.getAttribute("data-figma-modes")).toBe("palette-compact");
    card.setVariant("Mode", ["Compact", "Detailed"]);
    expect(card.firstElementChild?.getAttribute("data-figma-modes")).toBe("palette-detailed");
    expect([...card.classList].sort()).toEqual([
      "checkout-card",
      "v0",
      "v1",
      "variant-mode-compact",
      "variant-mode-detailed",
      "visible",
    ]);
    expect(card.getVariant("Mode")).toEqual(["Compact", "Detailed"]);
    card.setVariant("Mode", ["Detailed"]);
    expect(card.getVariant("Mode")).toEqual(["Detailed"]);
    expect([...card.classList].sort()).toEqual(["checkout-card", "fv0", "v0", "variant-mode-compact", "visible"]);
    expect(card.firstElementChild?.getAttribute("data-figma-modes")).toBe("palette-compact");
  } finally {
    card.remove();
  }
});

test.each([
  { name: "builtin", options: undefined, separator: ";", preferred: "Default", version: "6.0.0" },
  { name: "comma", options: { variantSeparator: "," }, separator: ",", preferred: "Default", version: "6.2.0" },
  {
    name: "configured",
    options: { variantSeparator: "|", defaultVariant: "Rest" },
    separator: "|",
    preferred: "Rest",
    version: "6.1.0",
  },
])(
  "initializes every selectable type and anchors CSS states for $name settings",
  async ({ name, options, separator, preferred, version }) => {
    const values = (...parts: string[]) => parts.join(`${separator} `);
    const labels = [
      `Mode=Strong, Size=Small, State=${preferred}`,
      `Mode=${preferred}, Size=Small, State=${preferred}`,
      `Mode=${preferred}, Size=Large, State=${preferred}`,
      `Mode=${values("Hover", "Active")}, Size=Small, State=${preferred}`,
      "State=Focus",
      `Mode=${values("Strong", "Hover")}, Size=Small, State=${preferred}`,
      `Mode=${values("Strong", "Detailed", "Hover")}, Size=Small, State=${preferred}`,
      `Mode=${values("Strong", "Detailed")}, Size=Small, State=${preferred}`,
    ];
    const variants = labels.map((name, index) => ({
      id: `selection-${index}`,
      name,
      type: NodeType.Component,
      children: [{ ...label(`selection-label-${index}`, name), style: { fontSize: 12 + index } }],
    }));
    const files = await exportFixture(
      `synthetic-${name}-variant-defaults`,
      {
        document: {
          id: "document",
          type: NodeType.Document,
          children: [
            {
              id: "page",
              name: "Components",
              type: NodeType.Canvas,
              children: [
                {
                  id: "selection",
                  name: "Selection Card",
                  type: NodeType.ComponentSet,
                  children: variants,
                  componentPropertyDefinitions: {
                    Mode: {
                      type: "VARIANT",
                      defaultValue: "Strong",
                      variantOptions: ["Strong", preferred, values("Hover", "Active"), values("Strong", "Detailed")],
                    },
                    Size: { type: "VARIANT", defaultValue: "Large", variantOptions: ["Small", "Large"] },
                    State: { type: "VARIANT", defaultValue: preferred, variantOptions: [preferred, "Focus"] },
                  },
                },
              ],
            },
          ],
        },
        components: Object.fromEntries(variants.map(({ id, name }) => [id, metadata(name, "selection")])),
        componentSets: { selection: metadata("Selection Card") },
      },
      options ? createHtmlPlugin(options) : undefined,
    );
    const { SelectionCard, SelectionCardVariantType, SelectionCardModeValue, SelectionCardStyles } = loadGenerated(
      files,
      "./components/selection-card.js",
      { version },
    ) as {
      SelectionCard: GeneratedElement<FigmaticComponent<{ Mode: string; Size: string }>>;
      SelectionCardVariantType: Record<string, string>;
      SelectionCardModeValue: Record<string, string>;
      SelectionCardStyles: string;
    };
    expect(SelectionCardVariantType).toEqual({ Mode: "Mode", Size: "Size" });
    expect(SelectionCardModeValue).toEqual({ Strong: "Strong", [preferred]: preferred, Detailed: "Detailed" });
    const preferredClass = "variant-mode-" + preferred.toLowerCase();
    expect(SelectionCardStyles).toContain(".v2.v1:active:hover");
    expect(SelectionCardStyles).toContain(".v2.v1:focus");
    expect(SelectionCardStyles).not.toContain(".v2.v3:active:hover");
    expect(SelectionCardStyles).toContain(".v0.v1.fv0:hover");
    expect(SelectionCardStyles).toContain(".v0.v4.v1:hover");
    expect(SelectionCardStyles).not.toContain(".variant-");
    const card = new SelectionCard();
    card.setAttribute("data-figma-variant-mode", "");
    card.setAttribute("data-figma-variant-size", "");
    document.body.append(card);
    try {
      expect(card.getVariant("Mode")).toEqual([preferred]);
      expect(card.getVariant("Size")).toEqual(["Small"]);
      expect([...card.classList].sort()).toEqual(["v1", "v2", preferredClass, "variant-size-small"]);
      card.setVariant("Mode", ["Strong", "Detailed"]);
      expect([...card.classList].sort()).toEqual([
        "v0",
        "v1",
        "v4",
        "variant-mode-detailed",
        "variant-mode-strong",
        "variant-size-small",
      ]);
      card.setVariant("Mode", []);
      expect(card.getVariant("Mode")).toEqual([preferred]);
      expect([...card.classList].sort()).toEqual(["v1", "v2", preferredClass, "variant-size-small"]);
    } finally {
      card.remove();
    }
  },
);

test.each([
  { name: "all-pseudo", labels: ["State=Hover", "State=Active"], baseline: 0 },
  { name: "pseudo-first", labels: ["State=Hover", "Default", "State=Active"], baseline: 1 },
])(
  "omits empty records from $name interaction sets while preserving CSS states",
  async ({ name, labels, baseline }) => {
    const variants = labels.map((name, index) => ({
      id: `variant-${index}`,
      name,
      type: NodeType.Component,
      children: [{ ...label(`label-${index}`, name), style: { fontSize: 12 + index } }],
    }));
    const files = await exportFixture(`synthetic-${name}-interaction-set`, {
      document: {
        id: "document",
        type: NodeType.Document,
        children: [
          {
            id: "page",
            name: "Components",
            type: NodeType.Canvas,
            children: [
              {
                id: "interactions",
                name: "Interaction Card",
                type: NodeType.ComponentSet,
                children: variants,
                componentPropertyDefinitions: {
                  State: { type: "VARIANT", defaultValue: "Hover", variantOptions: ["Hover", "Active"] },
                },
              },
            ],
          },
        ],
      },
      components: Object.fromEntries(variants.map(({ id, name }) => [id, metadata(name, "interactions")])),
      componentSets: { interactions: metadata("Interaction Card") },
    });
    const source = files["components/interaction-card.ts"];
    expect(source).not.toMatch(
      /InteractionCard(?:Variants|VariantType|ChildInstances|ChildName)|variantSelectors|data-figma-visual/,
    );

    const { InteractionCard, InteractionCardStyles } = loadGenerated(files, "./components/interaction-card.js", {
      version: `1.2.${baseline}`,
    }) as {
      InteractionCard: GeneratedElement<HTMLElement & { label: string | undefined }>;
      InteractionCardStyles: string;
    };
    expect(InteractionCardStyles).toMatch(/\.v0(?:\.fv\w+)?:hover/);
    expect(InteractionCardStyles).toMatch(/\.v0(?:\.fv\w+)?:active/);
    const card = new InteractionCard();
    expect(card.label).toBeUndefined();
    document.body.append(card);
    try {
      expect([...card.classList]).toEqual(expect.arrayContaining(["variant-default", "v0"]));
    } finally {
      card.remove();
    }
  },
);

test("uses fallback versioned tags for circular instances and accepts literal runtime text", async () => {
  const text = "Keep `${notASubstitution}` and C:\\example.";
  const whitespace = "\n  ";
  const panel = {
    id: "panel",
    name: "Cycle Panel",
    type: NodeType.Component,
    children: [
      label("panel-label", text),
      label("panel-whitespace", whitespace),
      { id: "panel-badge", name: "Badge", type: NodeType.Instance, componentId: "badge" },
      { id: "panel-self", name: "Panel copy", type: NodeType.Instance, componentId: "panel" },
    ],
  };
  const badge = {
    id: "badge",
    name: "Cycle Badge",
    type: NodeType.Component,
    children: [{ id: "badge-panel", name: "Panel", type: NodeType.Instance, componentId: "panel" }],
  };
  const files = await exportFixture("synthetic-circular-html-export", {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [{ id: "page", name: "Components", type: NodeType.Canvas, children: [panel, badge] }],
    },
    components: { panel: metadata("Cycle Panel"), badge: metadata("Cycle Badge") },
  });
  expect(files["components/cycle-panel.ts"]).not.toMatch(/CyclePanel(?:Variants|VariantType)|variantOptions/);
  checkGeneratedTypes(
    files,
    `
      import { CyclePanel, CyclePanelChildName } from "./components/cycle-panel.js";
      import { CycleBadge, CycleBadgeChildName } from "./components/cycle-badge.js";
      const badge: CycleBadge | undefined = new CyclePanel().getChildInstance(CyclePanelChildName.Badge);
      const panel: CyclePanel | undefined = badge?.getChildInstance(CycleBadgeChildName.Panel);
      const copy: CyclePanel | undefined = panel?.getChildInstance(CyclePanelChildName.PanelCopy);
    `,
  );
  const { CyclePanel: Panel, CyclePanelChildInstances } = loadGenerated(files, "./components/cycle-panel.js", {}) as {
    CyclePanel: GeneratedElement;
    CyclePanelChildInstances: { Badge: () => readonly CustomElementConstructor[] };
  };
  expect(CyclePanelChildInstances.Badge()).toEqual([customElements.get("figmatic-cycle-badge-v1")]);
  const instance = new Panel();
  document.body.append(instance);
  try {
    expect(Panel.TAG).toBe("figmatic-cycle-panel-v1");
    const ownedText = Array.from(instance.querySelectorAll("[data-figma-text]")).filter(
      (layer) => !layer.closest("[data-figma-instance]"),
    );
    expect(ownedText.map((layer) => layer.textContent)).toEqual(["", ""]);
    instance.setAttribute("data-label", text);
    instance.setAttribute("data-label-2", whitespace);
    expect(ownedText.map((layer) => layer.textContent)).toEqual([text, whitespace]);
    expect(instance.querySelector("figmatic-cycle-badge-v1")).toBeInstanceOf(
      customElements.get("figmatic-cycle-badge-v1"),
    );
  } finally {
    instance.remove();
  }
});

test("uses local enum references in cyclic templates and escapes literal variant separators and HTML", async () => {
  const special = 'Closed, \\ "<&"';
  const panel = {
    id: "enum-panel",
    name: "Enum Cycle Panel",
    type: NodeType.Component,
    children: [{ id: "panel-badge", name: "Badge", type: NodeType.Instance, componentId: "badge-selected" }],
  };
  const makeBadge = (id: string, name: string) => ({
    id,
    name,
    type: NodeType.Component,
    children: [{ id: `${id}-panel`, name: "Panel", type: NodeType.Instance, componentId: panel.id }],
  });
  const badgeDefault = makeBadge("badge-default", "State=Default, state=Default");
  const badgeSelected = makeBadge("badge-selected", `State=${special}; Star, state=Other`);
  const badgeSet = {
    id: "badge-set",
    name: "Enum Cycle Badge",
    type: NodeType.ComponentSet,
    children: [badgeDefault, badgeSelected],
  };
  const page = { ...fixture.document.children[0], children: [panel, badgeSet] };
  const files = await exportFixture("cyclic-variant-attributes", {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components: {
      [panel.id]: metadata(panel.name),
      [badgeDefault.id]: metadata(badgeDefault.name, badgeSet.id),
      [badgeSelected.id]: metadata(badgeSelected.name, badgeSet.id),
    },
    componentSets: { [badgeSet.id]: metadata(badgeSet.name) },
  });
  const source = files["components/enum-cycle-panel.ts"];
  expect(source).toContain('import { EnumCycleBadge } from "./enum-cycle-badge.js";');
  expect(source).toContain("enum $EnumCycleBadgeStateValue {");
  expect(source).toContain(
    'data-figma-variant-state="${escapeVariantAttributeValue($EnumCycleBadgeStateValue.Closed)},${$EnumCycleBadgeStateValue.Star}"',
  );
  expect(source).toContain('data-figma-variant-state-2="${$EnumCycleBadgeState2Value.Other}"');
  expect(files["components/enum-cycle-badge.ts"]).toContain(
    [
      "  protected static override readonly variantAttributes = {",
      '    "data-figma-variant-state": EnumCycleBadgeVariantType.State,',
      '    "data-figma-variant-state-2": EnumCycleBadgeVariantType.State2,',
      "  } as const satisfies Record<string, EnumCycleBadgeVariantType>;",
    ].join("\n"),
  );
  checkGeneratedTypes(files, "");

  const { EnumCyclePanel: Panel } = loadGenerated(files, "./components/enum-cycle-panel.js") as {
    EnumCyclePanel: GeneratedElement<
      FigmaticComponent<Record<never, never>, { Badge: FigmaticComponent<{ State: string; state: string }> }>
    >;
  };
  const element = new Panel();
  document.body.append(element);
  try {
    const badge = element.getChildInstance("Badge");
    expect(badge?.getAttribute("data-figma-variant-state")).toBe(`${formatVariantAttributeValue(special)},Star`);
    expect(badge?.getVariant("State")).toEqual([special, "Star"]);
    expect(badge?.getVariant("state")).toEqual(["Other"]);
  } finally {
    element.remove();
  }
});

test("uses readable and collision-safe paint attributes for child frame and text layers", async () => {
  const solid = (r: number, g: number, b: number) => ({ type: "SOLID", color: { r, g, b, a: 1 } });
  const frame = (id: string, name: string) => ({ id, name, type: NodeType.Frame, fills: [solid(1, 0, 0)] });
  const layers = [
    { node: frame("b", "Panel Surface"), paint: solid(1, 1, 0) },
    { node: frame("c", "Panel Surface 2"), paint: solid(1, 0, 1) },
    { node: frame("a", "PanelSurface"), paint: solid(0, 1, 0) },
    { node: { ...label("d", "Label"), name: "Label & Ink", fills: [solid(1, 1, 1)] }, paint: solid(0, 0, 1) },
  ];
  const child = {
    id: "paint-child",
    name: "Paint Child",
    type: NodeType.Component,
    children: layers.map(({ node }) => node),
  };
  const instanceId = "paint-instance";
  const instance = {
    id: instanceId,
    name: "Painted",
    type: NodeType.Instance,
    componentId: child.id,
    children: layers.map(({ node, paint }) => ({ ...node, id: `I${instanceId};${node.id}`, fills: [paint] })),
    overrides: layers.map(({ node }) => ({ id: `I${instanceId};${node.id}`, overriddenFields: ["fills"] })),
  };
  const parent = { id: "paint-parent", name: "Paint Parent", type: NodeType.Component, children: [instance] };
  const page = { ...fixture.document.children[0], children: [parent, child] };
  const files = await exportFixture("per-layer-paint-attributes", {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components: { [child.id]: metadata(child.name), [parent.id]: metadata(parent.name) },
    componentSets: {},
  });
  const source = files["components/paint-parent.ts"];
  const childSource = files["components/paint-child.ts"];
  const bindings = [
    ["panel-surface-background", "a", "background", "#00ff00"],
    ["panel-surface-3-background", "b", "background", "#ffff00"],
    ["panel-surface-2-background", "c", "background", "#ff00ff"],
    ["label-ink-color", "d", "color", "#0000ff"],
  ] as const;
  for (const [name, id, property, paint] of bindings) {
    const attr = `data-figma-paint-${name}`;
    expect(source).toContain(`${attr}="${paint}"`);
    expect(childSource).toContain(`${JSON.stringify(attr)}:${JSON.stringify({ layer: id, property })}`);
  }
  expect(source).not.toContain("data-figma-paints=");
  const { PaintParent: Parent } = loadGenerated(files, "./components/paint-parent.js") as {
    PaintParent: GeneratedElement<FigmaticComponent<Record<never, never>, { Painted: FigmaticComponent }>>;
  };
  const element = new Parent();
  document.body.append(element);
  try {
    const painted = element.getChildInstance("Painted");
    const style = (id: string) => painted?.querySelector<HTMLElement>(`[data-figma-layer="${id}"]`)?.style;
    expect(style("a")?.backgroundColor).toBe("rgb(0, 255, 0)");
    expect(style("b")?.backgroundColor).toBe("rgb(255, 255, 0)");
    expect(style("c")?.backgroundColor).toBe("rgb(255, 0, 255)");
    expect(style("d")?.color).toBe("rgb(0, 0, 255)");
    painted?.setAttribute("data-figma-paint-panel-surface-3-background", "#00ffff");
    painted?.setAttribute("data-figma-paint-label-ink-color", "#112233");
    expect(style("b")?.backgroundColor).toBe("rgb(0, 255, 255)");
    expect(style("a")?.backgroundColor).toBe("rgb(0, 255, 0)");
    expect(style("c")?.backgroundColor).toBe("rgb(255, 0, 255)");
    expect(style("d")?.color).toBe("rgb(17, 34, 51)");
  } finally {
    element.remove();
  }
});

test("exports configured components as SVG and maps authored paints to reactive layer attributes", async () => {
  const shape = {
    id: "outline",
    name: "Outline",
    type: NodeType.Vector,
    fills: [
      {
        type: "SOLID",
        color: { r: 0, g: 0, b: 1, a: 1 },
        boundVariables: { color: alias("field-fill") },
      },
    ],
  };
  const makeVariant = (id: string, name: string) => ({
    id,
    name,
    type: NodeType.Component,
    size: { x: 16, y: 16 },
    children: [{ ...shape, id: `${id}-outline` }],
  });
  const primary = makeVariant("svg-primary", "State=Default");
  const alternate = makeVariant("svg-alternate", "State=Alternate");
  const fallback = makeVariant("svg-fallback", "State=Fallback");
  const set = {
    id: "svg-set",
    name: "Asset Shape",
    type: NodeType.ComponentSet,
    exportSettings: [{ format: ExportFormat.PNG }],
    children: [primary, alternate, fallback],
  };
  const live = {
    ...makeVariant("live-shape", "Live Shape"),
    exportSettings: [{ format: ExportFormat.PNG }],
    children: [label("live-shape-label", "Live preview caption")],
  };
  const svg = (id: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path data-node-id="${id}-outline" d="M1 1L12 1L12 12Z" fill="#0000FF" stroke="#010203"/>
    </svg>`;
  const download = jest.spyOn(Figmatic, "downloadGraphics").mockResolvedValue({
    [primary.id]: svg(primary.id),
    [alternate.id]: svg(alternate.id),
  });
  try {
    const page = { ...fixture.document.children[0], children: [set, live] };
    const files = await exportFixture("inline-svg-graphics", {
      ...fixture,
      document: { ...fixture.document, children: [page] },
      components: {
        ...Object.fromEntries(set.children.map((variant) => [variant.id, metadata(variant.name, set.id)])),
        [live.id]: metadata(live.name),
      },
      componentSets: { [set.id]: metadata(set.name) },
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0]?.[0].map(({ id }) => id)).toEqual([primary.id, alternate.id, fallback.id]);
    expect(download.mock.calls[0]?.slice(1)).toEqual([ExportFormat.SVG, 1, { svgIncludeNodeId: true }]);
    expect(files["components/live-shape.ts"]).not.toContain("data-figma-export-svg");
    expect(files["components/live-shape.ts"]).not.toContain("Live preview caption");
    expect(files["components/live-shape.ts"]).toContain("data-figma-text");
    expect(files["tokens.css"]).toContain("--figma-forms-field-fill");

    const { AssetShape } = loadGenerated(files, "./components/asset-shape.js") as { AssetShape: GeneratedElement };
    const element = new AssetShape();
    element.setAttribute("data-figma-svg-outline-fill", "#ff0000");
    document.body.append(element);
    try {
      const paths = [...element.querySelectorAll<SVGPathElement>("svg path")];
      expect(paths).toHaveLength(2);
      for (const path of paths) {
        expect(path.getAttribute("fill")).toBe("var(--figma-forms-field-fill, #0000FF)");
        expect(path.style.fill).toBe("#ff0000");
      }
      element.setAttribute("data-figma-svg-outline-stroke", "#ff6600");
      expect(paths[0]?.style.stroke).toBe("#ff6600");
      element.removeAttribute("data-figma-svg-outline-fill");
      expect(paths[0]?.style.fill).toBe("");
    } finally {
      element.remove();
    }
  } finally {
    download.mockRestore();
  }
});

test("preserves live hover variants in graphic component sets and exports independent artwork", async () => {
  const defaultQuote = {
    id: "interactive-default",
    name: "State=Default",
    type: NodeType.Component,
    children: [label("interactive-default-label", "Default price")],
  };
  const hoverQuote = {
    id: "interactive-hover",
    name: "State=Hover",
    type: NodeType.Component,
    fills: [
      {
        type: "SOLID",
        color: { r: 0, g: 0, b: 1, a: 1 },
        boundVariables: { color: alias("field-fill") },
      },
    ],
    children: [label("interactive-hover-label", "Hovered price")],
  };
  const quoteSet = {
    id: "interactive-quote",
    name: "Interactive Quote",
    type: NodeType.ComponentSet,
    children: [defaultQuote, hoverQuote],
  };
  const wrapper = {
    id: "interactive-wrapper",
    name: "Interactive Wrapper",
    type: NodeType.Component,
    children: [{ id: "wrapped-price", name: "Wrapped price", type: NodeType.Instance, componentId: defaultQuote.id }],
  };
  const artwork = {
    id: "interactive-decoration",
    name: "Decoration",
    type: NodeType.Frame,
    size: { x: 8, y: 8 },
    exportSettings: [{ format: ExportFormat.PNG }],
    children: [{ id: "artwork-shape", name: "Decoration shape", type: NodeType.Rectangle, size: { x: 8, y: 8 } }],
  };
  const defaultPanel = {
    id: "graphic-panel-default",
    name: "State=Default",
    type: NodeType.Component,
    children: [
      artwork,
      { id: "live-price", name: "Live price", type: NodeType.Instance, componentId: defaultQuote.id },
    ],
  };
  const alternatePanel = {
    id: "graphic-panel-alternate",
    name: "State=Alternate",
    type: NodeType.Component,
    children: [{ id: "price-wrapper", name: "Price wrapper", type: NodeType.Instance, componentId: wrapper.id }],
  };
  const staticPanel = {
    id: "graphic-panel-static",
    name: "State=Static",
    type: NodeType.Component,
    size: { x: 8, y: 8 },
    children: [{ id: "static-shape", name: "Panel artwork", type: NodeType.Rectangle, size: { x: 8, y: 8 } }],
  };
  const panelSet = {
    id: "graphic-panel",
    name: "Graphic Panel",
    type: NodeType.ComponentSet,
    exportSettings: [{ format: ExportFormat.PNG }],
    children: [defaultPanel, alternatePanel, staticPanel],
  };
  const artPath = "M1 1L4 1L4 4Z";
  const staticPath = "M2 2L5 2L5 5Z";
  const svg = (path: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8"><path d="${path}" fill="#000000"/></svg>`;
  const download = jest.spyOn(Figmatic, "downloadGraphics").mockResolvedValue({
    [artwork.id]: svg(artPath),
    [staticPanel.id]: svg(staticPath),
  });
  try {
    const page = { ...fixture.document.children[0], children: [panelSet, quoteSet, wrapper] };
    const files = await exportFixture("live-children-in-graphic-component-sets", {
      ...fixture,
      document: { ...fixture.document, children: [page] },
      components: {
        ...Object.fromEntries(panelSet.children.map((node) => [node.id, metadata(node.name, panelSet.id)])),
        ...Object.fromEntries(quoteSet.children.map((node) => [node.id, metadata(node.name, quoteSet.id)])),
        [wrapper.id]: metadata(wrapper.name),
      },
      componentSets: { [panelSet.id]: metadata(panelSet.name), [quoteSet.id]: metadata(quoteSet.name) },
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0]?.[0].map(({ id }) => id)).toEqual([artwork.id, staticPanel.id]);
    expect(files["components/interactive-quote.ts"]).toContain(".v0:hover");
    expect(files["components/interactive-quote.ts"]).not.toContain("data-figma-visual");
    expect(files["components/interactive-quote.ts"]).toContain("var(--figma-forms-field-fill, #0000ff)");
    checkGeneratedTypes(
      files,
      `import { GraphicPanel, GraphicPanelChildName } from "./components/graphic-panel.js";
      import { InteractiveQuote } from "./components/interactive-quote.js";
      import { InteractiveWrapper } from "./components/interactive-wrapper.js";
      const panel = new GraphicPanel();
      const quote: InteractiveQuote | undefined = panel.getChildInstance(GraphicPanelChildName.LivePrice);
      const wrapper: InteractiveWrapper | undefined = panel.getChildInstance(GraphicPanelChildName.PriceWrapper);`,
    );
    type LiveWrapper = FigmaticComponent<Record<never, never>, { "Wrapped price": FigmaticComponent }>;
    type Panel = FigmaticComponent<
      { State: "Default" | "Alternate" | "Static" },
      { "Live price": FigmaticComponent; "Price wrapper": LiveWrapper }
    >;
    const { GraphicPanel } = loadGenerated(files, "./components/graphic-panel.js") as {
      GraphicPanel: GeneratedElement<Panel>;
    };
    const panel = new GraphicPanel();
    try {
      document.body.append(panel);
      expect(panel.getChildInstance("Live price")?.localName).toBe("figmatic-interactive-quote-v1-2-3");
      expect(panel.querySelector(`svg[data-figma-export-svg] path[d="${artPath}"]`)).not.toBeNull();
      panel.setVariant("State", ["Alternate"]);
      const nested = panel.getChildInstance("Price wrapper")?.getChildInstance("Wrapped price");
      expect(nested?.localName).toBe("figmatic-interactive-quote-v1-2-3");
      panel.setVariant("State", ["Static"]);
      expect(panel.getChildInstance("Price wrapper")).toBeUndefined();
      expect(panel.querySelector(`svg[data-figma-export-svg] path[d="${staticPath}"]`)).not.toBeNull();
    } finally {
      panel.remove();
    }
  } finally {
    download.mockRestore();
  }
});

test("exports marked nested layers in unmarked variants while preserving live siblings", async () => {
  const ordinaryPath = "M0 0H3V3Z";
  const child = {
    id: "inline-layer-child",
    name: "Inline Layer Child",
    type: NodeType.Component,
    children: [label("live-child-label", "Live child content")],
  };
  const makeVariant = (state: "Default" | "Alternate", path: string) => {
    const id = `inline-layer-${state.toLowerCase()}`;
    const graphic = {
      id: `${id}-art`,
      name: "Marked artwork",
      type: NodeType.Frame,
      size: { x: 8, y: 8 },
      exportSettings: [{ format: ExportFormat.PNG }],
      children: [{ id: `${id}-shape`, name: "Artwork shape", type: NodeType.Rectangle, size: { x: 8, y: 8 } }],
    };
    return {
      node: {
        id,
        name: `State=${state}`,
        type: NodeType.Component,
        children: [
          {
            id: `${id}-wrapper`,
            name: "Live layout",
            type: NodeType.Frame,
            children: [
              graphic,
              {
                id: `${id}-marked-label`,
                name: "Marked caption",
                type: NodeType.Frame,
                size: { x: 8, y: 8 },
                exportSettings: [{ format: ExportFormat.PNG }],
                children: [label(`${id}-sibling-label`, "Preserved sibling label")],
              },
              {
                id: `${id}-ordinary-vector`,
                name: "Ordinary vector",
                type: NodeType.Vector,
                size: { x: 3, y: 3 },
                fillGeometry: [{ path: ordinaryPath, windingRule: "NONZERO" }],
                fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }],
              },
              {
                id: `${id}-child-instance`,
                name: "Nested label",
                type: NodeType.Instance,
                componentId: child.id,
                exportSettings: [{ format: ExportFormat.PNG }],
              },
            ],
          },
        ],
      },
      graphicId: graphic.id,
      path,
    };
  };
  const variants = [makeVariant("Default", "M1 1L4 1L4 4Z"), makeVariant("Alternate", "M2 1L6 1L6 5Z")];
  const set = {
    id: "inline-layer-set",
    name: "Layered Graphic",
    type: NodeType.ComponentSet,
    children: variants.map(({ node }) => node),
  };
  const download = jest
    .spyOn(Figmatic, "downloadGraphics")
    .mockResolvedValue(
      Object.fromEntries(
        variants.map(({ graphicId, path }) => [
          graphicId,
          `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8"><path d="${path}" fill="#000000"/></svg>`,
        ]),
      ),
    );
  try {
    const page = { ...fixture.document.children[0], children: [set, child] };
    const files = await exportFixture("nested-explicit-svg-exports", {
      ...fixture,
      document: { ...fixture.document, children: [page] },
      components: {
        ...Object.fromEntries(set.children.map((node) => [node.id, metadata(node.name, set.id)])),
        [child.id]: metadata(child.name),
      },
      componentSets: { [set.id]: metadata(set.name) },
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0]?.[0].map(({ id }) => id)).toEqual(variants.map(({ graphicId }) => graphicId));
    expect(download.mock.calls[0]?.slice(1)).toEqual([ExportFormat.SVG, 1, { svgIncludeNodeId: true }]);

    const { LayeredGraphic } = loadGenerated(files, "./components/layered-graphic.js") as {
      LayeredGraphic: GeneratedElement<
        FigmaticComponent<{ State: "Default" | "Alternate" }, { "Nested label": FigmaticComponent }>
      >;
    };
    const element = new LayeredGraphic();
    document.body.append(element);
    try {
      expect(
        [...element.querySelectorAll("svg[data-figma-export-svg] path")].map((path) => path.getAttribute("d")).sort(),
      ).toEqual(variants.map(({ path }) => path).sort());
      expect(element.querySelector(`svg:not([data-figma-export-svg]) path[d="${ordinaryPath}"]`)).not.toBeNull();
      expect(element.textContent?.trim()).toBe("");
      element.setAttribute("data-label", "Texte adjacent");
      expect(element.textContent).toContain("Texte adjacent");

      const nested = element.getChildInstance("Nested label");
      expect(nested?.localName).toBe("figmatic-inline-layer-child-v1-2-3");
      expect(nested?.textContent?.trim()).toBe("");
      const localizedText = "Texte imbriqu\u00e9";
      nested?.setAttribute("data-label", localizedText);
      expect(nested?.textContent?.trim()).toBe(localizedText);
      element.setVariant("State", ["Alternate"]);
      expect(element.getVariant("State")).toEqual(["Alternate"]);
      expect(element.getChildInstance("Nested label")?.textContent?.trim()).toBe(localizedText);
    } finally {
      element.remove();
    }
  } finally {
    download.mockRestore();
  }
});

test("exports scoped layout, effects, and variable overrides for one nested instance occurrence", async () => {
  const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
  const panel = {
    id: "override-panel",
    name: "Panel",
    type: NodeType.Rectangle,
    absoluteBoundingBox: box(2, 4, 18, 12),
    fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0, a: 1 } }],
  };
  const badge = {
    id: "override-badge",
    name: "Override Badge",
    type: NodeType.Component,
    absoluteBoundingBox: box(0, 0, 64, 40),
    children: [panel],
  };
  const badgeSlot = (id: string, x: number) => ({
    id,
    name: "Badge",
    type: NodeType.Instance,
    componentId: badge.id,
    absoluteBoundingBox: box(x, 0, 64, 40),
  });
  const first = badgeSlot("override-first-badge", 0);
  const second = badgeSlot("override-second-badge", 70);
  const row = {
    id: "override-row",
    name: "Override Row",
    type: NodeType.Component,
    absoluteBoundingBox: box(0, 0, 140, 50),
    children: [first, second],
  };
  const copyId = "override-row-copy";
  const firstId = `I${copyId};${first.id}`;
  const panelId = `${firstId};${panel.id}`;
  const changed = {
    ...panel,
    id: panelId,
    absoluteBoundingBox: box(9, 6, 25, 12),
    opacity: 0.5,
    fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 1, a: 1 }, boundVariables: { color: alias("field-fill") } }],
  };
  const rowInstance = {
    id: copyId,
    name: "Row",
    type: NodeType.Instance,
    componentId: row.id,
    absoluteBoundingBox: row.absoluteBoundingBox,
    children: [{ ...first, id: firstId, children: [changed] }],
    overrides: [{ id: panelId, overriddenFields: ["width", "x", "y", "fills", "boundVariables", "opacity"] }],
  };
  const outer = {
    id: "override-example",
    name: "Override Example",
    type: NodeType.Component,
    absoluteBoundingBox: box(0, 0, 150, 60),
    children: [
      rowInstance,
      { ...rowInstance, id: "override-unmodified-copy", name: "Control Row", overrides: [], children: [] },
    ],
  };
  const page = { ...fixture.document.children[0], children: [outer, row, badge] };
  const files = await exportFixture("nested-instance-style", {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components: Object.fromEntries([outer, row, badge].map((node) => [node.id, metadata(node.name)])),
    componentSets: {},
  });

  const parent = files["components/override-example.ts"];
  const selector = [copyId, first.id, panel.id].map((id) => `[data-figma-style-id="${id}"]`).join(" ");
  expect(parent).toContain(`:scope ${selector} {`);
  expect(parent).toContain("width: 1.5625rem;");
  expect(parent).toContain("left: 0.5625rem;");
  expect(parent).toContain("top: 0.375rem;");
  expect(parent).toContain("opacity: 0.5;");
  expect(parent).toContain("background-color: var(--figma-forms-field-fill, #0000ff);");
  expect(parent).toContain("<${OverrideRow}");
  expect(parent).toContain('data-figma-style-id="override-row-copy"');
  expect(parent).not.toContain('data-figma-style-id="override-unmodified-copy"');
  expect(files["components/override-badge.ts"]).toContain('data-figma-style-id="override-panel"');
  expect(files["components/override-badge.ts"]).toContain("@layer figmatic-components {");
  expect(files["components/override-row.ts"]).toContain('data-figma-style-id="override-first-badge"');
  expect(files["components/override-row.ts"]).not.toContain('data-figma-style-id="override-second-badge"');
  checkGeneratedTypes(files, "");
});

test("shares ordinary variant layers and keeps runtime text through style and layout changes", async () => {
  const id = "shared-quote";
  const variants = ["Default", "Compact"].map((state, index) => {
    const amount = {
      ...label(`${state}-amount`, index ? "45.60" : "12.30"),
      name: "Amount",
      style: { fontSize: 16, fontWeight: index ? 600 : 700 },
      characterStyleOverrides: [1, 1, 0, 0, 0],
      styleOverrideTable: { 1: { fontWeight: 900 } },
    };
    const currency = { ...label(`${state}-currency`, "USD"), name: "Currency" };
    const reference = { ...label("default-reference", "Estimated"), name: "Reference" };
    return {
      id: `${id}-${state}`,
      name: `State=${state}`,
      type: NodeType.Component,
      explicitVariableModes: { quote: index ? "active" : "rest" },
      children: [
        {
          id: `${state}-layout`,
          name: "Price Layout",
          type: NodeType.Frame,
          layoutMode: LayoutMode.Horizontal,
          ...(index && { explicitVariableModes: { density: "compact" } }),
          children: index ? [currency, amount] : [amount, currency, reference],
        },
      ],
    };
  });
  const quote = { id, name: "Shared Quote", type: NodeType.ComponentSet, children: variants };
  const [page] = fixture.document.children;
  const files = await exportFixture("shared-ordinary-layers", {
    ...fixture,
    document: { ...fixture.document, children: [{ ...page, children: [quote] }] },
    components: Object.fromEntries(variants.map((variant) => [variant.id, metadata(variant.name, id)])),
    componentSets: { [id]: metadata(quote.name) },
  });
  const { SharedQuote, SharedQuoteStyles } = loadGenerated(files, "./components/shared-quote.js") as {
    SharedQuote: GeneratedElement<FigmaticComponent<{ State: "Default" | "Compact" }>>;
    SharedQuoteStyles: string;
  };
  const host = new SharedQuote();
  document.body.append(host);
  try {
    expect(host.children).toHaveLength(1);
    const root = host.firstElementChild;
    expect(root?.children).toHaveLength(1);
    const layout = root?.firstElementChild;
    const textLayers = Array.from(host.querySelectorAll("[data-figma-text]"));
    expect(textLayers).toHaveLength(3);
    const [amount, currency, reference] = textLayers;
    expect(textLayers.map((layer) => layer.textContent)).toEqual(["", "", ""]);

    const rules = Array.from(SharedQuoteStyles.matchAll(/([^{}]+)\{([^{}]*)\}/g));
    const hasStyle = (layer: Element, declaration: string) => {
      const variant = Array.from(host.classList).find((name) => /^v\d+$/.test(name));
      return rules.some(
        ([, selectors, declarations]) =>
          declarations.split("\n").some((property) => property.trim() === declaration) &&
          Array.from(layer.classList).some((name) =>
            selectors.split(",").some((selector) => selector.trim() === `:scope.${variant} .${name}`),
          ),
      );
    };
    expect(root?.getAttribute("data-figma-modes")).toBe("quote-rest");
    expect(layout?.hasAttribute("data-figma-modes")).toBe(false);
    host.setAttribute("data-amount", "Literal <em>amount</em>");
    host.setAttribute("data-reference", "Estimation");
    expect(amount.textContent).toBe("Literal <em>amount</em>");
    expect(reference.textContent).toBe("Estimation");
    expect(hasStyle(amount, "order: 0;")).toBe(true);
    expect(hasStyle(currency, "order: 1;")).toBe(true);
    expect(hasStyle(reference, "display: none !important;")).toBe(false);

    host.setVariant("State", ["Compact"]);
    expect(host.firstElementChild).toBe(root);
    expect(root?.firstElementChild).toBe(layout);
    const activeLayers = Array.from(host.querySelectorAll("[data-figma-text]"));
    expect(activeLayers).toHaveLength(textLayers.length);
    for (const [index, layer] of activeLayers.entries()) expect(layer).toBe(textLayers[index]);
    expect(hasStyle(amount, "order: 1;")).toBe(true);
    expect(hasStyle(currency, "order: 0;")).toBe(true);
    expect(hasStyle(reference, "display: none !important;")).toBe(true);
    expect(root?.getAttribute("data-figma-modes")).toBe("quote-active");
    expect(layout?.getAttribute("data-figma-modes")).toBe("density-compact");
    expect(amount.textContent).toBe("Literal <em>amount</em>");
    expect(reference.textContent).toBe("Estimation");
    expect(SharedQuoteStyles).toContain("font-weight: 700;");
    expect(SharedQuoteStyles).toContain("font-weight: 600;");

    expect(SharedQuoteStyles).not.toContain("font-weight: 900;");
    host.setVariant("State", ["Default"]);
    expect(amount.textContent).toBe("Literal <em>amount</em>");
    expect(amount.children).toHaveLength(0);
    expect(root?.getAttribute("data-figma-modes")).toBe("quote-rest");
    expect(layout?.hasAttribute("data-figma-modes")).toBe(false);

    host.removeAttribute("data-amount");
    expect(amount.textContent).toBe("");
  } finally {
    host.remove();
  }
});

test("tracks CSS-selected rows when a named child changes without shared attribute overrides", async () => {
  const id = "interactive-visual-card";
  const variants = ["Default", "Hover", "Active"].map((state, index) => ({
    id: id + "-" + index,
    name: "State=" + state,
    type: NodeType.Component,
    opacity: state === "Active" ? 0.6 : 1,
    children: [
      {
        id: "visual-" + index,
        name: "Visual",
        type: NodeType.Instance,
        componentId: state === "Hover" ? "spark" : "icon-quiet",
      },
    ],
  }));
  const card = { id, name: "Interactive Visual Card", type: NodeType.ComponentSet, children: variants };
  const [page] = fixture.document.children;
  const files = await exportFixture("interactive-visual-card", {
    ...fixture,
    document: { ...fixture.document, children: [{ ...page, children: [...page.children, card] }] },
    components: {
      ...fixture.components,
      ...Object.fromEntries(variants.map((row) => [row.id, metadata(row.name, id)])),
    },
    componentSets: { ...fixture.componentSets, [id]: metadata(card.name) },
  });
  const source = files["components/interactive-visual-card.ts"];
  expect(source).not.toContain("instanceAttributes");
  expect(source).toContain(".v0:active");
  expect(source).toContain("opacity: 0.6;");
  expect(source).toContain("--figmatic-active-variant: initial;");
  expect(source).toContain("--figmatic-active-variant: 1;");
  expect(source).not.toMatch(/--figmatic-active-variant: (?:0|2);/);
  expect(source).toContain("hasInteractiveVariants = true");

  const { InteractiveVisualCard } = loadGenerated(files, "./components/interactive-visual-card.js") as {
    InteractiveVisualCard: GeneratedElement<FigmaticComponent>;
  };
  const host = new InteractiveVisualCard();
  document.body.append(host);
  try {
    const resting = host.getChildInstance("Visual");
    expect(resting?.localName).toBe("figmatic-demo-icon-v1-2-3");

    // jsdom does not apply the scoped stylesheet. Supply its computed row.
    host.style.setProperty("--figmatic-active-variant", "1");
    const hovered = host.getChildInstance("Visual");
    expect(hovered?.localName).toBe("figmatic-demo-spark-v1-2-3");

    host.style.removeProperty("--figmatic-active-variant");
    expect(host.getChildInstance("Visual")).toBe(resting);
    expect(host.contains(hovered ?? null)).toBe(true);
  } finally {
    host.remove();
  }
});

test("preserves localized input text and edits across authored focus layouts", async () => {
  const id = "localized-focus-input";
  const previews = [
    { state: "Default", placeholder: "Figma resting hint", value: "Figma resting value" },
    { state: "Focus", placeholder: "Figma focused hint", value: "Figma focused value" },
  ];
  const variants = previews.map(({ state, placeholder, value }, index) => ({
    id: id + "-" + state,
    name: "State=" + state,
    type: NodeType.Component,
    children: [
      {
        id: state + "-layout",
        name: state + " layout",
        type: NodeType.Frame,
        layoutMode: LayoutMode.Horizontal,
        children: [
          { ...label(state + "-hint", placeholder), name: "Placeholder" },
          { ...label(state + "-value", value), name: "Input text", style: { fontSize: 14 + index * 2 } },
        ],
      },
    ],
  }));
  const set = { id, name: "Localized Focus Input", type: NodeType.ComponentSet, children: variants };
  const [page] = fixture.document.children;
  const files = await exportFixture("localized-focus-input", {
    ...fixture,
    document: { ...fixture.document, children: [{ ...page, children: [set] }] },
    components: Object.fromEntries(variants.map((variant) => [variant.id, metadata(variant.name, id)])),
    componentSets: { [id]: { ...metadata(set.name), description: "Single-line input" } },
  });
  const source = files["components/localized-focus-input.ts"];
  expect(source).toContain(".v0:focus-within");
  expect(source).toContain("--figmatic-active-variant: 1;");
  for (const { placeholder, value } of previews) {
    expect(source).not.toContain(placeholder);
    expect(source).not.toContain(value);
  }
  expect(source).not.toMatch(/data-figma-(?:layer|input)-content/);

  const { LocalizedFocusInput } = loadGenerated(files, "./components/localized-focus-input.js") as {
    LocalizedFocusInput: GeneratedElement<GeneratedInput>;
  };
  const field = new LocalizedFocusInput();
  const initialValue = "Valeur initiale";
  const editedValue = "Valeur saisie";
  const placeholder = "Rechercher un produit";
  field.setAttribute("data-input-text", initialValue);
  field.setAttribute("data-placeholder", placeholder);
  field.name = "search";
  const form = document.createElement("form");
  form.append(field);
  document.body.append(form);
  try {
    const restingEditor = field.querySelector<HTMLInputElement>('input[data-figma-input][data-figma-active="0"]');
    const focusedEditor = field.querySelector<HTMLInputElement>('input[data-figma-input][data-figma-active="1"]');
    if (!restingEditor || !focusedEditor) throw new Error("Expected native inputs in both authored layouts");
    expect(field.input).toBe(restingEditor);
    expect(restingEditor.value).toBe(initialValue);
    expect(restingEditor.placeholder).toBe(placeholder);
    expect(focusedEditor.disabled).toBe(true);
    expect(new FormData(form).getAll("search")).toEqual([initialValue]);

    restingEditor.focus();
    restingEditor.setSelectionRange(1, 4, "backward");
    // jsdom does not apply the scoped stylesheet. Supply its computed row while focus changes.
    field.style.setProperty("--figmatic-active-variant", "1");
    await Promise.resolve();
    expect(field.defaultValue).toBe(initialValue);
    expect(field.value).toBe(initialValue);
    expect(field.input).toBe(focusedEditor);
    expect(document.activeElement).toBe(focusedEditor);
    expect(focusedEditor.selectionStart).toBe(1);
    expect(focusedEditor.selectionEnd).toBe(4);
    expect(focusedEditor.selectionDirection).toBe("backward");
    expect(focusedEditor.value).toBe(initialValue);
    expect(field.placeholder).toBe(placeholder);
    expect(focusedEditor.placeholder).toBe(placeholder);
    expect(restingEditor.disabled).toBe(true);
    expect(new FormData(form).getAll("search")).toEqual([initialValue]);

    focusedEditor.value = editedValue;
    expect(new FormData(form).getAll("search")).toEqual([editedValue]);
    focusedEditor.dispatchEvent(new Event("input", { bubbles: true }));
    field.style.removeProperty("--figmatic-active-variant");
    focusedEditor.blur();
    await Promise.resolve();
    expect(field.value).toBe(editedValue);
    expect(field.input).toBe(restingEditor);
    expect(restingEditor.value).toBe(editedValue);
    expect(restingEditor.placeholder).toBe(placeholder);
    expect(focusedEditor.disabled).toBe(true);
    expect(new FormData(form).getAll("search")).toEqual([editedValue]);
  } finally {
    form.remove();
  }
});

test("reuses a placed component and clears its override when the next variant row is omitted", async () => {
  const id = "shared-stepper";
  const placement = (variant: string, tone: "Quiet" | "Loud") => ({
    id: `${id}-${variant}`,
    name: `State=${variant}`,
    type: NodeType.Component,
    children: [
      {
        id: `${variant}-frame`,
        name: "Field",
        type: NodeType.Frame,
        children: [iconInstance(`${variant}-icon`, tone)],
      },
    ],
  });
  const idle = placement("Default", "Quiet");
  const active = placement("Compact", "Loud");
  const focused = placement("Default; Focus", "Loud");
  const stepper = { id, name: "Shared Stepper", type: NodeType.ComponentSet, children: [idle, active, focused] };
  const [page] = fixture.document.children;
  const files = await exportFixture("shared-instance", {
    ...fixture,
    document: { ...fixture.document, children: [{ ...page, children: [...page.children, stepper] }] },
    components: {
      ...fixture.components,
      ...Object.fromEntries(stepper.children.map((row) => [row.id, metadata(row.name, id)])),
    },
    componentSets: { ...fixture.componentSets, [id]: metadata(stepper.name) },
  });
  const source = files["components/shared-stepper.ts"];
  expect(source.split("<${DemoIcon}")).toHaveLength(2);
  expect(source).toContain('"data-figma-variant-tone": DemoIconToneValue.Loud,');
  expect(source).toContain(".v0:focus");
  expect(source).toContain("--figmatic-active-variant: 2;");
  type Icon = FigmaticComponent<{ Tone: "Quiet" | "Loud" }>;
  type Stepper = FigmaticComponent<{ State: "Default" | "Compact" }, { "Icon & Label": Icon }>;
  const { SharedStepper } = loadGenerated(files, "./components/shared-stepper.js", { version: "2.0.1" }) as {
    SharedStepper: GeneratedElement<Stepper> & {
      readonly instanceAttributes: Readonly<Record<number, Readonly<Record<string, unknown>>>>;
    };
  };
  expect(Object.keys(SharedStepper.instanceAttributes)).toEqual(["1", "2"]);
  expect(Object.values(SharedStepper.instanceAttributes[1])).toEqual([{ "data-figma-variant-tone": "Loud" }]);
  const host = new SharedStepper();
  document.body.append(host);
  try {
    const child = host.getChildInstance("Icon & Label");
    expect(child?.getVariant("Tone")).toEqual(["Quiet"]);
    expect(variantClasses(child)).toEqual(["v0", "variant-tone-quiet"]);
    host.setVariant("State", ["Compact"]);
    expect(host.getChildInstance("Icon & Label")).toBe(child);
    expect(child?.getVariant("Tone")).toEqual(["Loud"]);
    expect(variantClasses(child)).toEqual(["v1", "variant-tone-loud"]);
    host.setVariant("State", ["Default"]);
    expect(host.getChildInstance("Icon & Label")).toBe(child);
    expect(child?.hasAttribute("data-figma-variant-tone")).toBe(false);
    expect(child?.getVariant("Tone")).toEqual(["Quiet"]);
    expect(variantClasses(child)).toEqual(["v0", "variant-tone-quiet"]);

    // jsdom does not apply the scoped stylesheet. Supply the value it would compute on focus.
    host.style.setProperty("--figmatic-active-variant", "2");
    host.dispatchEvent(new Event("focusin"));
    await Promise.resolve();
    expect([...host.classList].sort()).toEqual(["v0", "variant-state-default"]);
    expect(host.getChildInstance("Icon & Label")).toBe(child);
    expect(variantClasses(child)).toEqual(["v1", "variant-tone-loud"]);

    host.style.removeProperty("--figmatic-active-variant");
    host.dispatchEvent(new Event("focusout"));
    await Promise.resolve();
    expect(host.getChildInstance("Icon & Label")).toBe(child);
    expect(variantClasses(child)).toEqual(["v0", "variant-tone-quiet"]);
  } finally {
    host.remove();
  }
});
