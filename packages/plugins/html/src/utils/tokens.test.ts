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
  getTokenThemes,
  instanceModeRules,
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

function cssBlock(css: string, prefix: string): string {
  return css.split("\n\n").find((block) => block.startsWith(prefix)) ?? "";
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
  const defaults = cssBlock(css, ":root {");
  const dark = cssBlock(css, ":root.theme-dark");
  const light = cssBlock(css, ":root.theme-light");
  expect(defaults).toContain(":root {");
  expect(defaults).toContain("--figma-theme-color-accent: rgba(255, 0, 0, 1);");
  expect(defaults).toContain("--figma-theme-color-semantic: var(--figma-theme-color-accent);");
  expect(defaults).toContain(
    "--figma-theme-color-blend: rgb(from var(--figma-theme-color-accent) r g b / calc(60 * 1%));",
  );
  expect(defaults).toContain("--figma-theme-spacing-small: 0;");
  expect(defaults).toContain("--figma-theme-display-enabled: false;");
  expect(defaults).toContain("--figma-theme-color-unavailable: initial;");
  expect(cssBlock(css, '[data-figma-modes~="theme-dark"]')).toContain("--figma-theme-color-accent:");
  expect(dark).toContain("--figma-theme-color-accent: rgba(0, 102, 255, 0.5);");
  expect(dark).toContain("--figma-theme-spacing-small: 8;");
  expect(cssBlock(css, '[data-figma-modes~="theme-light"]')).toContain("--figma-theme-color-accent:");
  expect(light).toContain("--figma-theme-color-accent: rgba(255, 0, 0, 1);");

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
  const css = generateTokens();
  const defaults = cssBlock(css, ":root {");
  const dark = cssBlock(css, ":root.theme-dark");
  const light = cssBlock(css, ":root.theme-light");

  expect(defaults).toContain('--figma-theme-typeface: "Semi Bold Italic";');
  expect(defaults).toContain("--figma-theme-typeface-font-style: italic;");
  expect(defaults).toContain("--figma-theme-body: var(--figma-theme-typeface);");
  expect(defaults).toContain("--figma-theme-body-font-style: var(--figma-theme-typeface-font-style);");
  expect(dark).toContain("--figma-theme-typeface-font-style: oblique;");
  expect(dark).toContain("--figma-theme-body-font-style: normal;");
  expect(light).toContain("--figma-theme-body-font-style: var(--figma-theme-typeface-font-style);");
  expect(fontStyleTokenReference("body", "normal")).toBe("var(--figma-theme-body-font-style, normal)");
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
  const css = generateTokens();
  const defaults = cssBlock(css, ":root {");
  const dark = cssBlock(css, ":root.theme-dark");

  expect(defaults).toContain("--figma-theme-visible: true;");
  expect(defaults).toContain("--figma-theme-visible-display: initial;");
  expect(dark).toContain("--figma-theme-visible-display: none;");
  expect(defaults).toContain("--figma-theme-icon-display: var(--figma-theme-visible-display);");
  expect(dark).toContain("--figma-theme-icon-display: var(--figma-theme-visible-display);");
  expect(visibilityTokenReference("icon", "flex")).toBe("var(--figma-theme-icon-display, flex)");
  expect(visibilityTokenReference("spacing", "flex")).toBeUndefined();
  expect(visibilityTokenReference("unloaded", "flex")).toBeUndefined();
});

