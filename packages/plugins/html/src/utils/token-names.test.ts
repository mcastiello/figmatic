import { TokensCollection, VariableType, type Variable, type VariableCollection } from "@mcastiello/figmatic";
import { tokenName } from "./token-names";

function collection(id: string, name: string): VariableCollection {
  return { id, name, key: id, defaultModeId: "mode", variableIds: [], modes: [] };
}

const palette = collection("palette", "Core Palette");
const primitives = collection("primitives", "Primitives");

function store(id: string, name: string, resolvedType = VariableType.Float, variableCollectionId = palette.id) {
  const variable: Variable = {
    id,
    name,
    key: id,
    description: "",
    scopes: [],
    resolvedType,
    variableCollectionId,
    valuesByMode: {},
  };
  TokensCollection.set(id, variable);
  return TokensCollection.get(id)!;
}

afterEach(() => {
  TokensCollection.clear();
  jest.restoreAllMocks();
});

test("uses readable collection and variable paths, with a stable fallback for missing metadata", () => {
  jest.spyOn(TokensCollection, "getCollection").mockImplementation((id) => {
    return id === palette.id ? palette : id === primitives.id ? primitives : undefined;
  });
  const primary = store("VariableID:1:2", "Caf\u00e9 / Primary");
  const alternate = store("VariableID:3:4", "Caf\u00e9 / Primary", VariableType.Color, primitives.id);
  const external = store("VariableID:6:5", "Caf\u00e9 / Primary", VariableType.Color, "unloaded");

  expect(tokenName(primary)).toBe("--figma-core-palette-cafe-primary");
  expect(tokenName(alternate)).toBe("--figma-primitives-cafe-primary");
  expect(tokenName(external)).toBe("--figma-cafe-primary-VariableID_3a_6_3a_5");
});

test("keeps collapsed slugs and derived property names unique", () => {
  jest.spyOn(TokensCollection, "getCollection").mockReturnValue(palette);
  const toggle = store("show", "Show Icon", VariableType.Boolean);
  const display = store("display", "Show Icon / Display");
  const face = store("face", "Body", VariableType.String);
  const style = store("style", "Body / Font Style");
  const regular = store("color:one", "Caf\u00e9 / Primary");
  const other = store("color_one", "CAFE - PRIMARY");
  const unique = store("unrelated", "Size / Large");

  expect(tokenName(toggle)).toBe("--figma-core-palette-show-icon--show");
  expect(tokenName(display)).toBe("--figma-core-palette-show-icon-display--display");
  expect(tokenName(face)).toBe("--figma-core-palette-body--face");
  expect(tokenName(style)).toBe("--figma-core-palette-body-font-style--style");
  expect(tokenName(regular)).toBe("--figma-core-palette-cafe-primary--color_3a_one");
  expect(tokenName(other)).toBe("--figma-core-palette-cafe-primary--color_5f_one");
  expect(tokenName(unique)).toBe("--figma-core-palette-size-large");

  const initial = new Map(Array.from(TokensCollection.values(), (token) => [token.id, tokenName(token)]));
  const reversed = Array.from(TokensCollection.values()).reverse();
  TokensCollection.clear();
  for (const token of reversed) TokensCollection.set(token.id, token);
  expect(new Map(Array.from(TokensCollection.values(), (token) => [token.id, tokenName(token)]))).toEqual(initial);
});

test("shares the name table until token membership or values change", () => {
  const getCollection = jest.spyOn(TokensCollection, "getCollection").mockReturnValue(palette);
  const sample = store("sample", "Sample");
  const other = store("other", "Other");
  const scan = jest.spyOn(TokensCollection, "values");

  expect(tokenName(sample)).toBe("--figma-core-palette-sample");
  expect(tokenName(other)).toBe("--figma-core-palette-other");
  expect(tokenName(sample)).toBe("--figma-core-palette-sample");
  expect(scan).toHaveBeenCalledTimes(1);

  store("other", "Sample");
  expect(tokenName(sample)).toBe("--figma-core-palette-sample--sample");
  TokensCollection.delete("other");
  expect(tokenName(sample)).toBe("--figma-core-palette-sample");

  TokensCollection.clear();
  getCollection.mockReturnValue(primitives);
  const reloaded = store("sample", "Sample", VariableType.Float, primitives.id);
  expect(tokenName(reloaded)).toBe("--figma-primitives-sample");
});
