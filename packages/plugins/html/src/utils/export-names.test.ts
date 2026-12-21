import { exportPathSegment, kebabCase, normalizeTagPrefix } from "./export-names";

test.each([
  ["SearchField", "search-field"],
  ["tableBody", "table-body"],
  ["HTMLParserResult", "html-parser-result"],
  ["loadURLValue", "load-url-value"],
  ["CaféCrème", "cafe-creme"],
  ["  form__with/Spaced : names.  ", "form-with-spaced-names"],
  ["../../Widgets\\Leaf", "widgets-leaf"],
  ["🪄", ""],
])("converts %s to a safe kebab-case name", (name, expected) => {
  expect(kebabCase(name)).toBe(expected);
});

test.each([
  ["CON", "con-item"],
  ["nul.", "nul-item"],
  ["AUX", "aux-item"],
  ["Prn", "prn-item"],
  ["COM¹", "com1-item"],
  ["LPT9", "lpt9-item"],
  ["COM10", "com10"],
  ["Account Balance", "account-balance"],
  ["../", ""],
])("keeps the path segment %s portable", (name, expected) => {
  expect(exportPathSegment(name)).toBe(expected);
});

test.each([
  [undefined, "figmatic"],
  ["", "figmatic"],
  ["🪄", "figmatic"],
  ["ChoiceWidgets", "choice-widgets"],
  ["123 UI", "figmatic-123-ui"],
  ["XML Widgets", "xml-widgets"],
])("normalizes the tag prefix %s", (source, expected) => {
  expect(normalizeTagPrefix(source)).toBe(expected);
});

test("supports registering tags derived from normalized prefixes", () => {
  const prefixes = ["66Panel", "XML Buttons", "font", "※"];
  for (const [index, prefix] of prefixes.entries()) {
    const tag = `${normalizeTagPrefix(prefix)}-face-v1-${index}`;
    const Component = class extends HTMLElement {};
    customElements.define(tag, Component);
    expect(customElements.get(tag)).toBe(Component);
  }
});
