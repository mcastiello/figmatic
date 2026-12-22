import { Figmatic, NodeType, PaintType, PropertyTypes, VariableType } from "@mcastiello/figmatic";
import { collectInstancePaints } from "./instance-paints";

const red = { r: 1, g: 0, b: 0, a: 1 };
const black = { r: 0, g: 0, b: 0, a: 1 };
const alias = { type: PropertyTypes.VariableAlias, id: "ink" };
const solid = (color: typeof red) => ({ type: PaintType.Solid, color });

function frame(id: string, extra = {}) {
  return { id, type: NodeType.Frame, name: id, ...extra };
}

function component(id: string, children: object[]) {
  return { id, type: NodeType.Component, name: id, children };
}

function instance(
  id: string,
  componentId: string,
  children: object[],
  overrides: { id: string; overriddenFields: string[] }[],
) {
  return { id, type: NodeType.Instance, name: id, componentId, children, overrides };
}

test("collects only recorded direct descendant fills for resolved instances, with token values and opacity", async () => {
  const base = component(
    "source",
    ["surface", "empty", "hidden", "unrecorded"].map((id) => frame(id, { fills: [solid(red)] })),
  );
  const other = component("other", [frame("foreign")]);
  const paint = { ...solid(black), opacity: 0.05, boundVariables: { color: alias } };
  const altered = instance(
    "altered",
    base.id,
    [
      frame("Ialtered;surface", { fills: [paint] }),
      frame("Ialtered;empty", { fills: [], background: [solid(red)] }),
      frame("Ialtered;hidden", { fills: [{ ...solid(red), visible: false }] }),
      frame("Ialtered;unrecorded", { fills: [solid(red)] }),
      frame("Ialtered;child;unrecorded", { fills: [solid(red)] }),
      frame("Ialtered;foreign", { fills: [solid(red)] }),
      frame("Iforeign;surface", { fills: [solid(red)] }),
    ],
    [
      { id: "Ialtered;surface", overriddenFields: ["fills"] },
      { id: "Ialtered;empty", overriddenFields: ["fills"] },
      { id: "Ialtered;hidden", overriddenFields: ["fills"] },
      { id: "Ialtered;unrecorded", overriddenFields: ["opacity"] },
      { id: "Ialtered;child;unrecorded", overriddenFields: ["fills"] },
      { id: "Ialtered;foreign", overriddenFields: ["fills"] },
      { id: "Iforeign;surface", overriddenFields: ["fills"] },
    ],
  );
  const unrelated = instance(
    "unrelated",
    "missing",
    [frame("Iunrelated;surface", { fills: [solid(red)] })],
    [{ id: "Iunrelated;surface", overriddenFields: ["fills"] }],
  );
  const unchanged = instance("unchanged", base.id, [frame("Iunchanged;surface", { fills: [solid(red)] })], []);

  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: jest.fn(async (url: string) => {
      if (url.endsWith("/variables/published")) return { ok: false };
      if (url.endsWith("/variables/local")) {
        return {
          ok: true,
          json: async () => ({
            meta: {
              variables: {
                ink: {
                  id: "ink",
                  key: "ink",
                  name: "Ink",
                  description: "",
                  scopes: [],
                  variableCollectionId: "colors",
                  resolvedType: VariableType.Color,
                  valuesByMode: { light: black },
                },
              },
              variableCollections: {
                colors: {
                  id: "colors",
                  key: "colors",
                  name: "Colors",
                  variableIds: ["ink"],
                  defaultModeId: "light",
                  modes: [{ modeId: "light", name: "Light" }],
                },
              },
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          document: {
            id: "document",
            type: NodeType.Document,
            children: [
              {
                id: "page",
                type: NodeType.Canvas,
                name: "Page",
                children: [base, other, altered, unrelated, unchanged],
              },
            ],
          },
        }),
      };
    }),
  });
  try {
    await Figmatic.load("instance-paint-fixture", "test-token", ["Page"]);
    const serialized = "color-mix(in srgb, var(--figma-colors-ink, #000000) 5%, transparent)";
    expect(collectInstancePaints()).toEqual(
      new Map([
        [
          altered.id,
          [
            { layer: "surface", background: serialized, color: serialized },
            { layer: "empty", background: "none", color: "transparent" },
            { layer: "hidden", background: "none", color: "transparent" },
          ],
        ],
      ]),
    );
  } finally {
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
    Figmatic.clear();
  }
});
