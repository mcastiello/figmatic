import { Figmatic, NodeType, NodesCollection } from "@mcastiello/figmatic";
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
              id: "localizable",
              name: "Labelled",
              type: NodeType.Component,
              children: [{ id: "caption", type: NodeType.Text, name: "Caption", characters: "This stays live" }],
            },
            {
              id: "parent",
              name: "Container",
              type: NodeType.Component,
              children: [
                { id: "caption-instance", type: NodeType.Instance, componentId: "localizable" },
                {
                  id: "override-instance",
                  type: NodeType.Instance,
                  componentId: "primary",
                  children: [{ id: "Ioverride;hidden", type: NodeType.Text, characters: "Overridden caption" }],
                },
                { id: "decoration", type: NodeType.Vector },
                { id: "hidden-label", type: NodeType.Text, visible: false },
              ],
            },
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
      localizable: { name: "Labelled", key: "localizable", description: "" },
      parent: { name: "Container", key: "parent", description: "" },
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
    expect(registry.requiresLiveMarkup(NodesCollection.get("localizable")!)).toBe(true);
    expect(registry.requiresLiveMarkup(NodesCollection.get("parent")!)).toBe(true);
    expect(registry.requiresLiveMarkup(NodesCollection.get("caption-instance")!)).toBe(true);
    expect(registry.requiresLiveMarkup(NodesCollection.get("override-instance")!)).toBe(true);
    expect(registry.requiresLiveMarkup(NodesCollection.get("decoration")!)).toBe(false);
    expect(registry.requiresLiveMarkup(NodesCollection.get("hidden-label")!)).toBe(false);
  } finally {
    Figmatic.clear();
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
  }
});
