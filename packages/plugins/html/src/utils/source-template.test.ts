import { templateAttributeKey, templateLiteral } from "./source-template";

function evaluate(source: string, bindings: Record<string, unknown> = {}): string {
  return new Function(...Object.keys(bindings), `return ${source};`)(...Object.values(bindings));
}

test("keeps literal interpolation, backslashes, and backticks while restoring exact CSS text", () => {
  const css = '.example::after { content: "${unexpected()} ` \\\\"; }\r\n.example { width: 10px; }\n';
  const source = templateLiteral(css);

  expect(source).toContain("\\${unexpected()}");
  expect(source).toContain("\\`");
  expect(source).toContain("\\r\n");
  expect(evaluate(source)).toBe(css);
});

test("preserves Unicode separators, null characters, surrogate code units, and HTML whitespace", () => {
  const markup = "<span>  First\rline\u2028next\u2029paragraph\0" + "7\uD800x\uDFFF 🧩</span>\t\n\uDC00";
  const source = templateLiteral(markup);

  expect(source).toContain("\\u2028");
  expect(source).toContain("\\u2029");
  expect(source).toContain("\\u00007");
  expect(source).toContain("\\ud800x\\udfff 🧩");
  expect(source).toContain("\\udc00");
  expect(evaluate(source)).toBe(markup);
  expect(evaluate(templateLiteral(""))).toBe("");
});

test("interpolates only complete known element names and retains matching strings in raw markup", () => {
  class ChildElement {
    static toString(): string {
      return "figmatic-child";
    }
  }
  const markup = [
    "<!-- <figmatic-child> -->",
    '<style>.literal { content: "<figmatic-child>"; }</style>',
    "<textarea><figmatic-child></textarea>",
    '<div title="<figmatic-child>"> &lt;figmatic-child&gt; ${literalText} </div>',
    '<figmatic-child title="a > b"><figmatic-child-extra /></figmatic-child>',
  ].join("\n");
  const aliases = new Map([["figmatic-child", "ChildElement"]]);
  const source = templateLiteral(markup, aliases);

  expect(source).toContain('<${ChildElement} title="a > b"><figmatic-child-extra /></${ChildElement}>');
  expect(source.match(/\$\{ChildElement\}/g)).toHaveLength(2);
  expect(evaluate(source, { ChildElement })).toBe(markup);
});

test("leaves unrecognized or unsafe aliases literal", () => {
  const markup = "<figmatic-child>text</figmatic-child><other-child></other-child>";
  const aliases = new Map([["figmatic-child", "invokeUnexpectedCode()"]]);

  expect(templateLiteral(markup, aliases)).toBe(`\`${markup}\``);
  expect(evaluate(templateLiteral(markup, aliases))).toBe(markup);
});

test("interpolates known variant attribute values only on their declared element", () => {
  const markup = [
    "<div title='data-figma-variant-tone=\"Loud\"'></div>",
    '<div data-figma-variant-tone="Loud"></div>',
    "<figmatic-child",
    '  data-figma-variant-tone="Loud,Soft"',
    '  data-figma-variant-tone-other="Loud"',
    "></figmatic-child>",
  ].join("\n");
  const aliases = new Map([
    [templateAttributeKey("figmatic-child", "data-figma-variant-tone", "Loud,Soft"), ["Tone.Loud", "Tone.Soft"]],
  ]);
  const source = templateLiteral(markup, undefined, aliases);
  expect(source).toContain('data-figma-variant-tone="${Tone.Loud},${Tone.Soft}"');
  expect(source.match(/\$\{Tone\./g)).toHaveLength(2);
  expect(evaluate(source, { Tone: { Loud: "Loud", Soft: "Soft" } })).toBe(markup);
});
