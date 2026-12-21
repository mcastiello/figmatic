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
    [".fv0"],
    [".fv1:not(:is(:active:hover, :active, :hover))"],
    [".fv1:hover:not(:is(:active:hover, :active))"],
    [".fv1:active:not(:is(:active:hover))"],
    [".fv1:active:hover"],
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
    [".fv0"],
    [".fv1:not(:is(:hover))"],
    [".fv2"],
    [".fv3:not(:is(:active:hover))"],
    [".fv1:hover"],
    [".fv3:active:hover"],
  ]);
});

test("uses a dimension's own default for pseudo-only values and keeps mixed selectors on matching choices", () => {
  const { options, selectors, storyBaselines } = planVariants(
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
  expect(selectors?.[4]).toEqual([".fv1:active:hover"]);
  expect(selectors?.[5]).toEqual([".fv1:hover:not(:is(:active:hover))", ".fv2:hover", ".fv3:hover"]);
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
    [".fv0:hover", ".fv0:not(:is(:hover))"],
    [".fv1:not(:is(:active:hover))"],
    [".fv1:active:hover"],
  ]);
});

test("uses a stable fallback if Figma has no ordinary variant for a combination", () => {
  const { options, selectors } = planVariants(parse(["State=Hover", "State=Active"]));
  expect(options).toEqual([{}, undefined]);
  expect(selectors).toEqual([[".fv0:hover:not(:is(:active))", ".fv0:not(:is(:active, :hover))"], [".fv0:active"]]);
});
