import {
  ColorValue,
  EffectType,
  Figmatic,
  NodeStyles,
  NodeStylesCollection,
  NodesCollection,
  NodeType,
  PaintType,
  StyleType,
  TokensCollection,
  VariableType,
  type FigmaNode,
} from "@mcastiello/figmatic";
import { getNodeRules, getPaintStyle } from "./styles";
import { hasImageFills } from "./image-fills";
import { applyStyleTokens, getStyleThemes } from "./style-tokens";
import { generateTokens, getTokenThemes } from "./tokens";

const red = new ColorValue({ r: 1, g: 0, b: 0, a: 1 });
const blue = new ColorValue({ r: 0, g: 0, b: 1, a: 1 });
const solid = (color: ColorValue) => ({ type: PaintType.Solid, color });

function style(id: string, name: string, styleType = StyleType.Fill, remote = false) {
  NodeStylesCollection.set(id, { id, name, key: id, styleType, description: "", remote });
}

function node(id: string, definition: Record<string, unknown>, type = NodeType.Rectangle): FigmaNode {
  const shape = { id, type, definition } as FigmaNode;
  NodesCollection.set(id, shape);
  return shape;
}

afterEach(() => {
  NodesCollection.clear();
  TokensCollection.clear();
  jest.restoreAllMocks();
});

test("uses top-level style folders independently of named variable modes", () => {
  jest.spyOn(TokensCollection, "getCollection").mockReturnValue({
    id: "palette",
    key: "palette",
    name: "Component tokens",
    variableIds: ["ink"],
    defaultModeId: "day",
    modes: [
      { modeId: "day", name: "Morning Shift" },
      { modeId: "evening", name: "Evening Shift" },
    ],
  });
  TokensCollection.set("ink", {
    id: "ink",
    name: "Ink",
    key: "ink",
    description: "",
    scopes: [],
    resolvedType: VariableType.Color,
    variableCollectionId: "palette",
    valuesByMode: { day: red, evening: blue },
  });
  style("day-paint", "Light / Cards / Surface");
  style("night-paint", "CMC-Institutional / Cards / Surface");
  style("unseen", "Unknown Folder / Unused Style");
  const day = node("day", {
    styles: { fill: "day-paint" },
    fills: [solid(red)],
    boundVariables: { fills: [{ type: "VARIABLE_ALIAS", id: "ink" }] },
  });
  node("night", { styles: { fills: "night-paint" }, fills: [solid(blue)] });
  const references = new Map<string, ReadonlyMap<string, string>>();
  const css = generateTokens(references);
  const surface = "--figma-style-theme-paint-cards-surface-background";

  expect(getTokenThemes().map(({ id }) => id)).toEqual(["morning-shift", "evening-shift"]);
  expect(getStyleThemes()).toEqual([
    { id: "cmc-institutional", label: "cmc-institutional", classes: ["figma-style-theme-cmc-institutional"] },
    { id: "light", label: "light", classes: ["figma-style-theme-light"] },
  ]);
  expect(css.match(/:root\.theme-evening-shift[^}]+/u)?.[0]).not.toContain(surface);
  expect(css.match(/:root\.figma-style-theme-cmc-institutional[^}]+/u)?.[0]).toContain(`${surface}: #0000ff;`);
  expect(css).toContain(
    "--figma-style-light-paint-cards-surface-background: var(--figma-component-tokens-ink, #ff0000);",
  );
  expect(references.get("day-paint")?.get("background")).toBe(surface);
  expect(references.get("night-paint")?.get("background")).toBe(surface);
  expect(applyStyleTokens(day, getNodeRules(day), references, false)).toEqual({
    background: `var(${surface}, var(--figma-component-tokens-ink, #ff0000))`,
  });
});

test("uses only top-level local folders as themes and preserves remote style tokens", () => {
  style("local-dark", "Dark/Cards/Surface");
  style("local-light", "Light/Cards/Surface");
  style("local-institutional", "CMC-Institutional/Cards/Surface");
  style("local-institutional2", "CMC-Institutional2/Cards/Surface");
  style("a-remote-dark", "Dark/Cards/Surface", StyleType.Fill, true);
  style("remote-desktop", "Desktop/Cards/Surface", StyleType.Fill, true);
  style("flat", "Highlight");

  for (const id of [
    "local-light",
    "local-institutional",
    "local-institutional2",
    "a-remote-dark",
    "remote-desktop",
    "flat",
  ]) {
    node(id, { styles: { fill: id }, fills: [solid(red)] });
  }
  node("local-dark", { styles: { fill: "local-dark" }, fills: [solid(blue)] });

  const references = new Map<string, ReadonlyMap<string, string>>();
  const css = generateTokens(references);
  expect(getStyleThemes().map(({ id }) => id)).toEqual(["cmc-institutional", "cmc-institutional2", "dark", "light"]);
  expect(css.match(/:root\.figma-style-theme-dark[^}]+/u)?.[0]).toContain(
    "--figma-style-theme-paint-cards-surface-background: #0000ff;",
  );
  expect(css).not.toContain(":root.figma-style-theme-cards");
  expect(css).not.toContain(":root.figma-style-theme-desktop");
  for (const [id, token] of [
    ["remote-desktop", "--figma-style-paint-desktop-cards-surface-background"],
    ["a-remote-dark", "--figma-style-paint-dark-cards-surface-background"],
    ["flat", "--figma-style-paint-highlight-background"],
  ]) {
    expect(references.get(id)?.get("background")).toBe(token);
    expect(css).toContain(`${token}: #ff0000;`);
  }
});

