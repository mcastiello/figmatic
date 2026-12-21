import { posix } from "node:path";
import { Figmatic, FigmaticEvents, FigmaticSeverity, NodeType, StyleType } from "@mcastiello/figmatic";
import { createHtmlPlugin, matchVariantIndex, type HtmlExportOptions } from "@mcastiello/figmatic-html-plugin";
import ts from "typescript";
import { FigmaticComponent, formatVariantAttributeValue, getComponentTag } from "../../html/src/component";
import { createHtmlStorybookPlugin } from "./index";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
const buildManifest = { version: "7.2.0" };
const captionProperty = "Caption#20:1";

function text(id: string, name: string, characters: string) {
  return { id, name, characters, type: NodeType.Text };
}

function detail(id: string, caption: string, useProperty = false) {
  return {
    id,
    name: "Detail",
    type: NodeType.Instance,
    componentId: "detail",
    componentProperties: useProperty ? { [captionProperty]: { type: "TEXT", value: caption } } : {},
    children: [text(`I${id};detail-caption`, "Caption", useProperty ? "Unapplied override" : caption)],
  };
}

function panelVariant(id: string, state: string) {
  return {
    id,
    name: `State=${state}`,
    type: NodeType.Component,
    children: [
      text(`${id}-heading`, "Heading", `${state} heading`),
      {
        id: `${id}-details`,
        type: NodeType.Frame,
        children: [detail(`${id}-left`, `${state} left`, true), detail(`${id}-right`, `${state} right`)],
      },
    ],
  };
}

const fixture = {
  version: "12",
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
            id: "panel",
            name: "Story Panel",
            type: NodeType.ComponentSet,
            componentPropertyDefinitions: {
              State: { type: "VARIANT", defaultValue: "Idle", variantOptions: ["Idle", "Focused"] },
            },
            children: [panelVariant("idle", "Idle"), panelVariant("focused", "Focused")],
          },
          {
            id: "detail",
            name: "Story Detail",
            type: NodeType.Component,
            componentPropertyDefinitions: { [captionProperty]: { type: "TEXT", defaultValue: "Design caption" } },
            children: [
              {
                ...text("detail-caption", "Caption", "Design caption"),
                componentPropertyReferences: { characters: captionProperty },
              },
              { id: "detail-query", name: "Query", type: NodeType.Instance, componentId: "query" },
            ],
          },
          {
            id: "query",
            name: "Story Query",
            type: NodeType.Component,
            children: [text("query-placeholder", "Placeholder", "Search terms")],
          },
        ],
      },
    ],
  },
  components: {
    idle: { name: "State=Idle", description: "", key: "idle", componentSetId: "panel" },
    focused: { name: "State=Focused", description: "", key: "focused", componentSetId: "panel" },
    detail: { name: "Story Detail", description: "", key: "detail" },
    query: { name: "Story Query", description: "Search input", key: "query" },
  },
  componentSets: { panel: { name: "Story Panel", description: "", key: "panel" } },
  styles: {},
};

async function exportFixture(
  data: Record<string, unknown> = fixture,
  fileKey = "synthetic-html-storybook",
  options?: HtmlExportOptions,
  pages = ["Components"],
) {
  const fileUrl = `https://api.figma.com/v1/files/${fileKey}`;
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const fetch = jest.fn(async (url: string) => {
    if (url === fileUrl) return { ok: true, json: async () => data };
    if (url === `${fileUrl}/variables/local` || url === `${fileUrl}/variables/published`) return { ok: false };
    throw new Error(`Unexpected request ${url}`);
  });
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetch });
  try {
    await Figmatic.load(fileKey, "test-only-token", pages);
    Figmatic.registerExportPlugin(createHtmlPlugin(options), "html");
    Figmatic.registerExportPlugin(createHtmlStorybookPlugin(options), "storybook");
    const components = await Figmatic.generateExport("html");
    const stories = await Figmatic.generateExport("storybook");
    return { components, stories };
  } finally {
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
    Figmatic.clear();
  }
}

