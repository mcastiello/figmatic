import { matchVariantIndex, variantClass } from "./variant-selection";

test("prefers matching combinations over individual selections", () => {
  const options = [
    { Size: "Compact", Theme: "Dark" },
    undefined,
    { Size: ["Compact", "Roomy"], Theme: "Dark" },
    { Size: ["Compact", "Roomy"], Theme: "Light" },
  ];
  const selected = new Map([
    ["Size", ["Compact", "Roomy"]],
    ["Theme", ["Dark"]],
  ]);

  expect(matchVariantIndex(options, selected)).toBe(2);
});

test("uses selection order to break ties and ignores repeated option values", () => {
  const options = [{ Size: ["Compact", "Compact"] }, { Size: "Roomy" }];
  const selected = new Map([["Size", ["Roomy", "Compact"]]]);

  expect(matchVariantIndex(options, selected)).toBe(1);
});

test("uses the first eligible baseline when there is no match", () => {
  const choices = [undefined, { Size: "Compact" }, { Size: "Roomy" }];

  expect(matchVariantIndex(choices, new Map([["Size", ["Missing"]]]))).toBe(1);
  expect(matchVariantIndex([undefined], new Map())).toBe(0);
});

test("encodes generated variant class indexes in base 36", () => {
  expect(variantClass(0)).toBe("fv0");
  expect(variantClass(35)).toBe("fvz");
  expect(variantClass(36)).toBe("fv10");
});