test("serializes paint stacks with a usable linear or radial gradient", () => {
  style("linear", "Paints/Vivid Gradient");
  style("radial", "Highlight");
  style("hidden", "Hidden Paint");
  const stops = [
    { color: red, position: 0 },
    { color: blue, position: 1 },
  ];
  const linear = {
    type: PaintType.GradientLinear,
    gradientHandlePositions: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ],
    gradientStops: stops,
  };
  const radial = {
    type: PaintType.GradientRadial,
    gradientHandlePositions: [
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.5 },
      { x: 0.5, y: 1 },
    ],
    gradientStops: stops,
  };
  node("invalid", { styles: { fills: "linear" }, fills: [linear] });
  node("gradient", { styles: { fills: "linear" }, fills: [solid(blue), linear], size: { x: 100, y: 50 } });
  node("highlight", { styles: { fills: "radial" }, fills: [radial], size: { x: 80, y: 40 } });
  node("hidden", { styles: { fills: "hidden" }, fills: [{ ...solid(red), visible: false }] });

  const css = generateTokens();
  expect(css).toContain(
    "--figma-style-paints-paint-vivid-gradient-background: linear-gradient(90deg, #ff0000 0%, #0000ff 100%), linear-gradient(#0000ff, #0000ff);",
  );
  expect(css).toContain(
    "--figma-style-paint-highlight-background: radial-gradient(ellipse 1.25rem 1.25rem at 50% 50%, #ff0000 0%, #0000ff 100%);",
  );
  expect(css).not.toContain("hidden");
});

test("keeps image fills in component paint rules without exporting them as style tokens", () => {
  style("raster", "Light/Picture");
  style("solid", "Light/Underlay");
  const raster = node("raster", {
    styles: { fill: "raster" },
    fills: [solid(red), { type: PaintType.Image, imageRef: "picture", scaleMode: "FILL" }],
  });
  node("solid", { styles: { fill: "solid" }, fills: [solid(blue)] });
  const references = new Map<string, ReadonlyMap<string, string>>();
  const css = generateTokens(references);
  const component = applyStyleTokens(raster, getNodeRules(raster), references, false);

  expect(css).toContain("--figma-style-light-paint-underlay-background: #0000ff;");
  expect(css).not.toContain("picture");
  expect(hasImageFills(css)).toBe(false);
  expect(references.has("raster")).toBe(false);
  expect(hasImageFills(component.background)).toBe(true);
  expect(component.background).toContain("center / cover no-repeat, #ff0000");
});

test("exports effect and typography CSS with independent style references", () => {
  style("day-shadow", "Light / Field / Elevation", StyleType.Effect);
  style("night-shadow", "Dark / Field / Elevation", StyleType.Effect);
  style("day-type", "Light / Field / Typography", StyleType.Text);
  style("night-type", "Dark / Field / Typography", StyleType.Text);
  NodeStyles.set("day-type", { fontSize: 13 });
  NodeStyles.set("night-type", { fontSize: 15 });
  const size = { x: 80, y: 40 };
  const makeShadow = (offset: number, color: ColorValue) => ({
    type: EffectType.DropShadow,
    radius: 5,
    spread: 0,
    offset: { x: 0, y: offset },
    color,
  });
  const panel = node("panel", { styles: { effect: "day-shadow" }, effects: [makeShadow(1, red)], size });
  node("dark-panel", { styles: { effect: "night-shadow" }, effects: [makeShadow(2, blue)], size });
  const text = node("text", { styles: { text: "day-type" } }, NodeType.Text);
  node("dark-text", { styles: { text: "night-type" } }, NodeType.Text);
  const references = new Map<string, ReadonlyMap<string, string>>();
  const css = generateTokens(references);
  const shadow = "--figma-style-theme-effect-field-elevation-box-shadow";
  const font = "--figma-style-theme-text-field-typography-font-size";

  expect(css.match(/:root\.figma-style-theme-dark[^}]+/u)?.[0]).toContain(
    `${shadow}: 0rem 0.125rem 0.3125rem 0rem #0000ff;`,
  );
  expect(css).toContain(`${font}: 0.9375rem;`);
  expect(applyStyleTokens(panel, getNodeRules(panel), references, false)["box-shadow"]).toBe(
    `var(${shadow}, 0rem 0.0625rem 0.3125rem 0rem #ff0000)`,
  );
  expect(applyStyleTokens(text, { "font-size": "0.8125rem" }, references, false)["font-size"]).toBe(
    `var(${font}, 0.8125rem)`,
  );
});

