import { ComponentNode } from "../../nodes";
import { NodeType, type FigmaComponentData } from "../../types";
import { NodesCollection } from "../nodes-collection";
import { FigmaComponent } from "./component";

describe("FigmaComponent", () => {
  const data: FigmaComponentData = {
    name: "Button",
    nodeId: "button",
    description: "Synthetic component",
    fileName: "document",
    variants: [],
  };

  afterEach(() => NodesCollection.clear());

  test("uses the component itself when no variants are declared", () => {
    const component = new FigmaComponent(data);
    const node = new ComponentNode({ id: "button", type: NodeType.Component, name: "Button" });

    expect(component.definition).toBe(data);
    expect(component.variantNodes).toEqual([]);

    NodesCollection.set(node.id, node);

    expect(component.variantNodes).toEqual([node]);
  });

  test("returns available variant nodes in definition order", () => {
    const primary = new ComponentNode({ id: "primary", type: NodeType.Component, name: "Primary" });
    const secondary = new ComponentNode({ id: "secondary", type: NodeType.Component, name: "Secondary" });
    NodesCollection.set(secondary.id, secondary);
    NodesCollection.set(primary.id, primary);
    const component = new FigmaComponent({
      ...data,
      variants: [
        { nodeId: primary.id, name: "Primary", description: "" },
        { nodeId: "missing", name: "Missing", description: "" },
        { nodeId: secondary.id, name: "Secondary", description: "" },
      ],
    });

    expect(component.variantNodes).toEqual([primary, secondary]);
  });
});
