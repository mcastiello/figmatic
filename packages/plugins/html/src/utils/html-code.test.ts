import type { ParsedComponent } from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import { joinHtmlCode, readHtmlCode, requireHtmlCode, writeHtmlCode } from "./html-code";

test("stores independent structured entries and preserves existing source fragments", () => {
  const parsed: ParsedComponent = {
    markup: { tag: "div" },
    styles: { name: "test", rules: {} },
    code: { [HtmlCode.Imports]: ["import { Example } from './example';"] },
  };
  const metadata = { key: 'sample "key"', sizes: [0, 4], visible: false };

  writeHtmlCode(parsed, HtmlCode.Node, metadata);
  writeHtmlCode(parsed, HtmlCode.TextRuns, []);

  expect(readHtmlCode<typeof metadata>(parsed, HtmlCode.Node)).toEqual(metadata);
  expect(readHtmlCode(parsed, HtmlCode.TextRuns)).toEqual([]);
  expect(parsed.code?.[HtmlCode.Imports]).toEqual(["import { Example } from './example';"]);
  expect(readHtmlCode(parsed, HtmlCode.Instance)).toBeUndefined();
});

test("initializes the code record when a parser first writes metadata", () => {
  const parsed: ParsedComponent = { markup: { tag: "span" }, styles: { name: "label", rules: {} } };

  expect(readHtmlCode(parsed, HtmlCode.Node)).toBeUndefined();
  expect(readHtmlCode(undefined, HtmlCode.Node)).toBeUndefined();
  writeHtmlCode(parsed, HtmlCode.Node, "label");

  expect(parsed.code).toEqual({ [HtmlCode.Node]: ['"label"'] });
});

test("reads required fragments and preserves optional source group whitespace", () => {
  const parsed: ParsedComponent = {
    markup: { tag: "span" },
    styles: { name: "label", rules: {} },
    code: { [HtmlCode.Html]: [""], [HtmlCode.Locals]: ["  const value = 2;", "  return value;"] },
  };

  expect(requireHtmlCode(parsed, HtmlCode.Html)).toBe("");
  expect(() => requireHtmlCode(parsed, HtmlCode.Css)).toThrow("Missing component source fragment: css");
  expect(joinHtmlCode(parsed, HtmlCode.Locals)).toBe("  const value = 2;\n  return value;\n");
  expect(joinHtmlCode(parsed, HtmlCode.Locals, "")).toBe("  const value = 2;\n  return value;");
  expect(joinHtmlCode(parsed, HtmlCode.Css)).toBe("");
});
