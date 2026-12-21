import { Figmatic, NodeType } from "@mcastiello/figmatic";
import { ComponentRegistry } from "./component-registry";

test("assigns unique component paths and resolves a set variant to its registered component", async () => {
  const figmaFile = {
    document: {
      id: "document",
      type: NodeType.Document,
      children: [
        {
          id: "page",
          name: "Shared Elements",
          type: NodeType.Canvas,
          children: [
            { id: "primary", name: "Button", type: NodeType.Component },
            { id: "secondary", name: "Button", type: NodeType.Component },
            {
              id: "set",
              name: "Switch",
              type: NodeType.ComponentSet,
              children: [{ id: "variant", name: "State=On", type: NodeType.Component }],
            },
          ],
        },
      ],
    },
    components: {
      primary: { name: "Button", key: "primary", description: "" },
      secondary: { name: "Button", key: "secondary", description: "" },
      variant: { name: "State=On", key: "variant", description: "", componentSetId: "set" },
    },
    componentSets: { set: { name: "Switch", key: "set", description: "" } },
  };
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: jest.fn(async (url: string) => ({
      ok: !url.includes("/variables/"),
      json: async () => figmaFile,
    })),
  });

  try {
    await Figmatic.load("component-registry-fixture", "test-token");
    const registry = new ComponentRegistry(undefined, undefined, "Demo Kit");
    expect(registry.get("primary")).toMatchObject({
      module: "shared-elements/button.ts",
      tag: "demo-kit-button",
    });
    expect(registry.get("secondary")).toMatchObject({
      module: "shared-elements/button-v1.ts",
      tag: "demo-kit-button-v1",
      displayName: "Button (v1)",
    });
    expect(registry.owner("variant")).toBe("set");
    expect(registry.get("variant")).toBeUndefined();
    expect(registry.source("set")?.variantNodes.map(({ id }) => id)).toEqual(["variant"]);
  } finally {
    Figmatic.clear();
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
  }
});