function generatedModules(files: Record<string, string>): (entry: string) => Record<string, unknown> {
  const modules = new Map<string, Record<string, unknown>>([
    [runtimeImport, { FigmaticComponent, formatVariantAttributeValue, getComponentTag, matchVariantIndex }],
    ["storybook/preview-api", {}],
    ["../../package.json", buildManifest],
  ]);
  const load = (specifier: string, directory = "."): Record<string, unknown> => {
    const name = posix.join(directory, specifier);
    const cached = modules.get(specifier) ?? modules.get(name);
    if (cached) return cached;

    const source = files[name] ?? files[name.replace(/\.js$/, ".ts")];
    if (source === undefined) throw new Error(`Missing generated module ${name}`);

    const exports = {};
    modules.set(name, exports);
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    new Function("require", "exports", outputText)((child: string) => load(child, posix.dirname(name)), exports);
    return exports;
  };
  return load;
}

test("publishes ordered generation progress for HTML and Storybook output", async () => {
  const component = {
    id: "logged-component",
    name: "Logged Widget",
    type: NodeType.Component,
    children: [
      {
        ...text("logged-label", "Caption", "Status"),
        style: { fontSize: 12 },
        styles: { text: "logged-text" },
      },
    ],
  };
  const page = { ...fixture.document.children[0], children: [component] };
  const data = {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components: { [component.id]: { name: component.name, description: "" } },
    componentSets: {},
    styles: { "logged-text": { name: "Status Text", styleType: StyleType.Text } },
  };
  const messages: string[] = [];
  const unsubscribe = Figmatic.subscribe(
    FigmaticEvents.Message,
    ({ message, severity }) => {
      if (severity === FigmaticSeverity.Info && /^(Started|Completed) generating /.test(message)) {
        messages.push(message);
      }
    },
    { sync: true },
  );
  try {
    await exportFixture(data, "generation-progress");
    const shared = [
      "Started generating tokens.css",
      "Completed generating tokens.css",
      'Started generating shared style "Status Text"',
      'Completed generating shared style "Status Text"',
    ];
    expect(messages).toEqual([
      ...shared,
      'Started generating component "Logged Widget"',
      'Completed generating component "Logged Widget"',
      ...shared,
      'Started generating stories for "Logged Widget"',
      'Completed generating stories for "Logged Widget"',
    ]);
  } finally {
    unsubscribe();
  }
});

test("exports paired files by page and resolves child components across pages", async () => {
  const page = (id: string, name: string, children: unknown[]) => ({ id, name, type: NodeType.Canvas, children });
  const tile = {
    id: "tile",
    name: "ProductLibraryCountryTile",
    type: NodeType.Component,
    children: [{ id: "tile-flag", name: "Flag", type: NodeType.Instance, componentId: "flag" }],
  };
  const flag = {
    id: "flag",
    name: "SVGFlag",
    type: NodeType.Component,
    children: [text("flag-label", "Caption", "Flag")],
  };
  const other = { ...flag, id: "other", children: [text("other-label", "Caption", "Other flag")] };
  const data = {
    ...fixture,
    document: {
      ...fixture.document,
      children: [
        page("exportable", "Exportable components", [tile]),
        page("library", "LibraryAssets", [flag]),
        page("30:2", "Library Assets", [other]),
      ],
    },
    components: {
      tile: { name: tile.name, description: "" },
      flag: { name: flag.name, description: "" },
      other: { name: other.name, description: "" },
    },
    componentSets: {},
  };
  const { components, stories } = await exportFixture(
    data,
    "synthetic-html-storybook-pages",
    { tagPrefix: "Preview UI" },
    ["Exportable components", "LibraryAssets", "Library Assets"],
  );

  const tileModule = "exportable-components/product-library-country-tile";
  const flagModule = "library-assets/svg-flag";
  const duplicate = "library-assets-33-30-3a-32/svg-flag-v1";
  expect(Object.keys(components).sort()).toEqual(
    [`${tileModule}.ts`, `${duplicate}.ts`, `${flagModule}.ts`, "tokens.css"].sort(),
  );
  expect(Object.keys(stories).sort()).toEqual(
    [`${tileModule}.stories.js`, `${duplicate}.stories.js`, `${flagModule}.stories.js`, "tokens.css"].sort(),
  );
  expect(components[`${tileModule}.ts`]).toContain('from "../library-assets/svg-flag.js"');
  expect(components[`${tileModule}.ts`]).toContain('from "../../../package.json"');
  expect(stories[`${tileModule}.stories.js`]).toContain('from "./product-library-country-tile.js"');

  const load = generatedModules({ ...components, ...stories });
  const story = load(`${tileModule}.stories.js`) as {
    default: { id: string };
    Playground: { render(args: object): FigmaticComponent<object, { Flag: FigmaticComponent }> };
  };
  const flagClass = load(`${flagModule}.js`).SVGFlag;
  expect(story.default.id).toBe("preview-ui-product-library-country-tile");
  const element = story.Playground.render({});
  document.body.append(element);
  try {
    expect(element.localName).toBe("preview-ui-product-library-country-tile-v7-2-0");
    const child = element.getChildInstance("Flag");
    expect(child).toBeInstanceOf(flagClass);
    expect(child?.localName).toBe("preview-ui-svg-flag-v7-2-0");
  } finally {
    element.remove();
  }
});

