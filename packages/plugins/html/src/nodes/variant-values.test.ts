import { parseVariantLabel, parseVariantValue } from "./variant-values";

describe("parseVariantValue", () => {
  test("keeps ordinary values in their original case and normalizes simultaneous browser states", () => {
    expect(
      parseVariantValue("Primary, Emphasized, :HOVER, hover, Primary, primary, Focus Visible, FOCUS-WITHIN, Disabled,"),
    ).toEqual({
      values: ["Primary", "Emphasized", "primary"],
      pseudoClasses: ["hover", "focus-visible", "focus-within", "disabled"],
    });
  });

  test("recognizes standalone interactive, form, and hyphenated structural selectors", () => {
    expect(
      parseVariantValue("hover, Active, Focus, :focus-visible, Focus Within, :disabled, Checked, First Child"),
    ).toEqual({
      values: [],
      pseudoClasses: [
        "hover",
        "active",
        "focus",
        "focus-visible",
        "focus-within",
        "disabled",
        "checked",
        "first-child",
      ],
    });
  });

  test("keeps ambiguous bare states, unknown names, and functional selectors as ordinary values", () => {
    expect(
      parseVariantValue("Default, Empty, Open, :default, :empty, :open, :not(.disabled), ::before, :Pressed"),
    ).toEqual({
      values: ["Default", "Empty", "Open", ":not(.disabled)", "::before", ":Pressed"],
      pseudoClasses: ["default", "empty", "open"],
    });
  });
});

describe("parseVariantLabel", () => {
  test("collects comma-separated values until the next dimension assignment", () => {
    const { values, pseudoClasses } = parseVariantLabel(
      "Type=Primary, Emphasized, Hover, Size = Large, State=Focus Within, Active, Type=Primary, Secondary, :hover",
    );

    expect([...values]).toEqual([
      ["Type", ["Primary", "Emphasized", "Secondary"]],
      ["Size", ["Large"]],
    ]);
    expect(pseudoClasses).toEqual(["hover", "focus-within", "active"]);
  });

  test("ignores empty assignments and preserves ordinary values containing equals signs", () => {
    expect(parseVariantLabel("State=Hover, Color=, Label=A=B, Default, State=:focus")).toEqual({
      values: new Map([["Label", ["A=B", "Default"]]]),
      pseudoClasses: ["hover", "focus"],
    });
    expect(parseVariantLabel("Unassigned variant name")).toEqual({ values: new Map(), pseudoClasses: [] });
  });
});
