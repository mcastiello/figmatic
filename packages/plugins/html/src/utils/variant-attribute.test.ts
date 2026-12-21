import { escapeVariantAttributeValue, formatVariantAttributeValue, parseVariantAttribute } from "./variant-attribute";

test("preserves order in comma-separated variant selections", () => {
  expect(parseVariantAttribute(" Closed, Opening,,Paused ")).toEqual(["Closed", "Opening", "Paused"]);
  expect(parseVariantAttribute(" , ")).toEqual([]);
});

test("preserves literal commas and backslashes in a variant value", () => {
  const values = ["Market, Closed", "Path\\", "\\,Start", "Plain"];
  const attribute = values.map(formatVariantAttributeValue).join(",");
  expect(parseVariantAttribute(attribute)).toEqual(values);
});

test("escapes variant values before writing them into HTML", () => {
  const template = document.createElement("template");
  template.innerHTML = `<div data-figma-variant-state="${escapeVariantAttributeValue('Close "Friday", open & <Monday>')}"></div>`;
  const value = template.content.firstElementChild?.getAttribute("data-figma-variant-state");
  expect(parseVariantAttribute(value ?? "")).toEqual(['Close "Friday", open & <Monday>']);
});