type Panel = FigmaticComponent<{ State: "Idle" | "Focused" }, { Detail: FigmaticComponent }>;
type Story<Rendered = Panel> = {
  args: Record<string, string>;
  argTypes: Record<
    string,
    { name: string; control: string | { type: string }; options?: string[]; table: { category: string } }
  >;
  render(args: Record<string, unknown>): Rendered;
};
type PanelStories = { default: unknown; Playground: Story; VisualStateIdle: Story; VisualStateFocused: Story };

test("keeps the component-set backdrop on the Storybook canvas with its own Figma mode", async () => {
  const page = {
    id: "painted-page",
    name: "Components",
    type: NodeType.Canvas,
    explicitVariableModes: { theme: "page" },
    children: [
      {
        id: "painted-set",
        name: "Painted Panel",
        type: NodeType.ComponentSet,
        explicitVariableModes: { theme: "dark" },
        fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0, a: 1 } }],
        children: [
          {
            id: "painted-default",
            name: "Layout=Default",
            type: NodeType.Component,
            explicitVariableModes: { theme: "light" },
          },
        ],
      },
    ],
  };
  const data = {
    ...fixture,
    document: { ...fixture.document, children: [page] },
    components: { "painted-default": { name: "Layout=Default", componentSetId: "painted-set", description: "" } },
    componentSets: { "painted-set": { name: "Painted Panel", description: "" } },
  };
  const { components, stories } = await exportFixture(data, "synthetic-html-storybook-backdrop");
  const load = generatedModules({ ...components, ...stories });
  const { VisualLayoutDefault } = load("./components/painted-panel.stories.js") as {
    VisualLayoutDefault: { render(args: object): HTMLElement };
  };
  const canvas = VisualLayoutDefault.render({});
  const { PaintedPanelTemplate } = load("./components/painted-panel.js") as {
    PaintedPanelTemplate: HTMLTemplateElement;
  };

  expect(canvas.hasAttribute("data-figma-story-background")).toBe(true);
  expect(canvas.getAttribute("data-figma-modes")).toBe("theme-dark");
  expect(canvas.style.backgroundColor).toBe("rgb(255, 0, 0)");
  expect(canvas.firstElementChild?.getAttribute("data-figma-modes")).toBe("theme-dark");
  expect(PaintedPanelTemplate.content.firstElementChild?.getAttribute("data-figma-modes")).toBe("theme-light");
  expect(components["components/painted-panel.ts"]).not.toContain("#ff0000");
});

