import { Figmatic, NodeType } from "@mcastiello/figmatic";
import { HtmlPlugin } from "@mcastiello/figmatic-html-plugin";
import ts from "typescript";
import { FigmaticComponent, getComponentTag } from "../../html/src/component";
import { HtmlStorybookPlugin } from "./index";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
const buildManifest = { version: "7.2.0" };
const fileKey = "synthetic-html-storybook";
const fileUrl = `https://api.figma.com/v1/files/${fileKey}`;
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

async function exportFixture() {
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const fetch = jest.fn(async (url: string) => {
    if (url === fileUrl) return { ok: true, json: async () => fixture };
    if (url === `${fileUrl}/variables/local` || url === `${fileUrl}/variables/published`) return { ok: false };
    throw new Error(`Unexpected request ${url}`);
  });
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetch });
  try {
    await Figmatic.load(fileKey, "test-only-token", ["Components"]);
    Figmatic.registerExportPlugin(HtmlPlugin, "html");
    Figmatic.registerExportPlugin(HtmlStorybookPlugin, "storybook");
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
    [runtimeImport, { FigmaticComponent, getComponentTag }],
    ["../../package.json", buildManifest],
  ]);
  const load = (specifier: string): Record<string, unknown> => {
    const name = specifier.replace(/^\.\//, "");
    const cached = modules.get(name);
    if (cached) return cached;

    const source = files[name] ?? files[name.replace(/\.js$/, ".ts")];
    if (source === undefined) throw new Error(`Missing generated module ${name}`);

    const exports = {};
    modules.set(name, exports);
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    new Function("require", "exports", outputText)(load, exports);
    return exports;
  };
  return load;
}

type Panel = FigmaticComponent<{ State: "Idle" | "Focused" }, { Detail: FigmaticComponent }>;
type Story = {
  args: Record<string, string>;
  argTypes: Record<string, { name: string; control: string }>;
  render(args: Record<string, unknown>): Panel;
};
type PanelStories = { default: unknown; StateIdle: Story; StateFocused: Story };

test("exports live variant stories with independent controls for same-named child occurrences", async () => {
  const { components, stories } = await exportFixture();
  expect(components["story-panel.ts"]).toBeDefined();
  expect(stories["story-panel.stories.js"]).toBeDefined();
  expect(stories["story-detail.stories.js"]).toBeDefined();
  expect(stories["story-query.stories.js"]).toBeDefined();
  expect(stories["story-panel.stories.js"]).not.toContain("textContent");
  const load = generatedModules({ ...components, ...stories });
  const generated = load("./story-panel.stories.js") as PanelStories;
  const panelClass = load("./story-panel.js").StoryPanelElement as { readonly TAG: string; readonly VERSION: string };
  const detailClass = load("./story-detail.js").StoryDetailElement as typeof FigmaticComponent & {
    readonly TAG: string;
  };
  const { default: meta, StateIdle, StateFocused } = generated;
  expect(panelClass.VERSION).toBe(buildManifest.version);
  expect(panelClass.TAG).toBe(getComponentTag("figmatic-story-panel", buildManifest.version));
  expect(meta).toEqual({ id: "figmatic-story-panel", title: "Story Panel", component: panelClass.TAG });
  expect(StateIdle.args).toEqual({
    heading: "Idle heading",
    detailCaption: "Idle left",
    detailQueryPlaceholder: "Search terms",
    detailCaption2: "Idle right",
    detailQueryPlaceholder2: "Search terms",
  });
  expect(StateFocused.args).toMatchObject({
    heading: "Focused heading",
    detailCaption: "Focused left",
    detailCaption2: "Focused right",
  });
  expect(StateFocused.argTypes.detailCaption2).toEqual({ name: "Detail / Caption", control: "text" });

  const idle = StateIdle.render(StateIdle.args);
  const plainText = "<em>New heading & detail</em>";
  const focused = StateFocused.render({
    ...StateFocused.args,
    heading: plainText,
    detailCaption: "",
    detailCaption2: "Second caption",
    detailQueryPlaceholder2: 'New "query"',
  });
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
    document.body.append(idle, focused);
    await Promise.resolve();

    expect(idle.localName).toBe(panelClass.TAG);
    expect(idle.getVariant("State")).toEqual(["Idle"]);
    expect(focused.getVariant("State")).toEqual(["Focused"]);
    expect(idle.textContent).toContain("Idle left");
    expect(idle.textContent).toContain("Idle right");
    expect(focused.textContent).toContain(plainText);
    expect(focused.querySelector("em")).toBeNull();

    const [left, right] = focused.querySelectorAll<FigmaticComponent>(detailClass.TAG);
    expect(focused.getChildInstance("Detail")).toBe(left);
    expect(left).toBeInstanceOf(detailClass);
    expect(right).toBeInstanceOf(detailClass);
    expect(left.getAttribute("data-figma-instance-id")).not.toBe(right.getAttribute("data-figma-instance-id"));
    expect(left.getAttribute("data-caption")).toBe("");
    expect(right.getAttribute("data-caption")).toBe("Second caption");
    expect(left.textContent).toBe("");
    expect(right.textContent).toBe("Second caption");
    expect(left.querySelector("input")?.placeholder).toBe("Search terms");
    expect(right.querySelector("input")?.placeholder).toBe('New "query"');
    expect(right.querySelector("input")?.value).toBe("");
  } finally {
    idle.remove();
    focused.remove();
    consoleError.mockRestore();
  }
});
