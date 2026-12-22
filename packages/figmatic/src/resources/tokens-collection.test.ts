import { PropertyTypes, type Variable, type VariableAlias, VariableType } from "../types";
import { NodeStyles, NodeTokensCollections } from "./utilities/maps";
import { TokensCollection } from "./tokens-collection";
import { ColorValue } from "./parse/color";

const alias = (id: string): VariableAlias => ({ type: PropertyTypes.VariableAlias, id });

function addVariable(
  id: string,
  resolvedType: VariableType,
  valuesByMode: Variable["valuesByMode"],
  variableCollectionId = "base",
) {
  TokensCollection.set(id, {
    id,
    name: id,
    key: id,
    description: "",
    scopes: [],
    variableCollectionId,
    resolvedType,
    valuesByMode,
  });
}

describe("TokensCollection", () => {
  afterEach(() => TokensCollection.clear());

  test("resolves composed colors using a separate opacity percentage", () => {
    addVariable("color", VariableType.Color, { mode: { r: 0.2, g: 0.4, b: 1, a: 1 } });
    addVariable("opacity", VariableType.Float, { mode: 60 });
    addVariable("composed", VariableType.Color, { mode: { color: alias("color"), opacity: alias("opacity") } });
    addVariable("literal", VariableType.Color, {
      mode: { color: { r: 0.2, g: 0.4, b: 1 }, opacity: alias("opacity") },
    });

    const stored = TokensCollection.get("color")?.valuesByMode.mode;
    expect(stored).toBeInstanceOf(ColorValue);
    expect(TokensCollection.resolveTokenVariable("color").mode).toBe(stored);
    expect(TokensCollection.resolveTokenVariable("composed").mode?.toString()).toBe("rgba(51, 102, 255, 0.6)");
    expect(TokensCollection.resolveTokenVariable("literal").mode?.toString()).toBe("rgba(51, 102, 255, 0.6)");
  });

  test("uses the referenced collection default when a composed color uses another collection", () => {
    NodeTokensCollections.set("palette", {
      id: "palette",
      name: "Palette",
      key: "palette",
      defaultModeId: "light",
      modes: [
        { modeId: "light", name: "Light" },
        { modeId: "dark", name: "Dark" },
      ],
      variableIds: ["color"],
    });
    addVariable(
      "color",
      VariableType.Color,
      { light: { r: 1, g: 1, b: 1, a: 1 }, dark: { r: 0, g: 0, b: 0, a: 1 } },
      "palette",
    );
    addVariable("semantic-color", VariableType.Color, { mode: alias("color") });
    addVariable("composed", VariableType.Color, { mode: { color: alias("semantic-color"), opacity: 25 } });

    expect(TokensCollection.resolveTokenVariable("composed").mode?.toString()).toBe("rgba(255, 255, 255, 0.25)");
  });

  test("leaves missing or cyclic variable values unresolved", () => {
    addVariable("composed", VariableType.Color, { mode: { color: alias("missing"), opacity: 25 } });
    addVariable("cycle", VariableType.Color, { mode: alias("cycle") });

    expect(TokensCollection.resolveTokenVariable("composed")).toEqual({ mode: undefined });
    expect(TokensCollection.resolveTokenVariable("cycle")).toEqual({});
  });

  test("normalizes colors when a plugin writes a style directly to the shared map", () => {
    NodeStyles.set("solid", { type: "SOLID", blendMode: "NORMAL", color: { r: 0, g: 0.5, b: 1, a: 1 } });

    expect(NodeStyles.get("solid")).toMatchObject({ color: expect.any(ColorValue) });
  });
});
