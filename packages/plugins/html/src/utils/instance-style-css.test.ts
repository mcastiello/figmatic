import type { InstanceStyleRule, TemplateElement } from "../types";
import { instanceStyleCss } from "./instance-style-css";

test("returns the original styles when the template has no override targets", () => {
  const base = ".base { color: red; }";

  expect(instanceStyleCss("sample-card", base, [undefined], new Map())).toBe(base);
});

test("scopes and groups referenced instance overrides in cascade order", () => {
  const placed: TemplateElement = {
    key: "slot",
    tag: "sample-icon",
    attributes: { "data-figma-instance": "Icon", "data-figma-style-id": "slot" },
    styles: {},
    content: "",
    children: [],
  };
  const styles = new Map<string, InstanceStyleRule[]>([
    [
      "slot",
      [
        { path: ["slot", "frame"], declarations: ["color: red;"] },
        { path: ["slot", 'frame"2'], declarations: ["color: red;"] },
        { path: ["slot", "frame"], svgSource: "diagram", part: "outline", declarations: ["stroke: navy;"] },
        {
          path: ["slot", "frame"],
          modeGuard: '[data-figma-modes~="palette-dark"]',
          declarations: ["color: white;"],
        },
      ],
    ],
    ["unused", [{ path: ["unused", "frame"], declarations: ["color: blue;"] }]],
  ]);

  const css = instanceStyleCss("sample-card", ".base { color: black; }", [placed, placed], styles);

  expect(css).toContain("@layer figmatic-components, figmatic-instance-overrides;");
  expect(css).toContain("@layer figmatic-components {\n  .base { color: black; }\n}");
  expect(css).toContain("@layer figmatic-instance-overrides {\n  @scope (sample-card) to (:scope sample-card)");
  expect(css).toContain('[data-figma-style-id="frame"],\n    :scope');
  expect(css).toContain('[data-figma-style-id="frame\\22 2"]');
  expect(css).toContain('[data-figma-style-svg-id="diagram"] > svg > [data-figma-style-part="outline"]');
  expect(css.match(/color: red;/g)).toHaveLength(1);
  expect(css).toContain(
    '\n}\n@scope (sample-card) to (:scope sample-card) {\n  :scope [data-figma-style-id="slot"] [data-figma-style-id="frame"][data-figma-modes~="palette-dark"]',
  );
  expect(css).not.toContain("color: blue;");
});

test("scopes shared placement overrides to each authored variant and its visual selector", () => {
  const placement = (source: string): TemplateElement => ({
    key: "Text Input",
    tag: "sample-input",
    attributes: { "data-figma-instance": "Text Input", "data-figma-style-id": source },
    styles: {},
    content: "",
    children: [],
  });
  const styles = new Map<string, InstanceStyleRule[]>([
    ["first", [{ path: ["first", "value"], declarations: ["color: red;"] }]],
    ["second", [{ path: ["second", "value"], declarations: ["color: blue;"] }]],
  ]);
  const css = instanceStyleCss(
    "sample-stepper",
    "",
    [placement("first"), placement("second")],
    styles,
    [[{ id: "i0", nodeId: "first", name: "Text Input" }], [{ id: "i0", nodeId: "second", name: "Text Input" }]],
    [[".fv0:not(:hover)"], [".fv0:hover", '[data-figma-visual="1"]']],
  );
  expect(css).toContain(':scope.fv0:not(:hover) [data-figma-style-id="first"] [data-figma-style-id="value"]');
  expect(css).toContain(
    ':scope:is(.fv0:hover, [data-figma-visual="1"]) [data-figma-style-id="second"] [data-figma-style-id="value"]',
  );
});
