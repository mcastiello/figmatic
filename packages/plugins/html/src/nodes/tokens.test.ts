import {
  PropertyTypes,
  TokensCollection,
  VariableType,
  type Variable,
  type VariableCollection,
} from "@mcastiello/figmatic";
import {
  fontStyleTokenReference,
  generateTokens,
  tokenModes,
  tokenReference,
  visibilityTokenReference,
} from "./tokens";

const collection: VariableCollection = {
  id: "theme",
  key: "theme",
  name: "Theme",
  variableIds: ["accent", "semantic", "spacing", "toggle", "message", "blend", "missing"],
  modes: [
    { modeId: "light", name: "Light" },
    { modeId: "dark", name: "Dark" },
  ],
  defaultModeId: "light",
};

function token(id: string, name: string, resolvedType: VariableType, valuesByMode: Variable["valuesByMode"]): Variable {
  return {
    id,
    name,
    key: `key-${id}`,
    description: "",
    scopes: [],
    variableCollectionId: collection.id,
    resolvedType,
    valuesByMode,
  };
}

function store(...tokens: Variable[]) {
  for (const variable of tokens) TokensCollection.set(variable.id, variable);
}

afterEach(() => {
  TokensCollection.clear();
  jest.restoreAllMocks();
});

test("exports default and explicit modes with aliases, colors, unitless numbers, and booleans", () => {
  jest.spyOn(TokensCollection, "getCollection").mockReturnValue(collection);
  const accent = { type: PropertyTypes.VariableAlias, id: "accent" } as const;
  const variables = [
    token("toggle", "Display Enabled", VariableType.Boolean, { dark: true, light: false }),
    token("semantic", "Color/Semantic", VariableType.Color, { light: accent, dark: accent }),
    token("spacing", "Spacing/Small", VariableType.Float, { dark: 8, light: 0 }),
    token("accent", "Color/Accent", VariableType.Color, {
      dark: { r: 0, g: 0.4, b: 1, a: 0.5 },
      light: { r: 1, g: 0, b: 0, a: 1 },
    }),
    token("blend", "Color/Blend", VariableType.Color, { light: { color: accent, opacity: 60 } }),
    token("missing", "Color/Unavailable", VariableType.Color, {
      light: { type: PropertyTypes.VariableAlias, id: "unloaded" },
    }),
  ];
  store(...variables);

  const css = generateTokens();
  const [defaults, dark, light] = css.trim().split("\n\n");
  expect(defaults).toContain(":root {");
  expect(defaults).toContain("--figma-color-accent-accent: #ff0000;");
  expect(defaults).toContain("--figma-color-semantic-semantic: var(--figma-color-accent-accent);");
  expect(defaults).toContain(
    "--figma-color-blend-blend: rgb(from var(--figma-color-accent-accent) r g b / calc(60 * 1%));",
  );
  expect(defaults).toContain("--figma-spacing-small-spacing: 0;");
  expect(defaults).toContain("--figma-display-enabled-toggle: false;");
  expect(defaults).toContain("--figma-color-unavailable-missing: initial;");
  expect(dark).toContain('[data-figma-modes~="theme-dark"]');
  expect(dark).toContain("--figma-color-accent-accent: rgba(0, 102, 255, 0.5);");
  expect(dark).toContain("--figma-spacing-small-spacing: 8;");
  expect(light).toContain('[data-figma-modes~="theme-light"]');
  expect(light).toContain("--figma-color-accent-accent: #ff0000;");

  TokensCollection.clear();
  store(...variables.reverse());
  expect(generateTokens()).toBe(css);
});

test("keeps CSS-safe names distinct and escapes arbitrary string values", () => {
  store(
    token("id:one", "Café / Label", VariableType.String, { mode: 'Line\n"quote"; }' }),
    token("id_one", "Cafe-Label", VariableType.String, { mode: "" }),
  );
  const css = generateTokens();

  expect(css).toContain('--figma-cafe-label-id_3a_one: "Line\\a \\"quote\\"; }";');
  expect(css).toContain('--figma-cafe-label-id_5f_one: "";');
  expect(tokenReference("id:one", '"fallback"')).toBe('var(--figma-cafe-label-id_3a_one, "fallback")');
  expect(tokenReference("key-id_one")).toBe("var(--figma-cafe-label-id_5f_one)");
  expect(tokenReference("unloaded", "0")).toBeUndefined();
  expect(tokenReference(undefined)).toBeUndefined();
});

test("encodes mode attributes deterministically and exports an empty stylesheet without tokens", () => {
  expect(tokenModes({ theme: "dark", "density mode": "3:1" })).toBe("density_20_mode-3_3a_1 theme-dark");
  expect(tokenModes(undefined)).toBeUndefined();
  expect(generateTokens()).toBe("");
});

test("projects Figma font face strings into CSS font-style values while preserving aliases and modes", () => {
  jest.spyOn(TokensCollection, "getCollection").mockReturnValue(collection);
  const face = { type: PropertyTypes.VariableAlias, id: "face" } as const;
  store(
    token("face", "Typeface", VariableType.String, { light: "Semi Bold Italic", dark: "Condensed OBLIQUE" }),
    token("body", "Body", VariableType.String, { light: face, dark: "Regular" }),
    token("weight", "Weight", VariableType.Float, { light: 400 }),
  );
  const [defaults, dark, light] = generateTokens().trim().split("\n\n");

  expect(defaults).toContain('--figma-typeface-face: "Semi Bold Italic";');
  expect(defaults).toContain("--figma-typeface-face-font-style: italic;");
  expect(defaults).toContain("--figma-body-body: var(--figma-typeface-face);");
  expect(defaults).toContain("--figma-body-body-font-style: var(--figma-typeface-face-font-style);");
  expect(dark).toContain("--figma-typeface-face-font-style: oblique;");
  expect(dark).toContain("--figma-body-body-font-style: normal;");
  expect(light).toContain("--figma-body-body-font-style: var(--figma-typeface-face-font-style);");
  expect(fontStyleTokenReference("body", "normal")).toBe("var(--figma-body-body-font-style, normal)");
  expect(fontStyleTokenReference("weight", "normal")).toBeUndefined();
  expect(fontStyleTokenReference("unloaded", "normal")).toBeUndefined();
});

test("projects visibility booleans and aliases into CSS display values", () => {
  jest.spyOn(TokensCollection, "getCollection").mockReturnValue(collection);
  const visibility = { type: PropertyTypes.VariableAlias, id: "visible" } as const;
  store(
    token("visible", "Visible", VariableType.Boolean, { light: true, dark: false }),
    token("icon", "Icon", VariableType.Boolean, { light: visibility, dark: visibility }),
    token("spacing", "Spacing", VariableType.Float, { light: 4 }),
  );
  const [defaults, dark] = generateTokens().trim().split("\n\n");

  expect(defaults).toContain("--figma-visible-visible: true;");
  expect(defaults).toContain("--figma-visible-visible-display: initial;");
  expect(dark).toContain("--figma-visible-visible-display: none;");
  expect(defaults).toContain("--figma-icon-icon-display: var(--figma-visible-visible-display);");
  expect(dark).toContain("--figma-icon-icon-display: var(--figma-visible-visible-display);");
  expect(visibilityTokenReference("icon", "flex")).toBe("var(--figma-icon-icon-display, flex)");
  expect(visibilityTokenReference("spacing", "flex")).toBeUndefined();
  expect(visibilityTokenReference("unloaded", "flex")).toBeUndefined();
});
