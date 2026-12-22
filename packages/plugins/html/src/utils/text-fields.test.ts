import { textFieldName } from "./text-fields";

test.each([
  ["Caf\u00e9URL", "data-cafe-url", "cafeUrl"],
  ["Input", "data-input", "textInput"],
  ["input mode", "data-text-input-mode", "textInputMode"],
  ["Figma Mode", "data-text-figma-mode", "textFigmaMode"],
  ["12 Month", "data-text-12-month", "text12Month"],
  ["---", "data-text", "text"],
])("normalizes the field name %s to a safe attribute and property", (label, attribute, property) => {
  expect(textFieldName(label, new Set(), new Set())).toEqual({ attribute, property });
});

test.each([
  ["Input", "data-input", "textInput"],
  ["Native Input", "data-native-input", "textNativeInput"],
])("reserves the input API when naming the %s field", (label, attribute, property) => {
  expect(textFieldName(label, new Set(), new Set(), true)).toEqual({ attribute, property });
});

test("advances both names past attribute and property collisions", () => {
  const attributes = new Set(["data-account-name"]);
  const properties = new Set(["accountName2"]);

  expect(textFieldName("Account Name", attributes, properties)).toEqual({
    attribute: "data-account-name-3",
    property: "accountName3",
  });
});
