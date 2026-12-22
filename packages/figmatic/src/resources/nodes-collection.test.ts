import { FrameNode } from "../nodes";
import { NodeType } from "../types";
import { NodesCollection } from "./nodes-collection";
import { CollectionParser } from "./utilities/parser";

describe("NodesCollection", () => {
  afterEach(() => NodesCollection.clear());

  test("finds nodes by ID, type, literal name, and a name pattern", () => {
    CollectionParser.parseNodes({
      id: "page",
      type: NodeType.Canvas,
      name: "Page",
      children: [
        { id: "frame-1", type: NodeType.Frame, name: "Item" },
        { id: "frame-2", type: NodeType.Frame, name: "Item" },
        { id: "text-1", type: NodeType.Text, name: "Item caption" },
      ],
    });

    expect(NodesCollection.get("frame-1")).toBeInstanceOf(FrameNode);
    expect(NodesCollection.getByType(NodeType.Frame).map((node) => node.id)).toEqual(["frame-1", "frame-2"]);
    expect(NodesCollection.getByName("Item").map((node) => node.id)).toEqual(["frame-1", "frame-2"]);
    expect(NodesCollection.getByName(/^Item/).map((node) => node.id)).toEqual(["frame-1", "frame-2", "text-1"]);
    expect(NodesCollection.getByName("Missing")).toEqual([]);
  });

  test("clears the name index when replacing a loaded set of nodes", () => {
    CollectionParser.parseNodes({ id: "frame", type: NodeType.Frame, name: "Original name" });
    NodesCollection.clear();
    CollectionParser.parseNodes({ id: "frame", type: NodeType.Frame, name: "Current name" });

    expect(NodesCollection.getByName("Original name")).toEqual([]);
    expect(NodesCollection.getByName("Current name")).toEqual([NodesCollection.get("frame")]);
  });
});