test("exports one Playground with independent controls for same-named children and one static Visual per parent variant", async () => {
  const [page] = fixture.document.children;
  const [panel, detail, query] = page.children;
  const data = {
    ...fixture,
    document: {
      ...fixture.document,
      children: [
        {
          ...page,
          children: [
            panel,
            {
              id: "detail-set",
              name: "Story Detail",
              type: NodeType.ComponentSet,
              componentPropertyDefinitions: {
                Tone: { type: "VARIANT", defaultValue: "Default", variantOptions: ["Default", "Loud"] },
              },
              children: [
                { ...detail, name: "Tone=Default" },
                {
                  ...detail,
                  id: "detail-loud",
                  name: "Tone=Loud",
                  children: [
                    text("loud-caption", "Caption", "Loud detail"),
                    { id: "loud-query", name: "Query", type: NodeType.Instance, componentId: "query-expanded" },
                  ],
                },
              ],
            },
            {
              id: "query-set",
              name: "Story Query",
              type: NodeType.ComponentSet,
              componentPropertyDefinitions: {
                Mode: { type: "VARIANT", defaultValue: "Default", variantOptions: ["Default", "Expanded"] },
              },
              children: [
                { ...query, name: "Mode=Default" },
                {
                  ...query,
                  id: "query-expanded",
                  name: "Mode=Expanded",
                  children: [text("expanded-placeholder", "Placeholder", "Expanded search terms")],
                },
              ],
            },
          ],
        },
      ],
    },
    components: {
      ...fixture.components,
      detail: { ...fixture.components.detail, name: "Tone=Default", componentSetId: "detail-set" },
      "detail-loud": { name: "Tone=Loud", description: "", key: "detail-loud", componentSetId: "detail-set" },
      query: { ...fixture.components.query, name: "Mode=Default", componentSetId: "query-set" },
      "query-expanded": {
        ...fixture.components.query,
        name: "Mode=Expanded",
        key: "query-expanded",
        componentSetId: "query-set",
      },
    },
    componentSets: {
      ...fixture.componentSets,
      "detail-set": { name: "Story Detail", description: "", key: "detail-set" },
      "query-set": { name: "Story Query", description: "Search input", key: "query-set" },
    },
  };
  const { components, stories } = await exportFixture(data);
  expect(components["components/story-panel.ts"]).toBeDefined();
  expect(stories["components/story-panel.stories.js"]).toBeDefined();
  expect(stories["components/story-detail.stories.js"]).toBeDefined();
  expect(stories["components/story-query.stories.js"]).toBeDefined();
  expect(stories["components/story-panel.stories.js"]).not.toContain("textContent");
  const load = generatedModules({ ...components, ...stories });
  const generated = load("./components/story-panel.stories.js") as PanelStories;
  const panelClass = load("./components/story-panel.js").StoryPanel as {
    readonly TAG: string;
    readonly VERSION: string;
  };
  const detailClass = load("./components/story-detail.js").StoryDetail as typeof FigmaticComponent & {
    readonly TAG: string;
  };
  const { default: meta, Playground, VisualStateIdle, VisualStateFocused } = generated;
  expect(panelClass.VERSION).toBe(buildManifest.version);
  expect(panelClass.TAG).toBe(getComponentTag("figmatic-story-panel", buildManifest.version));
  expect(meta).toEqual({ id: "figmatic-story-panel", title: "Components/Story Panel", component: panelClass.TAG });
  expect(Object.keys(generated).sort()).toEqual(["Playground", "VisualStateFocused", "VisualStateIdle", "default"]);
  expect(Playground.args).toEqual({
    state: "Idle",
    heading: "Idle heading",
    detailTone: "Default",
    detailCaption: "Idle left",
    detailQueryPlaceholder: "Search terms",
    detail2Tone: "Default",
    detail2Caption: "Idle right",
    detail2QueryPlaceholder: "Search terms",
  });
  expect(Object.keys(Playground.argTypes)).toEqual([
    "state",
    "heading",
    "detailTone",
    "detailCaption",
    "detailQueryPlaceholder",
    "detail2Tone",
    "detail2Caption",
    "detail2QueryPlaceholder",
  ]);
  expect(Playground.argTypes.state).toMatchObject({
    name: "State",
    type: { name: "string" },
    control: { type: "select" },
    options: ["Idle", "Focused"],
    table: { category: "Component" },
  });
  expect(Playground.argTypes.heading.table.category).toBe("Component");
  expect(Playground.argTypes.detailQueryPlaceholder).toEqual({
    name: "Query / Placeholder",
    type: { name: "string" },
    control: "text",
    table: { category: "Instance / Detail" },
  });
  expect(Playground.argTypes.detail2QueryPlaceholder).toEqual({
    name: "Query / Placeholder",
    type: { name: "string" },
    control: "text",
    table: { category: "Instance / Detail (2)" },
  });
  expect(Playground.argTypes.detail2Caption).toEqual({
    name: "Caption",
    type: { name: "string" },
    control: "text",
    table: { category: "Instance / Detail (2)" },
  });
  expect(Playground.argTypes.detail2Tone).toMatchObject({
    name: "Tone",
    type: { name: "string" },
    control: { type: "select" },
    options: ["Default", "Loud"],
    table: { category: "Instance / Detail (2)" },
  });
  expect(VisualStateFocused).toMatchObject({
    name: "Visuals/State=Focused",
    parameters: { controls: { disable: true } },
  });
  expect(VisualStateFocused).not.toHaveProperty("argTypes");
  expect(VisualStateFocused).not.toHaveProperty("args");

  const idle = VisualStateIdle.render({ heading: "Ignored by the visual story" });
  const unedited = Playground.render({ ...Playground.args, state: "Focused", detail2Tone: "Loud" });
  const plainText = "<em>New heading & detail</em>";
  const focused = Playground.render({
    ...Playground.args,
    state: "Focused",
    heading: plainText,
    detailCaption: "",
    detail2Tone: "Loud",
    detail2Caption: "Second caption",
    detail2QueryPlaceholder: 'New "query"',
  });
  expect(idle.hasAttribute("data-figma-variant-state")).toBe(false);
  expect(focused.getAttribute("data-figma-variant-state")).toBe("Focused");
  expect(VisualStateFocused.render({}).getAttribute("data-figma-variant-state")).toBe("Focused");
  expect(focused.getAttribute("data-heading")).toBe(plainText);
  const reportError = console.error;
  const consoleError = jest.spyOn(console, "error").mockImplementation((error: unknown, ...details: unknown[]) => {
    // jsdom's stylesheet parser does not support @scope. This test exercises the generated DOM and controls.
    if (
      typeof error === "object" &&
      error !== null &&
      "type" in error &&
      error.type === "css parsing" &&
      "detail" in error &&
      typeof error.detail === "string" &&
      error.detail.startsWith("@scope")
    ) {
      return;
    }
    reportError(error, ...details);
  });
  try {
    document.body.append(idle, unedited, focused);
    await Promise.resolve();

    expect(idle.localName).toBe(panelClass.TAG);
    expect(idle.getVariant("State")).toEqual(["Idle"]);
    expect(focused.getVariant("State")).toEqual(["Focused"]);
    expect(unedited.getAttribute("data-heading")).toBe("Focused heading");
    expect(unedited.querySelector(detailClass.TAG)?.getAttribute("data-caption")).toBe("Focused left");
    const loudDetail = unedited.querySelector<FigmaticComponent>(`${detailClass.TAG}[data-figma-variant-tone="Loud"]`);
    expect(loudDetail?.getChildInstance("Query")?.querySelector("input")?.placeholder).toBe("Expanded search terms");
    expect(idle.getAttribute("data-heading")).toBe("Idle heading");
    expect(idle.textContent).toContain("Idle left");
    expect(idle.textContent).toContain("Idle right");
    expect(focused.textContent).toContain(plainText);
    expect(focused.querySelector("em")).toBeNull();

    const [left, right] = focused.querySelectorAll<
      FigmaticComponent<{ Tone: string }, { Query: FigmaticComponent<{ Mode: string }> }>
    >(`${detailClass.TAG}[data-figma-active~="1"], ${detailClass.TAG}:not([data-figma-active])`);
    expect(focused.getChildInstance("Detail")).toBe(left);
    expect(left).toBeInstanceOf(detailClass);
    expect(right).toBeInstanceOf(detailClass);
    expect(left.getVariant("Tone")).toEqual(["Default"]);
    expect(right.getVariant("Tone")).toEqual(["Loud"]);
    expect(left.hasAttribute("data-figma-variant-tone")).toBe(false);
    expect(right.getAttribute("data-figma-variant-tone")).toBe("Loud");
    expect(left.getAttribute("data-figma-instance-id")).not.toBe(right.getAttribute("data-figma-instance-id"));
    expect(left.getAttribute("data-caption")).toBe("");
    expect(right.getAttribute("data-caption")).toBe("Second caption");
    expect(left.textContent).toBe("");
    expect(right.textContent).toContain("Second caption");
    const leftQuery = left.getChildInstance("Query");
    const rightQuery = right.getChildInstance("Query");
    expect(leftQuery?.getVariant("Mode")).toEqual(["Default"]);
    expect(rightQuery?.getVariant("Mode")).toEqual(["Expanded"]);
    expect(leftQuery?.querySelector("input")?.placeholder).toBe("Search terms");
    expect(rightQuery?.querySelector("input")?.placeholder).toBe('New "query"');
    expect(rightQuery?.querySelector("input")?.value).toBe("");
  } finally {
    idle.remove();
    unedited.remove();
    focused.remove();
    consoleError.mockRestore();
  }
});

