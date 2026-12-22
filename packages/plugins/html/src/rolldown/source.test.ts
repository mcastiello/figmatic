import type { ComponentAliases } from "../types/rolldown";
import { collectAttributes, componentEdits, createAliases } from "./source";

const aliases: ComponentAliases = {
  attributes: new Map([["data-figma-instance", "data-f0"]]),
  customProperties: new Map([["--figma-ink", "--f0"]]),
  enumValues: new Map([["Signal & Marker", "e0"]]),
};

/**
 * Applies the production transform to an annotated template literal with a minimal ESTree fixture.
 * @param {"HTML" | "CSS"} language The generated template's language.
 * @param {string} raw Raw template text, with JavaScript escapes and interpolations.
 * @param {readonly string[]} quasis The corresponding cooked literal chunks.
 * @param {readonly string[]} expressions Original JavaScript interpolation expressions.
 * @param {string} [suffix] Source following the literal, including older cleanup calls when present.
 * @returns {string} Transformed JavaScript source.
 */
function rewriteTemplate(
  language: "HTML" | "CSS",
  raw: string,
  quasis: readonly string[],
  expressions: readonly string[],
  suffix = ";",
): string {
  const prefix = "const output = /* language=" + language + " */ ";
  const template = prefix + "`" + raw + "`";
  const source = template + suffix;
  let offset = prefix.length;
  const nodes = expressions.map((expression) => {
    const start = source.indexOf("$" + "{" + expression + "}", offset) + 2;
    const end = start + expression.length;
    expect(start).toBeGreaterThan(offset);
    offset = end;
    return { type: "Identifier", start, end };
  });
  const result = componentEdits(
    source,
    {
      type: "TemplateLiteral",
      start: prefix.length,
      end: template.length,
      quasis: quasis.map((cooked) => ({ value: { cooked } })),
      expressions: nodes,
    },
    aliases,
  );
  expect(result).toHaveLength(1);
  const [{ start, end, code }] = result;
  return source.slice(0, start) + code + source.slice(end);
}

test("preserves escaped JavaScript literals and interpolations when compacting an HTML template", () => {
  const raw = [
    "<${Badge}",
    '  data-figma-instance="Signal &amp; Marker"',
    '  style="color: var(--figma-ink)"',
    '  title="C:\\\\icons \\`quoted\\` \\${literal} figmatic-expression-0-end">${label}</${Badge}>',
  ].join("\n");
  const source = rewriteTemplate(
    "HTML",
    raw,
    [
      "<",
      [
        "",
        '  data-figma-instance="Signal &amp; Marker"',
        '  style="color: var(--figma-ink)"',
        '  title="C:\\icons `quoted` ${literal} figmatic-expression-0-end">',
      ].join("\n"),
      "</",
      ">",
    ],
    ["Badge", "label", "Badge"],
  );
  expect(source).not.toContain(".trim()");
  const render = new Function("Badge", "label", source + "return output;");
  expect(render("demo-badge", "Localized value")).toBe(
    '<demo-badge data-f0="e0" style="color:var(--f0)" ' +
      'title="C:\\icons `quoted` ${literal} figmatic-expression-0-end">Localized value</demo-badge>',
  );
});

test("preserves CSS expressions and quoted strings while rewriting scoped identifiers", () => {
  const raw = [
    "@scope (${tag}) {",
    '  [data-figma-instance] { content: "\\${literal}"; color: var(--figma-ink); }',
    "}",
  ].join("\n");
  const source = rewriteTemplate(
    "CSS",
    raw,
    ["@scope (", ') {\n  [data-figma-instance] { content: "${literal}"; color: var(--figma-ink); }\n}'],
    ["tag"],
  );
  expect(source).not.toContain(".trim()");
  const render = new Function("tag", source + "return output;");
  expect(render("demo-badge")).toBe('@scope (demo-badge){[data-f0]{content:"${literal}";color:var(--f0);}}');
});

test("compacts formatting whitespace from plain literals and older formatted cleanup chains", () => {
  const html = "\n<div>\n  <span>One</span> <span>two</span>\n</div>\n";
  const plain = rewriteTemplate("HTML", html, [html], []);
  const legacy = rewriteTemplate("HTML", html, [html], [], '\n  .trim()\n  .replace(/>\\n *(?=<)/g, ">");');

  expect(plain).toBe(legacy);
  expect(new Function(plain + "return output;")()).toBe("<div><span>One</span> <span>two</span></div>");
});

test.each([
  ["[data-figma-instance]", "[data-f0]"],
  ["--figma-ink", "--f0"],
])("rewrites an unmarked backtick literal provided by a bundled runtime", (value, compact) => {
  const source = "`" + value + "`";
  const result = componentEdits(
    source,
    {
      type: "TemplateLiteral",
      start: 0,
      end: source.length,
      quasis: [{ value: { cooked: value } }],
      expressions: [],
    },
    aliases,
  );
  expect(result).toEqual([{ start: 0, end: source.length, code: JSON.stringify(compact) }]);
});

test("keeps theme selectors public and reserves existing attribute names", () => {
  const attributes = collectAttributes([
    '[data-figma-theme="dark"] [data-figma-style-theme] [data-figma-modes] [data-f0]',
    '<span data-label-text="" data-figma-instance="Signal"></span>',
  ]);

  expect(createAliases(attributes, "data-f")).toEqual(
    new Map([
      ["data-f0", "data-f1"],
      ["data-figma-instance", "data-f2"],
      ["data-label-text", "data-f3"],
    ]),
  );
});

test("removes multiline tag indentation and keeps authored whitespace inside text", () => {
  const html = [
    "",
    "<div",
    '  title="one    two"',
    ">",
    "",
    "\t<span>One</span> <span>two</span>",
    "  <svg>",
    "    <desc>Line one",
    "    Line two</desc>",
    "    <path",
    '      d="M0 0"',
    "    />",
    "  </svg>",
    "  <pre>\n   <span>Indented</span>\n  </pre>",
    "</div>",
    "",
  ].join("\n");
  const source = rewriteTemplate("HTML", html, [html], []);
  const render = new Function(source + "return output;");
  expect(render()).toBe(
    '<div title="one    two"><span>One</span> <span>two</span><svg><desc>Line one\n    Line two</desc>' +
      '<path d="M0 0"/></svg><pre>\n   <span>Indented</span>\n  </pre></div>',
  );
});