test("groups user-named modes, rebinds inherited aliases, and leaves other collection modes available", () => {
  const palette: VariableCollection = {
    ...collection,
    id: "palette",
    name: "Palette",
    modes: [
      { modeId: "bright", name: "Sunny" },
      { modeId: "dark", name: "Midnight" },
    ],
    defaultModeId: "bright",
  };
  const shared: VariableCollection = {
    ...collection,
    id: "shared",
    name: "Shared",
    modes: [{ modeId: "base", name: "Mode 1" }],
    defaultModeId: "base",
  };
  const density: VariableCollection = {
    ...collection,
    id: "density",
    name: "Density",
    modes: [
      { modeId: "wide", name: "Roomy" },
      { modeId: "tight", name: "Compact" },
    ],
    defaultModeId: "wide",
  };
  const collections = new Map([palette, shared, density].map((item) => [item.id, item]));
  jest.spyOn(TokensCollection, "getCollection").mockImplementation((id) => collections.get(id));
  const alias = (id: string) => ({ type: PropertyTypes.VariableAlias, id }) as const;
  store(
    {
      ...token("surface", "Surface", VariableType.Color, {
        bright: { r: 1, g: 1, b: 1, a: 1 },
        dark: { r: 0, g: 0, b: 0, a: 1 },
      }),
      variableCollectionId: palette.id,
    },
    {
      ...token("wrapping", "Wrapper/Surface", VariableType.Color, { base: alias("surface") }),
      variableCollectionId: shared.id,
    },
    {
      ...token("overlay", "Overlay", VariableType.Color, { base: { color: alias("wrapping"), opacity: 60 } }),
      variableCollectionId: shared.id,
    },
    {
      ...token("gap", "Gap", VariableType.Float, { wide: 16, tight: 8 }),
      variableCollectionId: density.id,
    },
  );

  expect(getTokenThemes()).toEqual([
    { id: "compact", label: "compact", classes: ["theme-compact"] },
    { id: "midnight", label: "midnight", classes: ["theme-midnight"] },
    { id: "roomy", label: "roomy", classes: ["theme-roomy"] },
    { id: "sunny", label: "sunny", classes: ["theme-sunny"] },
  ]);
  const css = generateTokens();
  const midnight = cssBlock(css, ":root.theme-midnight");
  expect(midnight).toContain("--figma-palette-surface: rgba(0, 0, 0, 1);");
  expect(midnight).toContain("--figma-shared-wrapper-surface: var(--figma-palette-surface);");
  expect(midnight).toContain(
    "--figma-shared-overlay: rgb(from var(--figma-shared-wrapper-surface) r g b / calc(60 * 1%));",
  );
  expect(midnight).not.toContain("--figma-density-gap");
  const explicitDensity = cssBlock(css, '[data-figma-modes~="density-tight"]');
  expect(explicitDensity).toContain('[data-figma-theme="compact"]');
  expect(explicitDensity).not.toContain('[data-figma-theme="midnight"]');
  expect(explicitDensity).toContain("--figma-density-gap: 8;");
});

test("shares authored modes between local and subscribed collection IDs with the same Figma key", () => {
  const local = { ...collection, id: "local", key: "shared-published-key", remote: false };
  const subscribed = { ...local, id: "subscribed", remote: true };
  const unrelated = { ...local, id: "unrelated", key: "other-published-key" };
  const collections = [local, subscribed, unrelated];
  jest.spyOn(TokensCollection, "getCollections").mockReturnValue(collections);
  jest.spyOn(TokensCollection, "getCollection").mockImplementation((id) => collections.find((item) => item.id === id));
  store({
    ...token("separator", "Separator", VariableType.Color, {
      light: { r: 0.86, g: 0.86, b: 0.86, a: 1 },
      dark: { r: 0.145, g: 0.161, b: 0.176, a: 1 },
    }),
    variableCollectionId: subscribed.id,
  });

  const css = generateTokens();
  const dark = cssBlock(css, '[data-figma-modes~="subscribed-dark"]');
  expect(dark).toContain("--figma-theme-separator: rgba(37, 41, 45, 1);");
  expect(dark).toContain('[data-figma-modes~="local-dark"]:not(:where(');
  expect(dark).toContain('[data-figma-modes~="subscribed-light"], [data-figma-modes~="subscribed-dark"]');
  expect(dark).not.toContain('data-figma-modes~="unrelated-dark"');
  expect(dark).toContain('data-figma-theme="dark"');
});