test("omits single-option variants and input-value controls while preserving authored input values", async () => {
  const [page] = fixture.document.children;
  const [, , hint] = page.children;
  const searchProperty = "Search value#21:1";
  const panel = {
    id: "search-panel-set",
    name: "Search Panel",
    type: NodeType.ComponentSet,
    componentPropertyDefinitions: {
      Layout: { type: "VARIANT", defaultValue: "Wide", variantOptions: ["Wide"] },
    },
    children: [
      {
        id: "search-panel",
        name: "Layout=Wide",
        type: NodeType.Component,
        children: [
          text("panel-label", "Value", "Ordinary label"),
          {
            id: "search-instance",
            name: "Search",
            type: NodeType.Instance,
            componentId: "search-field",
            componentProperties: { [searchProperty]: { type: "TEXT", value: "Authored search" } },
          },
          { id: "hint-instance", name: "Hint", type: NodeType.Instance, componentId: "query" },
        ],
      },
    ],
  };
  const search = {
    id: "search-field-set",
    name: "Search Field",
    type: NodeType.ComponentSet,
    componentPropertyDefinitions: {
      Size: { type: "VARIANT", defaultValue: "Large", variantOptions: ["Large"] },
    },
    children: [
      {
        id: "search-field",
        name: "Size=Large",
        type: NodeType.Component,
        componentPropertyDefinitions: { [searchProperty]: { type: "TEXT", defaultValue: "Default search" } },
        children: [
          {
            ...text("search-value", "Content Value", "Default search"),
            componentPropertyReferences: { characters: searchProperty },
          },
        ],
      },
    ],
  };
  const data = {
    ...fixture,
    document: { ...fixture.document, children: [{ ...page, children: [panel, search, hint] }] },
    components: {
      "search-panel": { name: "Layout=Wide", description: "", key: "search-panel", componentSetId: panel.id },
      "search-field": {
        name: "Size=Large",
        description: "Search input",
        key: "search-field",
        componentSetId: search.id,
      },
      query: fixture.components.query,
    },
    componentSets: {
      [panel.id]: { name: panel.name, description: "", key: panel.id },
      [search.id]: { name: search.name, description: "Search input", key: search.id },
    },
  };
  const { components, stories } = await exportFixture(data, "story-control-filter");
  const load = generatedModules({ ...components, ...stories });
  type SearchField = FigmaticComponent<{ Size: "Large" }>;
  type SearchPanel = FigmaticComponent<{ Layout: "Wide" }, { Search: SearchField; Hint: FigmaticComponent }>;
  const { Playground } = load("./components/search-panel.stories.js") as { Playground: Story<SearchPanel> };
  const { Playground: FieldPlayground } = load("./components/search-field.stories.js") as {
    Playground: Story<SearchField>;
  };
  expect(Playground.args).toEqual({ value: "Ordinary label", hintPlaceholder: "Search terms" });
  expect(Object.keys(Playground.argTypes)).toEqual(["value", "hintPlaceholder"]);
  expect(FieldPlayground.args).toEqual({});
  expect(FieldPlayground.argTypes).toEqual({});

  const view = Playground.render({
    ...Playground.args,
    value: "Updated label",
    hintPlaceholder: "Updated placeholder",
    searchContentValue: "Ignored input control",
  });
  const field = FieldPlayground.render(FieldPlayground.args);
  try {
    document.body.append(view, field);
    await Promise.resolve();

    const child = view.getChildInstance("Search");
    expect(view.getVariant("Layout")).toEqual(["Wide"]);
    expect(child?.getVariant("Size")).toEqual(["Large"]);
    expect(view.textContent).toContain("Updated label");
    expect(view.getChildInstance("Hint")?.querySelector("input")?.placeholder).toBe("Updated placeholder");
    expect(child?.querySelector("input")?.value).toBe("Authored search");
    expect(field.querySelector("input")?.value).toBe("Default search");
  } finally {
    view.remove();
    field.remove();
  }
});

