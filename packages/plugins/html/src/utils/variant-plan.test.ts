import { planVariants } from "./variant-plan";
import { parseVariantLabel } from "./variant-values";

const parse = (labels: string[]) => labels.map((label) => parseVariantLabel(label));

test("selects normal combinations and gives matching pseudo states their CSS selectors", () => {
  const { options, selectors, storyBaselines } = planVariants(
    parse([
      "Mode=Compact",
      "Mode=Compact; Detailed",
      "Mode=Compact; Detailed; Hover",
      "Mode=Compact; Detailed; Active",
      "Mode=Compact; Detailed; Hover; active",
    ]),
  );

  expect(options).toEqual([{ Mode: ["Compact"] }, { Mode: ["Compact", "Detailed"] }, undefined, undefined, undefined]);
  expect(storyBaselines).toEqual([0, 1, 1, 1, 1]);
  expect(selectors).toEqual([
    [".v0.fv0"],
    [".v0.v1:not(:is(:active:hover, :active, :hover))"],
    [".v0.v1:hover:not(:is(:active:hover, :active))"],
    [".v0.v1:active:not(:is(:active:hover))"],
    [".v0.v1:active:hover"],
  ]);
});

test("scopes pseudo-only rows to declared defaults and preserves their explicit ordinary values", () => {
  const { options, selectors, storyBaselines } = planVariants(
    parse([
      "Mode=Compact; Detailed, Tone=Quiet",
      "Mode=Compact; Detailed, Tone=Loud",
      "Mode=Full, Tone=Quiet",
      "Mode=Full, Tone=Loud",
      "Interaction=Hover",
      "Mode=Full, Interaction=Hover; Active",
    ]),
    new Map([
      ["Mode", ["Compact", "Detailed"]],
      ["Tone", ["Loud"]],
    ]),
  );

  expect(options).toEqual([
    { Mode: ["Compact", "Detailed"], Tone: ["Quiet"] },
    { Mode: ["Compact", "Detailed"], Tone: ["Loud"] },
    { Mode: ["Full"], Tone: ["Quiet"] },
    { Mode: ["Full"], Tone: ["Loud"] },
    undefined,
    undefined,
  ]);
  expect(storyBaselines).toEqual([0, 1, 2, 3, 1, 3]);
  expect(selectors).toEqual([
    [".v0.v1.v2"],
    [".v0.v1.v3:not(:is(:hover))"],
    [".v4.v2"],
    [".v4.v3:not(:is(:active:hover))"],
    [".v0.v1.v3:hover"],
    [".v4.v3:active:hover"],
  ]);
});

test("uses a dimension's own default for pseudo-only values and keeps mixed selectors on matching choices", () => {
  const { options, selectors, stateSelectors, storyBaselines } = planVariants(
    parse([
      "Mode=Full, State=Default",
      "Mode=Compact",
      "Mode=Compact; Detailed, State=Default",
      "Mode=Compact, State=Selected",
      "Mode=Compact, State=Hover; Active",
      "Mode=Compact; Hover",
    ]),
  );

  expect(options).toEqual([
    { Mode: ["Full"], State: ["Default"] },
    { Mode: ["Compact"], State: ["Default"] },
    { Mode: ["Compact", "Detailed"], State: ["Default"] },
    { Mode: ["Compact"], State: ["Selected"] },
    undefined,
    undefined,
  ]);
  expect(storyBaselines).toEqual([0, 1, 2, 3, 1, 1]);
  expect(selectors[4]).toEqual([".v2.v1.fv1:active:hover"]);
  expect(selectors[5]).toEqual([".v2.v1.fv1:hover:not(:is(:active:hover))", ".v2.v3.v1:hover", ".v2.v4:hover"]);
  expect(stateSelectors.filter(({ index }) => index === 5)).toEqual([
    { baseline: 1, index: 5, selector: ".v2.v1.fv1:hover:not(:is(:active:hover))" },
    { baseline: 2, index: 5, selector: ".v2.v3.v1:hover" },
    { baseline: 3, index: 5, selector: ".v2.v4:hover" },
  ]);
});

test("preserves inferred defaults if an earlier pseudo row has no matching ordinary combination", () => {
  const { defaults, options, selectors, storyBaselines } = planVariants(
    parse(["Mode=Wide; Hover", "Mode=Compact, State=Idle", "State=Hover; Active"]),
  );

  expect(defaults).toEqual(
    new Map([
      ["Mode", ["Compact"]],
      ["State", ["Idle"]],
    ]),
  );
  expect(options).toEqual([{ Mode: ["Wide"], State: ["Idle"] }, { Mode: ["Compact"], State: ["Idle"] }, undefined]);
  expect(storyBaselines).toEqual([0, 1, 1]);
  expect(selectors).toEqual([
    [".v0.v1:hover", ".v0.v1:not(:is(:hover))"],
    [".v2.v1:not(:is(:active:hover))"],
    [".v2.v1:active:hover"],
  ]);
});

test("uses a stable fallback if Figma has no ordinary variant for a combination", () => {
  const { options, selectors } = planVariants(parse(["State=Hover", "State=Active"]));
  expect(options).toEqual([{}, undefined]);
  expect(selectors).toEqual([[".v0:hover:not(:is(:active))", ".v0:not(:is(:active, :hover))"], [".v0:active"]]);
});

test("does not track shadowed CSS conditions or transitions back to the same row", () => {
  const { stateSelectors } = planVariants(parse(["State=Hover", "State=Active", "State=Active"]));

  expect(stateSelectors).toEqual([{ baseline: 0, index: 1, selector: ".v0:active" }]);
});

test("uses the textbox focus and reflected form states in CSS", () => {
  const labels = ["Default", "Blur", "Focus", "Readonly", "Required", "Invalid", "Valid", "Disabled", "Empty", "Hover"];
  const { options, selectors } = planVariants(parse(labels.map((label) => `State=${label}`)), undefined, true);
  expect(options).toEqual([{ State: ["Default"] }, ...labels.slice(1).map(() => undefined)]);
  const host = ".v0";
  expect(selectors[1][0]).toContain(host + ":not(:focus-within):not");
  expect(selectors[2][0]).toContain(host + ":focus-within");
  expect(selectors[3][0]).toContain(host + "[readonly]");
  expect(selectors[4][0]).toContain(host + "[required]");
  expect(selectors[5][0]).toContain(host + ':is([data-figma-input-validity="invalid"], [aria-invalid="true"])');
  expect(selectors[6][0]).toContain(host + '[data-figma-input-validity="valid"]:not([aria-invalid="true"])');
  expect(selectors[7][0]).toContain(host + "[data-figma-input-disabled]");
  expect(selectors[8][0]).toContain(host + "[data-figma-input-empty]");
  expect(selectors[9][0]).not.toContain(":not(:focus-within)");
});