test("projects instance mode changes across equivalent collections, with token aliases and theme guards", () => {
  const local = { ...collection, id: "local", key: "shared-key", name: "Component tokens" };
  const subscribed = { ...local, id: "subscribed", remote: true };
  const other = { ...local, id: "other", key: "unrelated-key" };
  const core = { ...collection, id: "core", name: "Core", modes: [{ modeId: "light", name: "Base" }] };
  const partial = { ...local, id: "partial", modes: local.modes.filter(({ modeId }) => modeId === "light") };
  const collections = [local, subscribed, other, core, partial];
  jest.spyOn(TokensCollection, "getCollections").mockReturnValue(collections);
  jest.spyOn(TokensCollection, "getCollection").mockImplementation((id) => collections.find((item) => item.id === id));
  const alias = (id: string) => ({ type: PropertyTypes.VariableAlias, id }) as const;
  const inCollection = (collection: VariableCollection, variable: Variable) => ({
    ...variable,
    variableCollectionId: collection.id,
  });
  store(
    inCollection(local, token("gap", "Gap", VariableType.Float, { light: 4, dark: 8 })),
    inCollection(local, token("light-only", "Light only", VariableType.Float, { light: 12 })),
    inCollection(
      subscribed,
      token("caption", "Caption", VariableType.String, { light: "Regular", dark: alias("face") }),
    ),
    inCollection(subscribed, token("visible", "Visible", VariableType.Boolean, { light: true, dark: false })),
    inCollection(
      subscribed,
      token("raster", "Raster-like string", VariableType.String, {
        light: "Original",
        dark: "data:image/png;base64,placeholder",
      }),
    ),
    inCollection(other, token("unrelated", "Unrelated spacing", VariableType.Float, { light: 11, dark: 22 })),
    inCollection(core, token("face", "Typeface", VariableType.String, { light: "Semi Bold Italic" })),
    inCollection(core, token("wrap", "Inherited spacer", VariableType.Float, { light: alias("gap") })),
    inCollection(core, token("outer", "Chained spacer", VariableType.Float, { light: alias("wrap") })),
  );
  expect(instanceModeRules({ local: "dark" }, { subscribed: "dark" })).toEqual([]);
  expect(instanceModeRules(undefined, { partial: "dark" })).toEqual([]);

  const rules = instanceModeRules({ local: "light" }, { local: "dark" }, "local");
  const guarded = rules.find(({ guard }) => guard.length);
  expect(guarded?.guard).toBe(
    ':not(:where([data-figma-theme="light"], [data-figma-theme="light"] *, [data-figma-theme="dark"], [data-figma-theme="dark"] *))',
  );
  expect(guarded?.declarations).toEqual([
    "--figma-component-tokens-caption: var(--figma-core-typeface);",
    "--figma-component-tokens-caption-font-style: var(--figma-core-typeface-font-style);",
    "--figma-component-tokens-gap: 8;",
    "--figma-component-tokens-light-only: inherit;",
    "--figma-component-tokens-raster-like-string: inherit;",
    "--figma-component-tokens-raster-like-string-font-style: inherit;",
    "--figma-component-tokens-visible: false;",
    "--figma-component-tokens-visible-display: none;",
  ]);
  expect(rules.find(({ guard }) => !guard)?.declarations).toEqual([
    "--figma-core-chained-spacer: var(--figma-core-inherited-spacer);",
    "--figma-core-inherited-spacer: var(--figma-component-tokens-gap);",
  ]);
  expect(instanceModeRules(undefined, { local: "dark", subscribed: "light" })).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        declarations: expect.arrayContaining([
          '--figma-component-tokens-caption: "Regular";',
          "--figma-component-tokens-gap: 8;",
        ]),
      }),
    ]),
  );

  const removed = instanceModeRules({ local: "dark" }, undefined).flatMap(({ declarations }) => declarations);
  expect(removed).toEqual(
    expect.arrayContaining([
      "--figma-component-tokens-caption: inherit;",
      "--figma-component-tokens-caption-font-style: inherit;",
      "--figma-component-tokens-gap: inherit;",
      "--figma-component-tokens-visible: inherit;",
      "--figma-component-tokens-visible-display: inherit;",
    ]),
  );
  expect(removed).not.toContain("--figma-component-tokens-light-only: inherit;");
});

test("rebinds an unchanged collection alias when its mode is explicit on the overridden layer", () => {
  const source = { ...collection, id: "source", key: "source", name: "Source" };
  const routing = { ...collection, id: "routing", key: "routing", name: "Routing" };
  jest
    .spyOn(TokensCollection, "getCollection")
    .mockImplementation((id) => [source, routing].find((item) => item.id === id));
  const destination = { type: PropertyTypes.VariableAlias, id: "spacing" } as const;
  store(
    { ...token("spacing", "Spacing", VariableType.Float, { light: 4, dark: 8 }), variableCollectionId: source.id },
    {
      ...token("alias", "Alias", VariableType.Float, { light: 0, dark: destination }),
      variableCollectionId: routing.id,
    },
  );

  const uncertain = instanceModeRules({ source: "light" }, { source: "dark" });
  expect(uncertain.flatMap(({ declarations }) => declarations)).toEqual(["--figma-source-spacing: 8;"]);
  const explicit = instanceModeRules({ source: "light", routing: "dark" }, { source: "dark", routing: "dark" });
  expect(explicit.flatMap(({ declarations }) => declarations)).toEqual([
    "--figma-routing-alias: var(--figma-source-spacing);",
    "--figma-source-spacing: 8;",
  ]);
});
