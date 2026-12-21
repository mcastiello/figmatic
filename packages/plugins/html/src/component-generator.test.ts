import { HtmlCode } from "./types";
import { dirname, posix, resolve } from "node:path";
import { ExportFormat, Figmatic, LayoutMode, NodeType, type ExportPlugin } from "@mcastiello/figmatic";
import ts from "typescript";
import {
  escapeVariantAttributeValue,
  FigmaticComponent,
  formatVariantAttributeValue,
  getComponentTag,
} from "./component";
import { createHtmlPlugin, HtmlPlugin } from "./index";
import { ComponentParser } from "./nodes/component-parser";

import { InstanceParser } from "./nodes/instance-parser";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
const defaultManifestImport = "../../../package.json";
const alias = (id: string) => ({ type: "VARIABLE_ALIAS", id });

type Manifest = { version?: string };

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
      Label: { type: "TEXT", value: "Ignored text override" },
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
                children: [label("quiet-label", "Quiet icon")],
              },
              {
                id: "icon-loud",
                name: "Tone=Loud",
                type: NodeType.Component,
                children: [
                  label("loud-label", "Loud icon"),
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
              { ...label("field-placeholder", "Search products"), name: "Placeholder" },
              { ...label("field-text", "Example text"), name: "Input text", style: { fontSize: 14 } },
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
    [runtimeImport, { escapeVariantAttributeValue, FigmaticComponent, getComponentTag }],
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

const buttonConsumer = `
    import { DemoButton, DemoButtonChildName, DemoButtonChildInstances, DemoButtonVariantType, DemoButtonVariants, DemoButtonStateValue } from "./components/demo-button.js";
    import { DemoIcon, DemoIconToneValue, DemoIconVariantType } from "./components/demo-icon.js";
    import { DemoSpark } from "./components/demo-spark.js";
    import { DemoField } from "./components/demo-field.js";

    const field = new DemoField();
    // @ts-expect-error The field has no ordinary variants.
    field.getVariant("State");
    // @ts-expect-error The field has no child instances.
    field.getChildInstance("Icon & Label");
    // @ts-expect-error Generated constructors accept no arguments.
    new DemoField({ State: [] });

    const button = new DemoButton();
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
  const directories = new Set([...sources.keys()].map(dirname));
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    resolveJsonModule: true,
    types: [],
    paths: { [runtimeImport]: [resolve(__dirname, "component.ts")] },
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile, directoryExists } = host;
  host.directoryExists = (folder) => directories.has(resolve(folder)) || directoryExists?.(folder) === true;
  host.fileExists = (file) => sources.has(resolve(file)) || fileExists(file);
  host.readFile = (file) => sources.get(resolve(file)) ?? readFile(file);
  host.getSourceFile = (file, languageVersion, onError, createNewSourceFile) => {
    const source = sources.get(resolve(file));
    return source === undefined
      ? getSourceFile(file, languageVersion, onError, createNewSourceFile)
      : ts.createSourceFile(file, source, languageVersion);
  };
  const program = ts.createProgram(entryFiles, options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  expect(diagnostics.map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"))).toEqual([]);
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
  const files = await exportFixture("collision-suffixes", {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components,
    componentSets: {},
  });

  expect(Object.keys(files).sort()).toEqual([
    "components/counter-tile-v1.ts",
    "components/counter-tile-v2.ts",
    "components/counter-tile-v3.ts",
    "components/counter-tile.ts",
    "tokens.css",
  ]);
  expect(files["components/counter-tile.ts"]).toContain("20034:11080");
  expect(files["components/counter-tile-v1.ts"]).toContain("20034:11083");
  expect(files["components/counter-tile-v2.ts"]).toContain("20034:11081");
  expect(files["components/counter-tile-v3.ts"]).toContain("20034:11082");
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
  expect(files["components/mixed-layout.ts"]).toContain(":scope.fv1");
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
  const files = await exportFixture("synthetic-html-export", fixture);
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
  expect(files["components/demo-button.ts"]).not.toContain("Instance override sentinel");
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
    DemoField: new () => HTMLElement;
    DemoFieldTemplate: HTMLTemplateElement;
    DemoFieldStyles: string;
  };
  const field = new fieldModule.DemoField();
  document.body.append(field);
  try {
    const input = field.querySelector("input");
    expect(input?.placeholder).toBe("Search products");
    expect(fieldModule.DemoFieldTemplate).toBeInstanceOf(HTMLTemplateElement);
    expect(fieldModule.DemoFieldStyles).toContain("font-size: 0.875rem;");
    expect(input?.value).toBe("");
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
    expect(button.classList.contains("fv0")).toBe(true);
    expect(button.textContent).toContain("Idle button");
    expect(button.getVariant(DemoButtonVariantType.State)).toEqual(["Idle"]);
    expect(button.contentValue).toBe("Idle button");
    expect(Object.values(DemoButtonChildName)).toEqual(["Icon & Label", "Visual"]);

    const icon = button.getChildInstance(DemoButtonChildName.IconLabel);
    expect(icon).toBeInstanceOf(customElements.get("figmatic-demo-icon-v1-2-3"));
    expect(icon?.getVariant("Tone")).toEqual(["Loud"]);
    expect(icon?.textContent).toContain("Loud icon");
    expect(icon?.getChildInstance("Spark detail")).toBeInstanceOf(customElements.get("figmatic-demo-spark-v1-2-3"));

    const templateNodes = Array.from(button.childNodes);
    button.setVariant(DemoButtonVariantType.State, [DemoButtonStateValue.Expanded]);
    expect(button.classList.contains("fv1")).toBe(true);
    expect(button.childNodes).toHaveLength(templateNodes.length);
    templateNodes.forEach((node, index) => expect(button.childNodes[index]).toBe(node));
    expect(button.getVariant(DemoButtonVariantType.State)).toEqual(["Expanded"]);
    expect(button.textContent).toContain("Expanded button");
    expect(button.contentValue).toBe("Expanded button");
    const activeIcon = button.getChildInstance(DemoButtonChildName.IconLabel);
    expect(activeIcon?.getVariant("Tone")).toEqual(["Quiet"]);
    expect(activeIcon?.classList.contains("fv0")).toBe(true);
    button.setVariant(DemoButtonVariantType.State, ["Idle"]);
    expect(button.getChildInstance(DemoButtonChildName.IconLabel)).toBe(icon);

    const textCopies = Array.from(button.querySelectorAll("[data-figma-text]")).filter(
      (element) => !element.closest("[data-figma-instance]"),
    );
    const copiedValues = () => textCopies.map((element) => element.textContent);
    const value = "<b>Literal value</b>";
    button.contentValue = value;
    expect(button.getAttribute("data-content-value")).toBe(value);
    expect(copiedValues()).toEqual([value, value]);
    expect(button.querySelector("b")).toBeNull();
    expect(icon?.textContent).toContain("Loud icon");

    button.setVariant(DemoButtonVariantType.State, [DemoButtonStateValue.Expanded]);
    expect(button.contentValue).toBe(value);
    button.setAttribute("data-content-value", "");
    expect(button.contentValue).toBe("");
    expect(copiedValues()).toEqual(["", ""]);
    button.removeAttribute("data-content-value");
    expect(copiedValues()).toEqual(["Idle button", "Expanded button"]);
    expect(button.contentValue).toBe("Expanded button");

    button.contentValue = "Updated content";
    button.contentValue = null;
    expect(button.hasAttribute("data-content-value")).toBe(false);
    expect(copiedValues()).toEqual(["Idle button", "Expanded button"]);
  } finally {
    button.remove();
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
    children: [{ ...label(`card-label-${index}`, name), name: "Card text" }],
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
  expect(files["components/combo-card.ts"]).not.toMatch(/ComboCard(?:ChildInstances|ChildName)/);
  expect(emitted.ComboCardVariantType).toEqual({ Mode: "Mode" });
  expect(emitted.ComboCardModeValue).toEqual({ Compact: "Compact", Detailed: "Detailed" });
  expect(emitted.ComboCardStyles).toContain(".fv1:hover");
  expect(emitted.ComboCardStyles).toContain(".fv1:active:hover");
  expect(emitted.ComboCardStyles).not.toContain(".fv2");
  const card = new emitted.ComboCard();
  document.body.append(card);
  try {
    expect(card.classList.contains("fv0")).toBe(true);
    card.setVariant("Mode", ["Compact", "Detailed"]);
    expect(card.classList.contains("fv1")).toBe(true);
    expect(card.getVariant("Mode")).toEqual(["Compact", "Detailed"]);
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
      children: [label(`selection-label-${index}`, name)],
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
    expect(SelectionCardStyles).toContain(".fv1:active:hover");
    expect(SelectionCardStyles).toContain(".fv1:focus");
    expect(SelectionCardStyles).not.toContain(".fv2:active:hover");
    expect(SelectionCardStyles).toContain(".fv0:hover");
    expect(SelectionCardStyles).toContain(".fv7:hover");
    const card = new SelectionCard();
    card.setAttribute("data-figma-variant-mode", "");
    card.setAttribute("data-figma-variant-size", "");
    document.body.append(card);
    try {
      expect(card.getVariant("Mode")).toEqual([preferred]);
      expect(card.getVariant("Size")).toEqual(["Small"]);
      expect(card.classList.contains("fv1")).toBe(true);
      card.setVariant("Mode", ["Strong", "Detailed"]);
      expect(card.classList.contains("fv7")).toBe(true);
      card.setVariant("Mode", []);
      expect(card.getVariant("Mode")).toEqual([preferred]);
      expect(card.classList.contains("fv1")).toBe(true);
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
      children: [label(`label-${index}`, name)],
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
    expect(source).not.toMatch(/InteractionCard(?:Variants|VariantType|ChildInstances|ChildName)|variantOptions/);
    if (baseline === 0) expect(source).not.toContain("selectVariant()");
    else expect(source).toContain(`return ${baseline};`);

    const { InteractionCard, InteractionCardStyles } = loadGenerated(files, "./components/interaction-card.js", {
      version: `1.2.${baseline}`,
    }) as {
      InteractionCard: GeneratedElement<HTMLElement & { label: string | undefined }>;
      InteractionCardStyles: string;
    };
    expect(InteractionCardStyles).toContain(`.fv${baseline}:hover`);
    expect(InteractionCardStyles).toContain(`.fv${baseline}:active`);
    const card = new InteractionCard();
    expect(card.label).toBe(labels[baseline]);
    document.body.append(card);
    try {
      expect(card.classList.contains(`fv${baseline}`)).toBe(true);
    } finally {
      card.remove();
    }
  },
);

test("uses fallback versioned tags for circular instances and preserves template-literal text", async () => {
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
    expect(instance.textContent).toBe(text + whitespace);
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
    children: [{ ...shape, id: `${id}-outline` }, label(`${id}-label`, "Authored text")],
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
  const live = makeVariant("live-shape", "Live Shape");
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
    expect(files["components/asset-shape.ts"]).toContain("Authored text");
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
    children: [label("artwork-label", "Rendered inside an SVG")],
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
    children: [label("graphic-panel-static-label", "Static panel")],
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
    expect(files["components/interactive-quote.ts"]).toContain(".fv0:hover:not([data-figma-visual])");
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
    document.body.append(panel);
    try {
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
      children: [label(`${id}-replaced-label`, "Label inside the exported layer")],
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
              label(`${id}-sibling-label`, "Preserved sibling label"),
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
      expect(element.textContent).toContain("Preserved sibling label");
      expect(element.textContent).not.toContain("Label inside the exported layer");

      const nested = element.getChildInstance("Nested label");
      expect(nested?.localName).toBe("figmatic-inline-layer-child-v1-2-3");
      expect(nested?.textContent).toBe("Live child content");
      element.setVariant("State", ["Alternate"]);
      expect(element.getVariant("State")).toEqual(["Alternate"]);
      expect(element.getChildInstance("Nested label")?.textContent).toBe("Live child content");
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
