import { parseVariantLabel, parseVariantValue } from "./variant-values";

describe("parseVariantValue", () => {
  test("keeps ordinary values in their original case and normalizes simultaneous browser states", () => {
    expect(
      parseVariantValue("Primary; Emphasized; :HOVER; hover; Primary; primary; Focus Visible; FOCUS-WITHIN; Disabled;"),
    ).toEqual({
      values: ["Primary", "Emphasized", "primary"],
      pseudoClasses: ["hover", "focus-visible", "focus-within", "disabled"],
    });
  });

  test("recognizes standalone interactive, form, and hyphenated structural selectors", () => {
    expect(
      parseVariantValue("hover; Active; Focus; :focus-visible; Focus Within; :disabled; Checked; First Child"),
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
      parseVariantValue("Default; Empty; Open; :default; :empty; :open; :not(.disabled); ::before; :Pressed"),
    ).toEqual({
      values: ["Default", "Open", ":not(.disabled)", "::before", ":Pressed"],
      pseudoClasses: ["empty", "default", "open"],
    });
  });
  test("recognizes the complete input and interaction state list as CSS", () => {
    expect(
      parseVariantValue(
        "invalid; valid; required; readonly; disabled; hover; active; link; visited; focus; blur; checked; empty; Read only",
      ),
    ).toEqual({
      values: [],
      pseudoClasses: [
        "invalid",
        "valid",
        "required",
        "read-only",
        "disabled",
        "hover",
        "active",
        "link",
        "visited",
        "focus",
        "blur",
        "checked",
        "empty",
      ],
    });
  });

  test("preserves punctuation outside the separator", () => {
    expect(parseVariantValue("Warm, bright; Blue = green / gold; Hover")).toEqual({
      values: ["Warm, bright", "Blue = green / gold"],
      pseudoClasses: ["hover"],
    });
    expect(parseVariantValue("Warm, bright || Blue | Green || Hover", "||")).toEqual({
      values: ["Warm, bright", "Blue | Green"],
      pseudoClasses: ["hover"],
    });
    expect(parseVariantValue("Warm;Hover", "")).toEqual({ values: ["Warm;Hover"], pseudoClasses: [] });
  });
});

describe("parseVariantLabel", () => {
  test("collects comma-separated values until the next dimension assignment", () => {
    const { values, pseudoClasses, pseudoOnlyDimensions } = parseVariantLabel(
      "Type=Primary, Emphasized, Hover, Size = Large, State=Focus Within, Active, Type=Primary, Secondary, :hover",
      ",",
    );

    expect([...values]).toEqual([
      ["Type", ["Primary", "Emphasized", "Secondary"]],
      ["Size", ["Large"]],
    ]);
    expect(pseudoClasses).toEqual(["hover", "focus-within", "active"]);
    expect(pseudoOnlyDimensions).toEqual(["State"]);
  });

  test("splits semicolon compounds while leaving commas inside ordinary values", () => {
    expect(
      parseVariantLabel("Title=Name, suffix; Another Name; Hover, Size=Large, State=Focus Within; Active, State=Ready"),
    ).toEqual({
      values: new Map([
        ["Title", ["Name, suffix", "Another Name"]],
        ["Size", ["Large"]],
        ["State", ["Ready"]],
      ]),
      pseudoClasses: ["hover", "focus-within", "active"],
      pseudoOnlyDimensions: [],
    });
  });

  test("recognizes multicharacter separators containing commas", () => {
    expect(parseVariantLabel("Tone=Primary,| Half; Light,| Hover, State=Focus Within", ",|")).toEqual({
      values: new Map([["Tone", ["Primary", "Half; Light"]]]),
      pseudoClasses: ["hover", "focus-within"],
      pseudoOnlyDimensions: ["State"],
    });
  });

  test("ignores empty assignments and preserves ordinary values containing equals signs", () => {
    expect(parseVariantLabel("State=Hover, Color=, Label=A=B; Default, State=:focus")).toEqual({
      values: new Map([["Label", ["A=B", "Default"]]]),
      pseudoClasses: ["hover", "focus"],
      pseudoOnlyDimensions: ["State"],
    });
    expect(parseVariantLabel("Unassigned variant name")).toEqual({
      values: new Map(),
      pseudoClasses: [],
      pseudoOnlyDimensions: [],
    });
  });
});