test("keeps duplicate component names distinct through HTML, nested instances, and Storybook", async () => {
  const sources = [
    { id: "1:1", name: "Duplicate Search", caption: "First component" },
    { id: "1:2", name: "Duplicate Search", caption: "Second component" },
    { id: "1:3", name: "Duplicate-Search", caption: "Same filename after normalization" },
    { id: "1:4", name: "State=Idle", caption: "Component set", componentSetId: "1:5" },
  ];
  const nodes = sources.map(({ id, name, caption }) => ({
    id,
    name,
    type: NodeType.Component,
    children: [text(`${id}-caption`, "Caption", caption)],
  }));
  const instanceNames = ["First search", "Second search", "Normalized search", "Search set"];
  const parent = {
    id: "parent",
    name: "Duplicate Search Parent",
    type: NodeType.Component,
    children: sources.map(({ id }, index) => ({
      id: `instance-${index}`,
      name: instanceNames[index],
      type: NodeType.Instance,
      componentId: id,
    })),
  };
  const duplicateFixture = {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "page",
          name: "Components",
          type: NodeType.Canvas,
          children: [
            ...nodes.slice(0, 3),
            { id: "1:5", name: "Duplicate Search", type: NodeType.ComponentSet, children: nodes.slice(3) },
            parent,
          ],
        },
      ],
    },
    components: Object.fromEntries(
      [...sources, parent].map(({ id, name, ...metadata }) => [
        id,
        {
          name,
          description: "",
          key: id,
          ...("componentSetId" in metadata && { componentSetId: metadata.componentSetId }),
        },
      ]),
    ),
    componentSets: { "1:5": { name: "Duplicate Search", description: "", key: "set" } },
  };
  const { components, stories } = await exportFixture(duplicateFixture, "synthetic-duplicate-component-names");
  const stems = ["duplicate-search", "duplicate-search-v1", "duplicate-search-v2", "duplicate-search-v3"];
  expect(Object.keys(components).sort()).toEqual(
    ["tokens.css", "components/duplicate-search-parent.ts", ...stems.map((stem) => `components/${stem}.ts`)].sort(),
  );
  expect(Object.keys(stories).sort()).toEqual(
    [
      "tokens.css",
      "components/duplicate-search-parent.stories.js",
      ...stems.map((stem) => `components/${stem}.stories.js`),
    ].sort(),
  );

  const load = generatedModules({ ...components, ...stories });
  const constructors = stems.map(
    (stem) => load(`./components/${stem}.js`).DuplicateSearch as typeof FigmaticComponent & { readonly TAG: string },
  );
  const titles = stems.map((stem, index) => {
    const { default: meta, Playground } = load(`./components/${stem}.stories.js`) as {
      default: { id: string; title: string; component: string };
      Playground: Story;
    };
    expect(meta).toMatchObject({ id: `figmatic-${stem}`, component: constructors[index].TAG });
    const story = Playground;
    expect(story.args.caption).toBe(sources[index].caption);
    expect(story.render(story.args)).toBeInstanceOf(constructors[index]);
    return meta.title;
  });
  expect(titles[0]).toBe("Components/Duplicate Search");
  expect(new Set(titles.map((title) => title.toLowerCase().replace(/[^a-z\d]+/g, "-"))).size).toBe(stems.length);

  const Parent = load("./components/duplicate-search-parent.js").DuplicateSearchParent as typeof FigmaticComponent;
  const container = new Parent();
  document.body.append(container);
  try {
    for (const [index, name] of instanceNames.entries()) {
      const child = container.getChildInstance(name);
      expect(child).toBeInstanceOf(constructors[index]);
      expect(child?.textContent).toBe(sources[index].caption);
      expect(child?.localName).toBe(getComponentTag(`figmatic-${stems[index]}`, buildManifest.version));
    }
  } finally {
    container.remove();
  }
});

