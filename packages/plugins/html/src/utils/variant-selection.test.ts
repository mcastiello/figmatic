import { matchVariantIndex, variantClass, variantClassAliases, variantClassLists } from "./variant-selection";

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

test("lists readable variant classes and disambiguates overlapping authored combinations", () => {
  const options = [
    { State: "Add" },
    { State: ["Add", "Highlight"] },
    { State: ["Add", "Highlight"] },
    { State: "Remove" },
    undefined,
  ];

  const classes = variantClassLists(options);
  expect(classes).toEqual([
    ["variant-state-add"],
    ["variant-state-add", "variant-state-highlight"],
    ["variant-state-add", "variant-state-highlight"],
    ["variant-state-remove"],
    undefined,
  ]);
  const aliases = variantClassAliases(options);
  expect(aliases).toEqual([["v0", "fv0"], ["v0", "v1", "fv1"], ["v0", "v1", "fv2"], ["v2"], undefined]);
  expect(variantClassAliases(options)).toBe(aliases);
  expect(variantClassLists(options)).toBe(classes);
  expect(variantClassLists([{}, undefined])).toEqual([["variant-default"], undefined]);
  expect(variantClassAliases([{}, undefined])).toEqual([["v0"], undefined]);
  expect(variantClassAliases([{}, { State: "Add" }])).toEqual([["v1"], ["v0"]]);
});

test("reserves authored kebab-case names before adding collision suffixes", () => {
  const classes = variantClassLists([
    { "Menu position": "\u00c9cole Left" },
    { "Menu position": "Ecole Left" },
    { "Menu position": "Ecole Left 2" },
    { Menu: "Position Ecole Left" },
  ]);

  expect(classes).toEqual([
    ["variant-menu-position-ecole-left"],
    ["variant-menu-position-ecole-left-3"],
    ["variant-menu-position-ecole-left-2"],
    ["variant-menu-position-ecole-left-4"],
  ]);
  expect(
    variantClassAliases([
      { State: "Add", Size: "Add" },
      { State: "Add", Size: "Big" },
    ]),
  ).toEqual([
    ["v0", "v1"],
    ["v0", "v2"],
  ]);
  expect(variantClassAliases(Array.from({ length: 11 }, (_, i) => ({ State: String(i) })))[10]).toEqual(["v10"]);
});

test("encodes generated variant class indexes in base 36", () => {
  expect(variantClass(0)).toBe("fv0");
  expect(variantClass(35)).toBe("fvz");
  expect(variantClass(36)).toBe("fv10");
});
