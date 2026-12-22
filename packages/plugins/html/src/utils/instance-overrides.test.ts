import { Figmatic, NodeType } from "@mcastiello/figmatic";
import { collectInstanceOverrides } from "./instance-overrides";

type OverrideRecord = { id: string; overriddenFields: string[] };

const record = (id: string, ...overriddenFields: string[]): OverrideRecord => ({ id, overriddenFields });

function layer(id: string, explicitVariableModes?: Record<string, string>) {
  return { id, name: id, type: NodeType.Frame, explicitVariableModes };
}

function component(id: string, children: object[]) {
  return { id, name: id, type: NodeType.Component, children };
}

function instance(id: string, componentId: string, children: object[] = [], overrides: OverrideRecord[] = []) {
  return { id, name: id, type: NodeType.Instance, componentId, children, overrides };
}

test("groups root and exact descendant overrides within each placed instance", async () => {
  const showTitle = "Show title#10:1";
  const showDetail = "Show detail#10:2";
  const title = { ...layer("title", { palette: "light" }), componentPropertyReferences: { visible: showTitle } };
  const detail = { ...layer("detail"), visible: false, componentPropertyReferences: { visible: showDetail } };
  const titleCard = component("title-card", [title, detail]);
  const alternate = component("alternate", [
    layer("alternate-title"),
    { ...layer("foreign"), componentPropertyReferences: { visible: showTitle } },
  ]);
  const card = component("card", [
    layer("surface", { palette: "light" }),
    layer("unchanged", { palette: "dark" }),
    layer("inherited", { typography: "large" }),
    instance("left", titleCard.id),
    instance("right", titleCard.id),
    instance("swap", titleCard.id),
  ]);
  const placed = {
    ...instance(
      "placed",
      card.id,
      [
        layer("Iplaced;surface", { palette: "dark" }),
        layer("Iplaced;unchanged", { palette: "dark" }),
        { ...layer("Iplaced;inherited"), visible: false },
        { ...layer("Iplaced;foreign"), visible: false },
        {
          ...instance(
            "Iplaced;left",
            titleCard.id,
            [{ ...layer("Iplaced;left;title", { palette: "dark" }), visible: false }, layer("Iplaced;left;detail")],
            [record("Iplaced;left;title", "characters")],
          ),
          componentProperties: {
            [showTitle]: { type: "BOOLEAN", value: false },
            [showDetail]: { type: "BOOLEAN", value: true },
          },
        },
        {
          ...instance("Iplaced;right", titleCard.id, [{ ...layer("Iplaced;right;title"), visible: false }]),
          componentProperties: { [showTitle]: { type: "TEXT", value: "false" } },
        },
        instance("Iplaced;swap", alternate.id, [layer("Iplaced;swap;alternate-title")]),
      ],
      [
        record("placed", "width", "height"),
        record("placed", "width", "name"),
        record("Iplaced;surface", "fills"),
        record("Iplaced;left;title", "characters"),
        record("Iplaced;left;title", "characters", "opacity"),
        record("Iplaced;right;title", "fills"),
        record("Iplaced;swap;alternate-title", "strokes"),
        record("Iplaced;missing", "fills"),
        record("Iplaced;foreign", "fills"),
      ],
    ),
    componentProperties: { [showTitle]: { type: "BOOLEAN", value: false } },
  };
  const fixture = {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "components",
          name: "Components",
          type: NodeType.Canvas,
          children: [card, titleCard, alternate, placed],
        },
      ],
    },
  };
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: jest.fn(async (url: string) => {
      if (url.endsWith("/files/instance-overrides-fixture")) return { ok: true, json: async () => fixture };
      if (url.includes("/variables/")) return { ok: false };
      throw new Error("Unexpected request.");
    }),
  });

  try {
    await Figmatic.load("instance-overrides-fixture", "test-token", ["Components"]);
    const overrides = collectInstanceOverrides();
    const summarize = (id: string) =>
      overrides.get(id)?.map(({ source, override, path, fields, root }) => ({
        source: source.id,
        override: override.id,
        path,
        fields,
        ...(root ? { root } : {}),
      }));

    expect(summarize("placed")).toEqual([
      { source: "card", override: "placed", path: ["card"], fields: ["width", "height", "name"], root: true },
      { source: "surface", override: "Iplaced;surface", path: ["surface"], fields: ["fills", "explicitVariableModes"] },
      {
        source: "title",
        override: "Iplaced;left;title",
        path: ["left", "title"],
        fields: ["characters", "opacity"],
      },
      { source: "title", override: "Iplaced;right;title", path: ["right", "title"], fields: ["fills"] },
      {
        source: "alternate-title",
        override: "Iplaced;swap;alternate-title",
        path: ["swap", "alternate-title"],
        fields: ["strokes"],
      },
    ]);
    expect(summarize("Iplaced;left")).toEqual([
      {
        source: "title",
        override: "Iplaced;left;title",
        path: ["title"],
        fields: ["characters", "explicitVariableModes", "visible"],
      },
      { source: "detail", override: "Iplaced;left;detail", path: ["detail"], fields: ["visible"] },
    ]);
    expect(summarize("Iplaced;right")).toBeUndefined();
  } finally {
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
    Figmatic.clear();
  }
});