test("exports matching components and stories for selected pages and renderable definitions", async () => {
  const panel = {
    id: "panel",
    name: "Scoped Panel",
    type: NodeType.Component,
    children: [
      text("panel-label", "Caption", "Selected panel"),
      { id: "remote-instance", name: "Remote", type: NodeType.Instance, componentId: "remote" },
    ],
  };
  const draft = { id: "draft", name: panel.name, type: NodeType.Component };
  const hidden = { id: "hidden", name: "Hidden draft", type: NodeType.Component, visible: false };
  const scopedFixture = {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        { id: "page", name: "Components", type: NodeType.Canvas, children: [panel, hidden] },
        { id: "draft-page", name: "Work in Progress", type: NodeType.Canvas, children: [draft] },
      ],
    },
    components: {
      panel: { name: panel.name, description: "", key: panel.id },
      draft: { name: draft.name, description: "", key: draft.id },
      hidden: { name: hidden.name, description: "", key: hidden.id },
      remote: { name: "Remote component", description: "", key: "remote", remote: true },
    },
  };
  const { components, stories } = await exportFixture(scopedFixture, "synthetic-scoped-storybook");
  expect(Object.keys(components).sort()).toEqual(["components/scoped-panel.ts", "tokens.css"]);
  expect(Object.keys(stories).sort()).toEqual(["components/scoped-panel.stories.js", "tokens.css"]);
  const load = generatedModules({ ...components, ...stories });
  const { Playground } = load("./components/scoped-panel.stories.js") as { Playground: Story };
  expect(Playground.args.caption).toBe("Selected panel");
  expect(Playground.render(Playground.args).localName).toBe(
    getComponentTag("figmatic-scoped-panel", buildManifest.version),
  );
});

