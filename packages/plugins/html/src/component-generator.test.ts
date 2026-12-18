import { resolve } from "node:path";
import { Figmatic, LayoutMode, NodeType, type ExportPlugin } from "@mcastiello/figmatic";
import ts from "typescript";
import { FigmaticComponent, getComponentTag } from "./component";
import { createHtmlPlugin, HtmlPlugin } from "./index";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
const defaultManifestImport = "../../package.json";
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
                ],
              },
              {
                id: "button-active",
                name: "State=Expanded",
                type: NodeType.Component,
                children: [
                  { ...label("active-label", "Expanded button"), name: "Content value" },
                  iconInstance("active-icon", "Quiet"),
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
      collection: { id: "collection", defaultModeId: "default", variableIds: ["field-fill", "field-inset"] },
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

async function exportFixture(key: string, document: object, plugin: ExportPlugin = HtmlPlugin) {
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
    await Figmatic.load(key, "dummy-test-token", ["Components"]);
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
    [runtimeImport, { FigmaticComponent, getComponentTag }],
    [manifestImport, manifest],
  ]);
  const load = (specifier: string): Record<string, unknown> => {
    const fileName = specifier.replace(/^\.\//, "").replace(/\.js$/, ".ts");
    const cached = modules.get(specifier) ?? modules.get(fileName);
    if (cached) return cached;

    const source = files[fileName];
    if (source === undefined) throw new Error(`Missing generated module ${fileName}`);

    const moduleExports = {};
    modules.set(fileName, moduleExports);
    const script = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    new Function("require", "exports", script)(load, moduleExports);
    return moduleExports;
  };

  return load(entry);
}

function checkGeneratedTypes(files: Record<string, string>) {
  const consumer = `
    import { DemoButtonElement, DemoButtonChildName, DemoButtonVariantType, DemoButtonStateValue } from "./demo-button.js";
    import { DemoIconElement, DemoIconToneValue, DemoIconVariantType } from "./demo-icon.js";

    const button = new DemoButtonElement();
    const markup: string = \`<\${DemoButtonElement}></\${DemoButtonElement}>\`;
    const icon: DemoIconElement | undefined = button.getChildInstance(DemoButtonChildName.IconLabel);
    icon?.setVariant(DemoIconVariantType.Tone, [DemoIconToneValue.Loud]);
    button.setVariant(DemoButtonVariantType.State, [DemoButtonStateValue.Expanded, DemoButtonStateValue.Idle]);
    const state: DemoButtonStateValue[] = button.getVariant(DemoButtonVariantType.State);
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
  const sources = new Map(
    Object.entries({ ...files, "generated-consumer.ts": consumer })
      .filter(([name]) => name.endsWith(".ts"))
      .map(([name, source]) => [resolve(__dirname, name), source]),
  );
  const entryFiles = [...sources.keys()];
  sources.set(resolve(__dirname, defaultManifestImport), JSON.stringify({ version: "1.2.3" }));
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
  const { getSourceFile, fileExists, readFile } = host;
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

test("exports live light-DOM components with variant enums and typed first-level instances", async () => {
  const files = await exportFixture("synthetic-html-export", fixture);
  expect(Object.keys(files)).toEqual(expect.arrayContaining(["demo-button.ts", "demo-icon.ts", "demo-spark.ts"]));
  expect(files["demo-button.ts"]).toContain('from "../../package.json" with { type: "json" };');
  expect(files["demo-button.ts"]).toMatch(/\/\* language=HTML \*\/\s*`/);
  expect(files["demo-button.ts"]).toMatch(/\/\* language=CSS \*\/\s*`/);
  expect(files["demo-button.ts"]).toContain('import { DemoIconElement as ChildElement1 } from "./demo-icon.js";');
  expect(files["demo-button.ts"]).toContain("<${ChildElement1}");
  expect(files["demo-button.ts"]).toContain("</${ChildElement1}>");
  expect(files["demo-button.ts"]).not.toContain("Instance override sentinel");
  expect(files["tokens.css"]).toContain("--figma-field-fill-field_2d_fill: #0000ff;");
  expect(files["tokens.css"]).toContain("--figma-field-inset-field_2d_inset: 8;");
  expect(files["demo-field.ts"]).toContain("background-color:var(--figma-field-fill-field_2d_fill, #0000ff)");
  expect(files["demo-field.ts"]).toContain(
    "padding:0px 0px 0px calc(var(--figma-field-inset-field_2d_inset, 8) * 1px)",
  );
  checkGeneratedTypes(files);

  const fieldModule = loadGenerated(files, "./demo-field.js") as {
    DemoFieldElement: new () => HTMLElement;
    DemoFieldTemplate: HTMLTemplateElement;
    DemoFieldStyles: string;
  };
  const field = new fieldModule.DemoFieldElement();
  document.body.append(field);
  try {
    const input = field.querySelector("input");
    expect(input?.placeholder).toBe("Search products");
    expect(fieldModule.DemoFieldTemplate).toBeInstanceOf(HTMLTemplateElement);
    expect(fieldModule.DemoFieldStyles).toContain("font-size:14px");
    expect(input?.value).toBe("");
  } finally {
    field.remove();
  }

  type Icon = FigmaticComponent<{ Tone: "Quiet" | "Loud" }, { "Spark detail": HTMLElement }>;
  type Button = FigmaticComponent<{ State: "Idle" | "Expanded" }, { "Icon & Label": Icon }> & {
    get contentValue(): string | undefined;
    set contentValue(value: string | null | undefined);
  };
  const buttonModule = loadGenerated(files, "./demo-button.js") as {
    DemoButtonElement: GeneratedElement<Button>;
    DemoButtonChildName: { IconLabel: "Icon & Label" };
    DemoButtonVariantType: { State: "State" };
    DemoButtonStateValue: { Expanded: "Expanded" };
    DemoButtonStyles: string;
  };
  const { DemoButtonElement, DemoButtonChildName, DemoButtonVariantType, DemoButtonStateValue, DemoButtonStyles } =
    buttonModule;
  expect(DemoButtonElement.NAME).toBe("figmatic-demo-button");
  expect(DemoButtonElement.VERSION).toBe("1.2.3");
  expect(DemoButtonElement.TAG).toBe("figmatic-demo-button-v1-2-3");
  expect(DemoButtonElement.tagName).toBe(DemoButtonElement.TAG);
  expect(String(DemoButtonElement)).toBe(DemoButtonElement.TAG);
  expect(DemoButtonStyles).toContain("@scope (figmatic-demo-button-v1-2-3)");
  const button = new DemoButtonElement();
  document.body.append(button);
  try {
    expect(button.shadowRoot).toBeNull();
    expect(button.classList.contains("fv0")).toBe(true);
    expect(button.textContent).toContain("Idle button");
    expect(button.getVariant(DemoButtonVariantType.State)).toEqual(["Idle"]);
    expect(button.contentValue).toBe("Idle button");
    expect(Object.values(DemoButtonChildName)).toEqual(["Icon & Label"]);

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
  expect(files["demo-button.ts"]).not.toContain(version);
  const first = loadGenerated(files, "./demo-button.js", { version: "4.5.6" }).DemoButtonElement as GeneratedElement;
  const second = loadGenerated(files, "./demo-button.js", { version: "7.8.9" }).DemoButtonElement as GeneratedElement;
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
  expect(files["demo-button.ts"]).toContain(`from "${manifestImport}" with { type: "json" };`);
  const { DemoButtonElement } = loadGenerated(files, "./demo-button.js", { version: "2.0.0" }, manifestImport) as {
    DemoButtonElement: GeneratedElement;
  };
  expect(DemoButtonElement.TAG).toBe("figmatic-demo-button-v2-0-0");
});

test("exports simultaneous variant values and moves interaction labels into CSS", async () => {
  const names = [
    "Mode=Compact",
    "Mode=Compact, Detailed",
    "Mode=Compact, Detailed, Interaction=Hover",
    "Mode=Compact, Detailed, Interaction=Active",
    "Mode=Compact, Detailed, Interaction=Hover, active",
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
                Mode: { type: "VARIANT", defaultValue: "Compact", variantOptions: ["Compact", "Compact, Detailed"] },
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
  const emitted = loadGenerated(files, "./combo-card.js") as {
    ComboCardElement: GeneratedElement<FigmaticComponent<{ Mode: "Compact" | "Detailed" }>>;
    ComboCardVariantType: Record<string, string>;
    ComboCardModeValue: Record<string, string>;
    ComboCardStyles: string;
  };
  expect(emitted.ComboCardVariantType).toEqual({ Mode: "Mode" });
  expect(emitted.ComboCardModeValue).toEqual({ Compact: "Compact", Detailed: "Detailed" });
  expect(emitted.ComboCardStyles).toContain(".fv1:hover");
  expect(emitted.ComboCardStyles).toContain(".fv1:active:hover");
  expect(emitted.ComboCardStyles).not.toContain(".fv2");
  const card = new emitted.ComboCardElement();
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

test("uses fallback versioned tags for circular instances and preserves template-literal text", async () => {
  const text = "Keep `${notASubstitution}` and C:\\example.";
  const panel = {
    id: "panel",
    name: "Cycle Panel",
    type: NodeType.Component,
    children: [
      label("panel-label", text),
      { id: "panel-badge", name: "Badge", type: NodeType.Instance, componentId: "badge" },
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
  const Panel = loadGenerated(files, "./cycle-panel.js", {}).CyclePanelElement as GeneratedElement;
  const instance = new Panel();
  document.body.append(instance);
  try {
    expect(Panel.TAG).toBe("figmatic-cycle-panel-v1");
    expect(instance.textContent).toContain(text);
    expect(instance.querySelector("figmatic-cycle-badge-v1")).toBeInstanceOf(
      customElements.get("figmatic-cycle-badge-v1"),
    );
  } finally {
    instance.remove();
  }
});
