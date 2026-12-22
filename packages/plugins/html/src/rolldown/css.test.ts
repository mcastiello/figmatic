import {
  collectCssProperties,
  collectTokenDependencies,
  compactCss,
  createCssPropertyMap,
  expandTokenDependencies,
  rewriteCssValue,
} from "./css";

test("assigns deterministic property names without using existing custom properties", () => {
  const tokenSheet = ":root { --figma-z: red; --f0: blue; --local-padding: 2rem; }";
  const component = ".component { --figmatic-active-variant: 1; color: var(--figma-a); }";

  const names = createCssPropertyMap([tokenSheet, component]);

  expect(names).toEqual(
    new Map([
      ["--figma-a", "--f1"],
      ["--figma-z", "--f2"],
      ["--figmatic-active-variant", "--f3"],
      ["--local-padding", "--f4"],
    ]),
  );
  expect(createCssPropertyMap([component, tokenSheet])).toEqual(names);
  expect(names.has("--f0")).toBe(false);
  expect(createCssPropertyMap(['"--figmatic-instance-" + axis'])).toHaveProperty("size", 0);
});

test("compacts themes and rewrites declarations, nested variables, and attribute selectors", () => {
  const input = [
    "  @layer figma, components; ",
    "  @scope (${$tag}) to (:scope [data-figma-instance] > *) {",
    '    .box :is([data-figma-theme~="dark"], [data-figma-modes]) {',
    "      --figma-accent: color-mix(in srgb, red 20%, transparent);",
    "      --figma-gap: calc(1rem + var(--figma-base-gap, 2rem));",
    "      --figmatic-active-variant: initial;",
    "      gap: var(--figma-gap);",
    "    }",
    "  }",
  ].join("\n");
  const names = createCssPropertyMap([input]);
  const attributes = new Map([
    ["data-figma-instance", "data-fi"],
    ["data-figma-modes", "data-fm"],
  ]);

  expect(compactCss(input, names, attributes)).toBe(
    "@layer figma,components;@scope (${$tag}) to (:scope [data-fi] > *){" +
      '.box :is([data-figma-theme~="dark"],[data-fm]){' +
      "--f0:color-mix(in srgb,red 20%,transparent);--f2:calc(1rem + var(--f1,2rem));--f3:initial;gap:var(--f2);}}",
  );
});

test("keeps literal text, SVG URLs, and complete unmatched names intact", () => {
  const input = [
    '.caption [data-figma-mode="  var(--figma-a)  "] {',
    '  content: "var(--figma-a)  [data-figma-mode]";',
    '  background-image: url("data:image/svg+xml,<svg># --figma-a</svg>");',
    "  color: VAR(/* reference */ --figma-a, var(--figma-aa));",
    "  --empty: ;",
    "}",
  ].join("\n");
  const aliases = new Map([["--figma-a", "--f0"]]);
  const attributes = new Map([["data-figma-mode", "data-fm"]]);

  expect(compactCss(input, aliases, attributes)).toBe(
    '.caption [data-fm="  var(--figma-a)  "]{' +
      'content:"var(--figma-a)  [data-figma-mode]";' +
      'background-image:url("data:image/svg+xml,<svg># --figma-a</svg>");' +
      "color:VAR(/* reference */ --f0,var(--figma-aa));--empty: ;}",
  );
  expect(rewriteCssValue("var( --figma-a, var(--figma-aa, #fff))", aliases)).toBe("var( --f0, var(--figma-aa, #fff))");
  expect(rewriteCssValue('"var(--figma-a)"', aliases)).toBe('"var(--figma-a)"');
  expect(rewriteCssValue("--figma-a", aliases)).toBe("--f0");
});

test("preserves escape terminators and avoids reusing escaped property names", () => {
  const input = ":root { --f\\30 : blue; --figma-color: red; } .a\\20  .b { color: var(--figma-\\63 olor); }";
  const names = createCssPropertyMap([input]);

  expect(names).toEqual(new Map([["--figma-color", "--f1"]]));
  expect(compactCss(input, names)).toBe(":root{--f\\30 :blue;--f1:red;}.a\\20  .b{color:var(--f1);}");
});

test("collects property identifiers across optimized HTML, stylesheet, and runtime binding syntax", () => {
  const source = ['<div style="width:var(--f0)"></div>', ":scope{--f1:var(--figma-\\63 olor)}", '"--active"'].join(
    "\n",
  );

  expect(collectCssProperties(source)).toEqual(new Set(["--f0", "--f1", "--figma-color", "--active"]));
});

test("expands token dependencies across themes, including nested fallbacks and cycles", () => {
  const css = [
    ":root { --base: var(--white, var(--fallback)); --unrelated: var(--other); }",
    '[data-figma-theme="dark"] { --base: var(--contrast); --contrast: var(--base); }',
    '@layer themes { [data-figma-modes~="summer"] { --base: var(--blue, var(--local-fallback)); } }',
    ':root { --fallback: var(--literal); --literal: "var(--fake)"; }',
    "/* --base: var(--ignored); */",
  ].join("\n");
  const graph = collectTokenDependencies(css);

  expect(graph.get("--base")).toEqual(new Set(["--white", "--fallback", "--contrast", "--blue", "--local-fallback"]));
  expect(expandTokenDependencies(["--base"], graph)).toEqual(
    new Set(["--base", "--white", "--fallback", "--contrast", "--blue", "--local-fallback", "--literal"]),
  );
  expect(expandTokenDependencies(["--unknown"], graph)).toEqual(new Set(["--unknown"]));
  expect(graph.get("--literal")).toEqual(new Set());
});

test("reads complete token values with nested punctuation and escaped property names", () => {
  const css = [
    ":root {",
    "  --figma-\\61 ccent: { color: var(--ink); };",
    '  --live: var(--figma-accent, url("data:text/plain,var(--fake);"));',
    "}",
  ].join("\n");

  expect(collectTokenDependencies(css)).toEqual(
    new Map([
      ["--figma-accent", new Set(["--ink"])],
      ["--live", new Set(["--figma-accent"])],
    ]),
  );
});