test("uses configurable defaults and a literal separator in Storybook variant selections", async () => {
  const options = { variantSeparator: " | ", defaultVariant: "Rest" };
  const names = ["Mode=Compact | Wide, State=Rest", "Mode=Rest, State=Rest", "Mode=Hover | Active, State=Rest"];
  const variants = names.map((name, index) => ({
    id: `configured-${index}`,
    name,
    type: NodeType.Component,
    children: [text(`configured-label-${index}`, "Heading", name)],
  }));
  const file = {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "page",
          name: "Components",
          type: NodeType.Canvas,
          children: [{ id: "set", name: "Configured Story", type: NodeType.ComponentSet, children: variants }],
        },
      ],
    },
    components: Object.fromEntries(
      variants.map(({ id, name }) => [id, { name, description: "", key: id, componentSetId: "set" }]),
    ),
    componentSets: { set: { name: "Configured Story", description: "", key: "set" } },
  };
  const { components, stories } = await exportFixture(file, "synthetic-configured-storybook", options);
  const load = generatedModules({ ...components, ...stories });
  const emitted = load("./components/configured-story.stories.js") as {
    Playground: Story;
    VisualModeCompactWideStateRest: Story;
    VisualModeHoverActiveStateRest: Story;
  };
  const combined = emitted.VisualModeCompactWideStateRest;
  const pseudo = emitted.VisualModeHoverActiveStateRest;
  expect(emitted.Playground.argTypes.mode.options).toEqual(["Compact, Wide", "Rest"]);
  const interactive = emitted.Playground.render({ ...emitted.Playground.args, mode: "Compact, Wide" });
  expect(interactive.getAttribute("data-figma-variant-mode")).toBe("Compact,Wide");
  expect(interactive.hasAttribute("data-figma-variant-state")).toBe(false);
  expect(combined.render({}).getAttribute("data-figma-variant-mode")).toBe("Compact,Wide");
  const hovered = pseudo.render({});
  expect(hovered.hasAttribute("data-figma-variant-mode")).toBe(false);
  expect(hovered.hasAttribute("data-figma-variant-state")).toBe(false);
  const visual = hovered.getAttribute("data-figma-visual");
  expect(visual).not.toBeNull();
  expect(components["components/configured-story.ts"]).toContain(`[data-figma-visual="${visual}"]`);
  expect(components["components/configured-story.ts"]).toContain(".fv1:active:hover");
});
