import { planVariants } from "./variant-plan";
import { parseVariantLabel } from "./variant-values";

test("selects normal combinations and gives matching pseudo states their CSS selectors", () => {
  const { options, selectors, storyBaselines } = planVariants(
    [
      "Mode=Compact",
      "Mode=Compact, Detailed",
      "Mode=Compact, Detailed, Hover",
      "Mode=Compact, Detailed, Active",
      "Mode=Compact, Detailed, Hover, active",
    ].map(parseVariantLabel),
  );

  expect(options).toEqual([{ Mode: ["Compact"] }, { Mode: ["Compact", "Detailed"] }, undefined, undefined, undefined]);
  expect(storyBaselines).toEqual([0, 1, 1, 1, 1]);
  expect(selectors).toEqual([
    [".fv0"],
    [".fv1:not(:is(:active:hover,:active,:hover))"],
    [".fv1:hover:not(:is(:active:hover,:active))"],
    [".fv1:active:not(:is(:active:hover))"],
    [".fv1:active:hover"],
  ]);
});

test("uses a stable fallback if Figma has no ordinary variant for a combination", () => {
  const { options, selectors } = planVariants(["State=Hover", "State=Active"].map(parseVariantLabel));

  expect(options).toEqual([{}, undefined]);
  expect(selectors).toEqual([[".fv0:hover:not(:is(:active))", ".fv0:not(:is(:active,:hover))"], [".fv0:active"]]);
});