test("uses actual legacy background paint without synthesizing an empty set's background", () => {
  const empty = node(
    "empty",
    {
      fills: [],
      background: [],
      backgroundColor: new ColorValue({ r: 1, g: 1, b: 1, a: 0 }),
    },
    NodeType.ComponentSet,
  );
  const legacy = node("legacy", { fills: [], background: [solid(red)] }, NodeType.ComponentSet);

  expect(getPaintStyle(empty, "fills")).toBeUndefined();
  expect(getPaintStyle(legacy, "fills")).toEqual({ rules: { "background-color": "#ff0000" }, value: "#ff0000" });
});

test("recovers themes from saved styles without exposing the source page or nodes", async () => {
  const shape = (id: string, styleId: string, color: object) => ({
    id,
    name: `Source layer ${id}`,
    type: NodeType.Rectangle,
    styles: { fill: styleId },
    fills: [{ type: PaintType.Solid, color }],
  });
  const canvas = (id: string, name: string, children: object[]) => ({ id, name, type: NodeType.Canvas, children });
  const document = {
    id: "document",
    type: NodeType.Document,
    children: [
      canvas("selected", "Selected components", [shape("selected-layer", "light-style", { r: 1, g: 0, b: 0, a: 1 })]),
      canvas("excluded", "Excluded source page", [
        shape("excluded-layer", "institutional-style", { r: 0, g: 0, b: 1, a: 1 }),
        shape("excluded-override", "light-style", { r: 0, g: 1, b: 0, a: 1 }),
        {
          id: "excluded-shadow",
          type: NodeType.Rectangle,
          styles: { effect: "institutional-shadow" },
          effects: [
            { type: EffectType.DropShadow, radius: 5, offset: { x: 0, y: 1 }, color: { r: 0, g: 0, b: 1, a: 1 } },
          ],
        },
        {
          id: "excluded-type",
          type: NodeType.Text,
          styles: { text: "institutional-text" },
          style: { fontSize: 15 },
          characters: "Private source text",
        },
      ]),
    ],
  };
  const styles = {
    "light-style": { name: "Light/Surface", styleType: StyleType.Fill },
    "institutional-style": { name: "CMC-Institutional/Surface", styleType: StyleType.Fill },
    "institutional-shadow": { name: "CMC-Institutional/Shadow", styleType: StyleType.Effect },
    "institutional-text": { name: "CMC-Institutional/Copy", styleType: StyleType.Text },
  };
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: jest.fn(async (url: string) => ({
      ok: !url.includes("/variables/"),
      json: async () => ({ document, styles }),
    })),
  });

  try {
    await Figmatic.load("style-samples", "test-token", ["Selected components"]);
    expect(Figmatic.fileData?.document.children?.map(({ name }) => name)).toEqual(["Selected components"]);
    expect(NodesCollection.get("excluded-layer")).toBeUndefined();

    const css = generateTokens();
    expect(getStyleThemes().map(({ id }) => id)).toEqual(["cmc-institutional", "light"]);
    const institutional = css.match(/:root\.figma-style-theme-cmc-institutional[^}]+/u)?.[0];
    const light = css.match(/:root\.figma-style-theme-light[^}]+/u)?.[0];
    expect(institutional).toContain("--figma-style-theme-paint-surface-background: #0000ff;");
    expect(institutional).toContain(
      "--figma-style-theme-effect-shadow-box-shadow: 0rem 0.0625rem 0.3125rem 0rem #0000ff;",
    );
    expect(institutional).toContain("--figma-style-theme-text-copy-font-size: 0.9375rem;");
    expect(light).toContain("--figma-style-theme-paint-surface-background: #ff0000;");
    expect(css).not.toContain("Excluded source page");
    expect(css).not.toContain("excluded-layer");
    expect(css).not.toContain("Private source text");
  } finally {
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
    Figmatic.clear();
  }
});
