import type { ComponentAliases } from "../types/rolldown";
import {
  componentIdentifiers,
  declareComponentIdentifiers,
  readComponentIdentifiers,
  reverseComponentAliases,
} from "./identifiers";

test("reads only authored enum declarations and connects readable classes to the compiled variant classes", () => {
  const component = readComponentIdentifiers(`
    import { ChildStateValue } from "./child.js";
    export enum CardVariantType { State = "Card state" }
    export enum CardStateValue { Default = "Default", Selected = "Selected" }
    export enum CardChildName { LeadingIcon = "Leading icon" }
    const variantOptions = [
      { [CardVariantType.State]: [CardStateValue.Default] },
      undefined,
      { [CardVariantType.State]: [CardStateValue.Selected] }
    ] as const;
  `);

  expect(component.enumValues).toEqual(new Set(["Card state", "Default", "Selected", "Leading icon"]));
  expect(component.variantClasses).toEqual({
    "variant-card-state-default": "v0",
    "variant-card-state-selected": "v1",
  });
});

test("emits only identifiers in the current component and its shared token dependencies", () => {
  const aliases: ComponentAliases = {
    attributes: new Map([
      ["data-content-value", "data-f0"],
      ["data-foreign-label", "data-f1"],
    ]),
    customProperties: new Map([
      ["--figma-color", "--f0"],
      ["--figma-dark", "--f1"],
      ["--figma-foreign", "--f2"],
    ]),
    enumValues: new Map([
      ["Default", "e0"],
      ["Foreign", "e1"],
    ]),
  };
  const maps = componentIdentifiers(
    '<span data-f0="" style="color:var(--f0);background:var(--x)"></span>',
    { enumValues: new Set(["Default"]), variantClasses: { "variant-state-default": "v0" } },
    reverseComponentAliases(aliases),
    new Map([["--x", new Set(["--f1"])]]),
  );

  expect(maps).toEqual({
    attributes: { "data-content-value": "data-f0" },
    customProperties: { "--figma-color": "--f0", "--figma-dark": "--f1" },
    enumValues: { Default: "e0" },
    variantClasses: { "variant-state-default": "v0" },
  });
});

test("declares readonly identifier keys and escapes authored enum labels in their literal types", () => {
  const declaration = declareComponentIdentifiers({
    attributes: { "data-label": "data-f0" },
    customProperties: {},
    enumValues: { 'Size "Wide"': "e0" },
    variantClasses: {},
  });

  expect(declaration).toContain('readonly attributes: Readonly<{"data-label":"data-f0"}>;');
  expect(declaration).toContain('readonly enumValues: Readonly<{"Size \\"Wide\\"":"e0"}>;');
  expect(declaration).toContain("readonly customProperties: Readonly<{}>;");
  expect(declaration).toContain("export default identifiers;");
});
