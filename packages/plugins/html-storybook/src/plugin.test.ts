import { posix } from "node:path";
import { Figmatic, FigmaticEvents, FigmaticSeverity, NodeType, StyleType } from "@mcastiello/figmatic";
import { createHtmlPlugin, matchVariantIndex, type HtmlExportOptions } from "@mcastiello/figmatic-html-plugin";
import ts from "typescript";
import {
  FigmaticComponent,
  FigmaticInputComponent,
  formatVariantAttributeValue,
  getComponentTag,
} from "../../html/src/component";
import { createHtmlStorybookPlugin } from "./index";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
const buildManifest = { version: "7.2.0" };
const captionProperty = "Caption#20:1";

type GeneratedInput<Variants extends Record<keyof Variants, string> = Record<string, string>> =
  FigmaticInputComponent<Variants> & { readonly input: HTMLInputElement | undefined };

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
      {
        ...text(`${id}-heading`, "Heading", `${state} heading`),
        characterStyleOverrides: Array.from(state, () => 1),
        styleOverrideTable: { 1: { fontWeight: 700 } },
      },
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

function generatedModules(
  files: Record<string, string>,
  previewHooks: Record<string, unknown> = {},
): (entry: string) => Record<string, unknown> {
  const modules = new Map<string, Record<string, unknown>>([
    [
      runtimeImport,
      { FigmaticComponent, FigmaticInputComponent, formatVariantAttributeValue, getComponentTag, matchVariantIndex },
    ],
    ["storybook/preview-api", previewHooks],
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
    default: { id: string; title: string };
    Playground: { render(args: object): FigmaticComponent<object, { Flag: FigmaticComponent }> };
  };
  const flagClass = load(`${flagModule}.js`).SVGFlag;
  expect(story.default).toMatchObject({
    id: "preview-ui-product-library-country-tile",
    title: "Exportable components/Product Library Country Tile",
  });
  expect(load(`${flagModule}.stories.js`).default).toMatchObject({
    id: "preview-ui-svg-flag",
    title: "LibraryAssets/SVG Flag",
  });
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

test("formats component names in Storybook titles without changing page names, paths, or story IDs", async () => {
  const pageName = "Exportable assets";
  const cases = [
    ["Icon/additional-info", "icon-additional-info", "Icon/Additional Info"],
    ["AnalystRatings", "analyst-ratings", "Analyst Ratings"],
    ["Icon/alertCircleLine", "icon-alert-circle-line", "Icon/Alert Circle Line"],
    ["market_data / API /XAUUSDChart", "market-data-api-xauusd-chart", "Market Data/API/XAUUSD Chart"],
  ];
  const nodes = cases.map(([name], index) => ({
    id: "component-" + index,
    name,
    type: NodeType.Component,
    children: [text("caption-" + index, "Caption", "Sample")],
  }));
  const data = {
    ...fixture,
    document: {
      ...fixture.document,
      children: [{ id: "assets", name: pageName, type: NodeType.Canvas, children: nodes }],
    },
    components: Object.fromEntries(nodes.map(({ id, name }) => [id, { name, description: "", key: id }])),
    componentSets: {},
  };
  const { components, stories } = await exportFixture(data, "story-title-casing", undefined, [pageName]);
  const load = generatedModules({ ...components, ...stories });
  for (const [, stem, title] of cases) {
    const module = "exportable-assets/" + stem + ".stories.js";
    const story = load(module);
    expect(story.default).toMatchObject({ id: "figmatic-" + stem, title: pageName + "/" + title });
    expect(story.Playground).toBeDefined();
    expect(story.VisualDefault).toMatchObject({ name: "Visuals/Default" });
  }
});

type Panel = FigmaticComponent<{ State: "Idle" | "Focused" }, { Detail: FigmaticComponent }>;
type Story<Rendered = Panel> = {
  args: Record<string, string | boolean>;
  argTypes: Record<
    string,
    { name: string; control: string | { type: string }; options?: string[]; table: { category: string } }
  >;
  render(args: Record<string, unknown>, context?: { hooks: object }): Rendered;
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
  expect(stories["components/story-panel.stories.js"]).not.toContain("innerHTML");
  expect(stories["components/story-panel.stories.js"]).toContain("Focused left");
  expect(components["components/story-panel.ts"]).not.toContain("Idle heading");
  expect(components["components/story-panel.ts"]).not.toContain("Focused left");
  expect(components["components/story-detail.ts"]).not.toContain("Design caption");
  expect(components["components/story-query.ts"]).not.toContain("Search terms");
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
  try {
    document.body.append(idle, unedited, focused);
    await Promise.resolve();

    expect(idle.localName).toBe(panelClass.TAG);
    expect(idle.getVariant("State")).toEqual(["Idle"]);
    expect(focused.getVariant("State")).toEqual(["Focused"]);
    expect(unedited.getAttribute("data-heading")).toBe("Focused heading");
    expect(unedited.querySelector(detailClass.TAG)?.getAttribute("data-caption")).toBe("Focused left");
    const loudDetail = unedited.querySelector<FigmaticComponent>(`${detailClass.TAG}[data-figma-variant-tone="Loud"]`);
    const loudQuery = loudDetail?.getChildInstance("Query") as FigmaticInputComponent | undefined;
    expect(loudQuery?.placeholder).toBe("Expanded search terms");
    expect(loudDetail?.getAttribute("data-caption")).toBe("Loud detail");
    expect(idle.getAttribute("data-heading")).toBe("Idle heading");
    const styledHeading = idle.querySelector<HTMLElement>(":scope > * > [data-figma-text] > span");
    expect(styledHeading?.textContent).toBe("Idle");
    expect(styledHeading?.style.fontWeight).toBe("700");
    expect(unedited.querySelector(":scope > * > [data-figma-text] > span")?.textContent).toBe("Focused");
    expect(focused.querySelector(":scope > * > [data-figma-text] > span")).toBeNull();
    expect(idle.textContent).toContain("Idle left");
    expect(idle.textContent).toContain("Idle right");
    expect(focused.textContent).toContain(plainText);
    expect(focused.querySelector("em")).toBeNull();

    const [left, right] = focused.querySelectorAll<
      FigmaticComponent<{ Tone: string }, { Query: GeneratedInput<{ Mode: string }> }>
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
    expect(left.querySelector("[data-figma-text]")?.textContent).toBe("");
    expect(right.textContent).toContain("Second caption");
    const leftQuery = left.getChildInstance("Query");
    const rightQuery = right.getChildInstance("Query");
    expect(leftQuery?.getVariant("Mode")).toEqual(["Default"]);
    expect(rightQuery?.getVariant("Mode")).toEqual(["Expanded"]);
    expect(leftQuery?.placeholder).toBe("Search terms");
    expect(rightQuery?.placeholder).toBe('New "query"');
    expect(rightQuery?.value).toBe("");
    const editors = rightQuery?.querySelectorAll<HTMLInputElement>("input[data-figma-input]");
    expect(editors).toHaveLength(1);
    expect(rightQuery?.input).toBe(editors?.[0]);
    expect(rightQuery?.input?.type).toBe("text");
    expect(rightQuery?.input?.placeholder).toBe('New "query"');
  } finally {
    idle.remove();
    unedited.remove();
    focused.remove();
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
            characterStyleOverrides: [1, 1, 1],
            styleOverrideTable: { 1: { fontWeight: 700 } },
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
  expect(stories["components/search-panel.stories.js"]).toContain("Authored search");
  expect(components["components/search-panel.ts"]).not.toContain("Authored search");
  expect(components["components/search-field.ts"]).not.toContain("Default search");
  const load = generatedModules({ ...components, ...stories });
  type SearchField = GeneratedInput<{ Size: "Large" }>;
  type SearchPanel = FigmaticComponent<{ Layout: "Wide" }, { Search: SearchField; Hint: GeneratedInput }>;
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
  expect(field.input).toBeUndefined();
  try {
    document.body.append(view, field);
    await Promise.resolve();

    expect(view).not.toHaveProperty("input");
    const child = view.getChildInstance("Search");
    expect(view.getVariant("Layout")).toEqual(["Wide"]);
    expect(child?.getVariant("Size")).toEqual(["Large"]);
    expect(view.textContent).toContain("Updated label");
    const hint = view.getChildInstance("Hint");
    expect(hint?.placeholder).toBe("Updated placeholder");
    expect(hint?.input?.placeholder).toBe("Updated placeholder");
    expect(child?.value).toBe("Authored search");
    expect(child?.input?.value).toBe("Authored search");
    expect(field.value).toBe("Default search");
    expect(field.input?.value).toBe("Default search");
    expect(field.input?.childNodes).toHaveLength(0);
  } finally {
    view.remove();
    field.remove();
  }
});

test("applies only the authored boolean Playground states of the root component", async () => {
  const [page] = fixture.document.children;
  const fieldVariants = ["Default", "Invalid", "Required", "Readonly", "Hover"].map((state, index) => ({
    id: `field-${state}`,
    name: `State=${state}`,
    type: NodeType.Component,
    children: [{ ...text(`hint-${state}`, "Placeholder", `${state} hint`), style: { fontSize: 12 + index } }],
  }));
  const panelVariants = ["Default", "Disabled", "Hover"].map((state) => ({
    id: `panel-${state}`,
    name: `State=${state}`,
    type: NodeType.Component,
    children: [{ id: `search-${state}`, name: "Search", type: NodeType.Instance, componentId: fieldVariants[0].id }],
  }));
  const sources = [
    { id: "field-set", name: "Validated Field", description: "Search input", children: fieldVariants },
    { id: "panel-set", name: "Search Wrapper", description: "", children: panelVariants },
  ];
  const data = {
    ...fixture,
    document: {
      ...fixture.document,
      children: [{ ...page, children: sources.map((source) => ({ ...source, type: NodeType.ComponentSet })) }],
    },
    components: Object.fromEntries(
      sources.flatMap(({ id, description, children }) =>
        children.map((variant) => [
          variant.id,
          { name: variant.name, description, key: variant.id, componentSetId: id },
        ]),
      ),
    ),
    componentSets: Object.fromEntries(sources.map(({ id, name, description }) => [id, { name, description, key: id }])),
  };
  const { components, stories } = await exportFixture(data, "story-root-input-states");
  const ref = { current: null };
  const load = generatedModules({ ...components, ...stories }, { useArgs: () => [{}, jest.fn()], useRef: () => ref });
  const { Playground: field } = load("./components/validated-field.stories.js") as {
    Playground: Story<GeneratedInput>;
  };
  const { Playground: panel } = load("./components/search-wrapper.stories.js") as {
    Playground: Story<FigmaticComponent>;
  };
  const states = { invalid: "Invalid", required: "Required", readonly: "Readonly" };
  expect(Object.fromEntries(Object.entries(field.args).filter(([, value]) => typeof value === "boolean"))).toEqual({
    invalid: false,
    required: false,
    readonly: false,
  });
  for (const [arg, name] of Object.entries(states)) {
    expect(field.argTypes[arg]).toMatchObject({ name, control: "boolean", table: { category: "Component" } });
  }
  expect(field.argTypes).not.toHaveProperty("hover");
  expect(field.argTypes).not.toHaveProperty("disabled");
  expect(Object.fromEntries(Object.entries(panel.args).filter(([, value]) => typeof value === "boolean"))).toEqual({
    disabled: false,
  });
  expect(Object.keys(panel.argTypes).filter((arg) => panel.argTypes[arg].control === "boolean")).toEqual(["disabled"]);
  const { ValidatedFieldStyles } = load("./components/validated-field.js");
  expect(ValidatedFieldStyles).toContain('[aria-invalid="true"]');

  const context = { hooks: {} };
  const render = (overrides: Record<string, boolean> = {}) => field.render({ ...field.args, ...overrides }, context);
  const input = render();
  const wrapper = panel.render({ ...panel.args, disabled: true, invalid: true, searchInvalid: true });
  try {
    document.body.append(input);
    await Promise.resolve();

    expect(input.placeholder).toBe("Default hint");
    const editor = input.input;
    expect(editor?.placeholder).toBe("Default hint");
    expect(components["components/validated-field.ts"]).not.toContain("--figmatic-active-variant");
    expect(render({ invalid: true })).toBe(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(editor?.getAttribute("aria-invalid")).toBe("true");
    expect(editor?.checkValidity()).toBe(true);

    render({ required: true, readonly: true, disabled: true });
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.required).toBe(true);
    expect(input.readOnly).toBe(true);
    expect(input.disabled).toBe(false);
    expect(editor?.required).toBe(true);
    expect(editor?.readOnly).toBe(true);
    expect(editor?.disabled).toBe(false);

    render();
    expect(input.required).toBe(false);
    expect(input.readOnly).toBe(false);
    expect(input.disabled).toBe(false);
    expect(editor?.required).toBe(false);
    expect(editor?.readOnly).toBe(false);
    expect(editor?.placeholder).toBe("Default hint");

    expect(wrapper.hasAttribute("disabled")).toBe(true);
    expect(wrapper.hasAttribute("aria-invalid")).toBe(false);
  } finally {
    input.remove();
  }
});

test("keeps resting preview copy in CSS states, including nested placement variants", async () => {
  const fieldVariants = [
    {
      id: "sample-default",
      name: "Mode=Default, State=Default",
      type: NodeType.Component,
      children: [
        text("default-value", "Input Value", "Default value"),
        text("default-caption", "Caption", "Default caption"),
      ],
    },
    {
      id: "sample-hover",
      name: "Mode=Default, State=Hover",
      type: NodeType.Component,
      children: [
        text("hover-value", "Input Value", "Hover value"),
        text("hover-caption", "Caption", "Hover caption"),
        text("hover-helper", "Helper", "Hover-only copy"),
      ],
    },
    {
      id: "sample-compact",
      name: "Mode=Compact, State=Default",
      type: NodeType.Component,
      children: [
        {
          id: "compact-editor-frame",
          name: "Compact Editor",
          type: NodeType.Frame,
          children: [text("compact-value", "Input Value", "Compact value")],
        },
        text("compact-caption", "Caption", "Compact caption"),
      ],
    },
  ];
  const sampleField = {
    id: "sample-field",
    name: "Sample Field",
    type: NodeType.ComponentSet,
    children: fieldVariants,
  };
  const panelVariants = ["Default", "Hover", "Active"].map((state, index) => ({
    id: "panel-" + state,
    name: "State=" + state,
    type: NodeType.Component,
    children: [
      {
        id: "field-instance-" + state,
        name: "Field",
        type: NodeType.Instance,
        componentId: fieldVariants[index === 1 ? 2 : 0].id,
      },
      ...(index === 2 ? [text("panel-active-helper", "Active Helper", "Authored active copy")] : []),
    ],
  }));
  const samplePanel = {
    id: "sample-panel",
    name: "Sample Panel",
    type: NodeType.ComponentSet,
    children: panelVariants,
  };
  const [page] = fixture.document.children;
  const data = {
    ...fixture,
    document: {
      ...fixture.document,
      children: [{ ...page, children: [sampleField, samplePanel] }],
    },
    components: Object.fromEntries([
      ...fieldVariants.map(({ id, name }) => [
        id,
        { name, description: "Search input", key: id, componentSetId: sampleField.id },
      ]),
      ...panelVariants.map(({ id, name }) => [id, { name, description: "", key: id, componentSetId: samplePanel.id }]),
    ]),
    componentSets: {
      [sampleField.id]: { name: sampleField.name, description: "Search input", key: sampleField.id },
      [samplePanel.id]: { name: samplePanel.name, description: "", key: samplePanel.id },
    },
  };
  const { components, stories } = await exportFixture(data, "story-preview-live-css");
  const refs = { current: null };
  const args: Record<string, unknown> = {};
  const updateArgs = (updates: Record<string, unknown>) => Object.assign(args, updates);
  const load = generatedModules(
    { ...components, ...stories },
    {
      useArgs: () => [args, updateArgs],
      useRef: () => refs,
    },
  );
  type SamplePanel = FigmaticComponent<Record<string, string>, { Field: GeneratedInput<{ Mode: string }> }>;
  const { Playground, VisualStateHover } = load("./components/sample-panel.stories.js") as {
    Playground: Story<SamplePanel>;
    VisualStateHover: Story<SamplePanel>;
  };
  expect(stories["components/sample-field.stories.js"]).not.toContain("Hover-only copy");
  expect(components["components/sample-field.ts"]).not.toContain("--figmatic-active-variant");
  const panelSource = components["components/sample-panel.ts"];
  expect(panelSource).toContain("--figmatic-active-variant: 1;");
  expect(panelSource).not.toContain("--figmatic-active-variant: 2;");
  const context = { hooks: {} };
  Object.assign(args, Playground.args);
  const render = (updates = {}) => Playground.render(Object.assign(args, updates), context);
  const view = render();
  try {
    document.body.append(view);
    await Promise.resolve();
    const field = view.getChildInstance("Field")!;
    const editor = field.input!;
    expect(editor.value).toBe("Default value");
    render({ activeHelper: "Active preview help" });
    expect(view.getAttribute("data-active-helper")).toBe("Active preview help");
    expect(field.value).toBe("Default value");
    expect(field.getAttribute("data-caption")).toBe("Default caption");
    expect(field.hasAttribute("data-helper")).toBe(false);

    editor.focus();
    expect(document.activeElement).toBe(editor);
    editor.value = "Entered by the user";
    editor.setSelectionRange(2, 7);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    // Hover changes only the field's CSS. It does not need a runtime row marker.
    editor.dispatchEvent(new Event("pointerover", { bubbles: true }));
    await Promise.resolve();
    expect(view.getChildInstance("Field")).toBe(field);
    expect(field.input).toBe(editor);
    expect(field.value).toBe("Entered by the user");
    expect(field.defaultValue).toBe("Default value");
    expect(field.getAttribute("data-caption")).toBe("Default caption");
    expect(field.hasAttribute("data-helper")).toBe(false);

    render({ fieldHelper: "Help from Controls" });
    expect(field.getAttribute("data-helper")).toBe("Help from Controls");
    // Simulate the parent's scoped CSS marker since its hover changes the child's selected mode.
    view.style.setProperty("--figmatic-active-variant", "1");
    editor.dispatchEvent(new Event("pointerover", { bubbles: true }));
    await Promise.resolve();
    expect(field.getVariant("Mode")).toEqual(["Compact"]);
    const compactEditor = field.input!;
    expect(compactEditor).not.toBe(editor);
    expect(document.activeElement).toBe(compactEditor);
    expect(field.value).toBe("Entered by the user");
    expect(field.defaultValue).toBe("Default value");
    expect(field.getAttribute("data-input-value-2")).toBe("Default value");
    expect(compactEditor.value).toBe("Entered by the user");
    expect([compactEditor.selectionStart, compactEditor.selectionEnd]).toEqual([2, 7]);
    expect(field.getAttribute("data-caption")).toBe("Default caption");
    expect(field.getAttribute("data-helper")).toBe("Help from Controls");

    render({ fieldCaption: "Edited caption" });
    view.style.removeProperty("--figmatic-active-variant");
    compactEditor.dispatchEvent(new Event("pointerout", { bubbles: true }));
    await Promise.resolve();
    expect(field.getVariant("Mode")).toEqual(["Default"]);
    expect(field.input).toBe(editor);
    expect(document.activeElement).toBe(editor);
    expect(field.value).toBe("Entered by the user");
    expect(field.getAttribute("data-caption")).toBe("Edited caption");

    render({ fieldMode: "Compact", fieldCaption: Playground.args.fieldCaption });
    expect(field.getVariant("Mode")).toEqual(["Compact"]);
    expect(field.defaultValue).toBe("Compact value");
    expect(field.value).toBe("Entered by the user");
    expect(field.getAttribute("data-caption")).toBe("Compact caption");

    view.style.setProperty("--figmatic-active-variant", "1");
    compactEditor.dispatchEvent(new Event("pointerover", { bubbles: true }));
    await Promise.resolve();
    expect(field.defaultValue).toBe("Compact value");
    expect(field.getAttribute("data-caption")).toBe("Compact caption");

    const visual = VisualStateHover.render({});
    expect(visual.style.getPropertyValue("--figmatic-active-variant")).toBe("1");
    document.body.append(visual);
    try {
      await Promise.resolve();
      const visualField = visual.getChildInstance("Field");
      expect(visualField?.getVariant("Mode")).toEqual(["Compact"]);
      expect(visualField?.value).toBe("Default value");
      expect(visualField?.getAttribute("data-caption")).toBe("Default caption");
    } finally {
      visual.remove();
    }
  } finally {
    view.remove();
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
  expect(titles).toEqual([
    "Components/Duplicate Search",
    "Components/Duplicate Search (v1)",
    "Components/Duplicate Search (v2)",
    "Components/Duplicate Search (v3)",
  ]);

  const Parent = load("./components/duplicate-search-parent.js").DuplicateSearchParent as typeof FigmaticComponent;
  const container = new Parent();
  const { Playground } = load("./components/duplicate-search-parent.stories.js") as {
    Playground: Story<FigmaticComponent>;
  };
  const story = Playground.render(Playground.args);
  document.body.append(container, story);
  try {
    await Promise.resolve();
    for (const [index, name] of instanceNames.entries()) {
      const child = container.getChildInstance(name);
      expect(child).toBeInstanceOf(constructors[index]);
      expect(child?.querySelector("[data-figma-text]")?.textContent).toBe("");
      expect(child?.localName).toBe(getComponentTag(`figmatic-${stems[index]}`, buildManifest.version));
      expect(story.getChildInstance(name)?.querySelector("[data-figma-text]")?.textContent).toBe(
        sources[index].caption,
      );
    }
  } finally {
    container.remove();
    story.remove();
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
    absoluteBoundingBox: { x: 0, y: 0, width: 160 + index * 16, height: 48 },
    children: [
      { ...text(`configured-label-${index}`, "Heading", name), style: { fontSize: 12 + index } },
      ...(index === 2 ? [text("configured-help", "Helper", "Authored CSS-only copy")] : []),
    ],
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
  expect(interactive.hasAttribute("data-helper")).toBe(false);
  const edited = emitted.Playground.render({ ...emitted.Playground.args, helper: "Preview help" });
  expect(edited.getAttribute("data-helper")).toBe("Preview help");
  expect(combined.render({}).getAttribute("data-figma-variant-mode")).toBe("Compact,Wide");
  const hovered = pseudo.render({});
  expect(hovered.hasAttribute("data-figma-variant-mode")).toBe(false);
  expect(hovered.hasAttribute("data-figma-variant-state")).toBe(false);
  const production = components["components/configured-story.ts"];
  expect(production).toMatch(/\.v[0-9]+:active:hover/);
  expect(production).not.toContain("data-figma-visual");
  expect(production).not.toContain("data-figma-story-variant");
  expect(production).not.toContain("--figmatic-active-variant");
  expect(hovered.getAttribute("data-figma-story-variant")).toBe("2");
  expect(hovered.style.getPropertyValue("--figmatic-active-variant")).toBe("");
  expect(hovered.style.width).toBe("12rem");
  expect(hovered.style.height).toBe("3rem");
  expect(interactive.hasAttribute("data-figma-story-variant")).toBe(false);
  const visualStyles = document.head.querySelectorAll(`style[data-figma-story-styles="${hovered.localName}"]`);
  expect(visualStyles).toHaveLength(1);
  const styles = visualStyles[0];
  expect(styles.textContent).toContain(`@scope (${hovered.localName}[data-figma-story-variant])`);
  expect(styles.textContent).toContain('[data-figma-story-variant="2"]');
  expect(styles.textContent).not.toContain("__FIGMATIC_STORY_HOST__");

  hovered.classList.add("custom-preview", "visible", "v12-note");
  try {
    document.body.append(hovered, interactive);
    await Promise.resolve();
    const fields = [...hovered.querySelectorAll("[data-figma-text]")];
    expect(fields.map(({ textContent }) => textContent)).toEqual(["Mode=Rest, State=Rest", ""]);
    expect([...hovered.classList]).toEqual(["custom-preview", "visible", "v12-note"]);
    expect(interactive.className).toContain("variant-");
    expect([...interactive.classList]).toContainEqual(expect.stringMatching(/^v[0-9]+$/));
  } finally {
    hovered.remove();
    interactive.remove();
    styles.remove();
  }
});
